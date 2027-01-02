//! Live tracks share one outline and optionally annotate each visible pilot.

use crate::game::{FlightEvent, Level, LevelView};
use serde::{Serialize, Serializer};
use std::borrow::Cow;

const MAX_FRAMES: usize = 100;

#[derive(Serialize)]
#[cfg_attr(test, derive(serde::Deserialize))]
pub(super) struct Checkpoint {
    pub x: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub window: Option<[f64; 2]>,
}

// Keep the marker key order and number widths of the comparison tape.
#[derive(Serialize)]
#[cfg_attr(test, derive(serde::Deserialize))]
pub(super) struct Marker {
    pub end: f64,
    pub kind: Cow<'static, str>,
    pub side: Cow<'static, str>,
    pub start: f64,
    pub tip: f64,
}

#[derive(Serialize)]
#[cfg_attr(test, derive(serde::Deserialize))]
#[serde(rename_all = "camelCase")]
pub(super) struct Course {
    pub length: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub screen_width: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub time_limit_ms: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gate_limits_ms: Option<Vec<u32>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub checkpoints: Option<Vec<Checkpoint>>,
    pub height: f64,
    pub gate: f64,
    pub finish: f64,
    // Inclusive centre heights at the two markers, omitted on Starter.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gate_window: Option<[f64; 2]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub finish_window: Option<[f64; 2]>,
    #[serde(serialize_with = "outline")]
    pub roof: Vec<[f32; 2]>,
    #[serde(serialize_with = "outline")]
    pub floor: Vec<[f32; 2]>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub hazards: Vec<Marker>,
}

// Preserve the exact widened numbers previously emitted via JSON values.
fn outline<S: Serializer>(points: &[[f32; 2]], serializer: S) -> Result<S::Ok, S::Error> {
    serializer.collect_seq(points.iter().map(|point| point.map(f64::from)))
}

#[derive(Clone, Copy)]
#[cfg_attr(test, derive(serde::Deserialize))]
pub(super) struct Pose {
    pub t: u32,
    // Sent separately from the fixed nine-number pose, only for group playback.
    #[cfg_attr(test, serde(skip))]
    pub progress: u16,
    // Preserve the travel ray even on a collision frame. A chord between
    // two sampled poses can point the opposite way after a bounce.
    #[cfg_attr(test, serde(skip))]
    pub heading: [i16; 2],
    pub x: f32,
    pub y: f32,
    pub a: f32,
    pub hp: u8,
    /// Applied power of the up, down, left and right jets, in whole percent.
    #[cfg_attr(test, serde(default))]
    pub jets: [u8; 4],
}

impl Serialize for Pose {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let [up, down, left, right] = self.jets.map(f64::from);
        [
            f64::from(self.t),
            f64::from(self.x),
            f64::from(self.y),
            f64::from(self.a),
            f64::from(self.hp),
            up,
            down,
            left,
            right,
        ]
        .serialize(serializer)
    }
}

// A cave made of screens keeps its field order and exact numbers. One made
// of rooms has the same view as in the comparison.
#[derive(Serialize)]
#[serde(untagged)]
enum Geometry {
    Screens(Course),
    Rooms { level: LevelView },
}

#[derive(Serialize)]
pub(super) struct Sample {
    generation: usize,
    #[serde(flatten)]
    course: Geometry,
    tracks: Vec<Vec<Pose>>,
    #[serde(rename = "trackDeadlinesMs", skip_serializing_if = "Vec::is_empty")]
    deadlines: Vec<u32>,
    #[serde(rename = "leadEvents", skip_serializing_if = "Vec::is_empty")]
    lead_events: Vec<FlightEvent>,
    #[serde(rename = "otherEvents", skip_serializing_if = "Vec::is_empty")]
    other_events: Vec<Vec<FlightEvent>>,
    #[serde(rename = "trackProgress", skip_serializing_if = "Vec::is_empty")]
    track_progress: Vec<Vec<u16>>,
    #[serde(rename = "trackHeadings", skip_serializing_if = "Vec::is_empty")]
    track_headings: Vec<Vec<[i16; 2]>>,
}

#[derive(Default)]
pub(super) struct Sampling {
    pub deadlines: Vec<u32>,
    pub visible: usize,
    pub record_lead: bool,
    events: Vec<FlightEvent>,
    lead_events: Vec<FlightEvent>,
    other_events: Vec<Vec<FlightEvent>>,
    track_progress: Vec<Vec<u16>>,
    course: Option<Geometry>,
    tracks: Vec<Vec<Pose>>,
    poses: Vec<Pose>,
}

impl Sampling {
    pub fn begin(
        &mut self,
        course: impl FnOnce() -> Course,
    ) -> (&mut Vec<Pose>, Option<&mut Vec<FlightEvent>>) {
        self.start(|| Geometry::Screens(course()))
    }

    pub fn begin_level(
        &mut self,
        level: &Level,
    ) -> (&mut Vec<Pose>, Option<&mut Vec<FlightEvent>>) {
        self.start(|| Geometry::Rooms {
            level: level.view(),
        })
    }

    fn start(
        &mut self,
        course: impl FnOnce() -> Geometry,
    ) -> (&mut Vec<Pose>, Option<&mut Vec<FlightEvent>>) {
        if self.course.is_none() {
            self.course = Some(course());
            self.tracks.reserve(self.visible);
        }
        (
            &mut self.poses,
            self.record_lead.then_some(&mut self.events),
        )
    }

    pub fn finish(&mut self, generation: usize) -> Option<Sample> {
        let (last, earlier) = self.poses.split_last().expect("recorded final pose");
        // Keep a regular stride through the game's fixed-rate frames. Always
        // take the original terminal sample, even for an early crash.
        let stride = earlier.len().div_ceil(MAX_FRAMES - 1).max(1);
        // A flight through several screens or rooms keeps gaps at most three
        // 15 Hz frames (200 ms), up to 1081 poses for the longest one.
        let stride = match self.course.as_ref() {
            Some(Geometry::Screens(course)) if course.screen_width.is_none() => stride,
            _ => stride.min(3),
        };
        let track: Vec<_> = earlier
            .iter()
            .step_by(stride)
            .chain([last])
            .copied()
            .collect();
        if self.record_lead {
            let events = std::mem::take(&mut self.events);
            if self.tracks.is_empty() {
                self.lead_events = events;
            } else {
                self.other_events.push(events);
            }
            if self.visible > 1 {
                self.track_progress
                    .push(track.iter().map(|p| p.progress).collect());
            }
        }
        self.poses.clear();
        self.tracks.push(track);
        (self.tracks.len() == self.visible).then(|| Sample {
            generation,
            track_headings: if self.record_lead {
                self.tracks
                    .iter()
                    .map(|track| track.iter().map(|p| p.heading).collect())
                    .collect()
            } else {
                Vec::new()
            },
            course: self.course.take().expect("recorded course geometry"),
            deadlines: std::mem::take(&mut self.deadlines),
            tracks: std::mem::take(&mut self.tracks),
            lead_events: std::mem::take(&mut self.lead_events),
            other_events: std::mem::take(&mut self.other_events),
            track_progress: std::mem::take(&mut self.track_progress),
        })
    }
}
