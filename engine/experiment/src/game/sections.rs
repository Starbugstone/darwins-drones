//! One practice cave, laid out from left to right. The ledge ends at x=12,
//! the last section ends at x=92 and the finish is on the flat just beyond.
//! Each join belongs to both neighbours and blends their passage widths.

use super::cave::{draws, Cave, HEIGHT, SECTION_SPANS};
use super::hazards::HAZARDS;
use serde::{Deserialize, Deserializer, Serialize};

pub(super) const SHAPES: [&str; 7] = [
    "straight", "rise", "dip", "arch", "slalom", "chimney", "drop",
];
pub(super) const DIFFICULTIES: [&str; 3] = ["easy", "medium", "hard"];
pub(super) const MAX_SECTIONS: usize = 5;
const FIRST: usize = 3;
const LAST: usize = SECTION_SPANS - 1;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct CourseSection {
    pub(crate) shape: String,
    pub(crate) difficulty: String,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "read_hazard"
    )]
    pub(crate) hazard: Option<String>,
}

// Old saves omit this field. If present, it must be a string, even for "none".
fn read_hazard<'de, D: Deserializer<'de>>(input: D) -> Result<Option<String>, D::Error> {
    String::deserialize(input).map(Some)
}

pub(crate) fn valid_course(style: &str, sections: Option<&[CourseSection]>) -> bool {
    match (style, sections) {
        ("starter" | "breeze" | "chamber" | "gentle" | "random", None) => true,
        ("custom", Some(parts)) => {
            (1..=MAX_SECTIONS).contains(&parts.len()) && parts.iter().all(valid_section)
        }
        _ => false,
    }
}

pub(super) fn valid_section(part: &CourseSection) -> bool {
    (part.shape == "random" || SHAPES.contains(&part.shape.as_str()))
        && (part.difficulty == "random" || DIFFICULTIES.contains(&part.difficulty.as_str()))
        && part
            .hazard
            .as_deref()
            .is_none_or(|h| matches!(h, "none" | "random") || HAZARDS.contains(&h))
}

// Always draw both choices, even if a player pins one of them. Editing an
// earlier section then leaves later random choices on the same seed intact.
pub(super) fn choose<'a>(value: &'a str, options: &[&'a str], roll: f32) -> &'a str {
    if value == "random" {
        options[(roll * options.len() as f32) as usize]
    } else {
        value
    }
}

// Rise climbs to a new level. Dip and arch return to the entrance height.
// Slalom goes above, below, then back. Short sections use smaller bends.
fn offset(shape: &str, t: f32, spans: f32) -> f32 {
    let peak = |u: f32| 1.0 - (2.0 * u - 1.0).abs();
    match shape {
        "straight" => 0.0,
        "rise" => 0.85 * spans * t * t * (3.0 - 2.0 * t),
        "chimney" | "drop" => {
            // A steep middle run between level shelves, unlike the long,
            // gradual rise. Leave at least one flat facet at either end.
            let run = (spans - 2.0).min(8.0);
            let climb = ((t - 0.5) * spans + run * 0.5).clamp(0.0, run);
            let step = if shape == "chimney" { 2.7 } else { -2.7 };
            step * climb
        }
        "dip" => -(1.35 * spans).min(8.0) * peak(t),
        "arch" => (1.35 * spans).min(8.0) * peak(t),
        "slalom" => {
            let wave = if t < 0.5 {
                peak(2.0 * t)
            } else {
                -peak(2.0 * t - 1.0)
            };
            (0.675 * spans).min(6.5) * wave
        }
        _ => unreachable!("validated section shape"),
    }
}

// The three-section division is 6, 7, 7. Start on a longer part there.
// Four and five part caves join two or three short shafts into a staircase.
fn vertical_run(count: usize, roll: f32) -> std::ops::Range<usize> {
    let length = count.saturating_sub(2).max(1);
    let first = usize::from(count == 3);
    let choices = count + 1 - first - length;
    let start = first + (roll * choices as f32) as usize;
    start..start + length
}

pub(super) fn boundary(i: usize, count: usize) -> usize {
    FIRST + i * (LAST - FIRST) / count
}

impl Cave {
    /// Only whole-cave random reserves a vertical run and a natural hazard.
    /// In a custom cave each field rolls independently, including "random".
    pub fn planned(seed: u32, sections: Option<&[CourseSection]>) -> Self {
        let mut draw = draws(seed);
        let start = 4.0 + draw(5.5);
        let gate = 44.0 + draw(14.0);
        let finish = 92.0 + draw(1.0);
        let count = sections.map_or(1 + draw(MAX_SECTIONS as f32) as usize, |parts| parts.len());

        // Extra draws stay separate from the original custom layout sequence.
        let mut scenery = draws(seed ^ u32::from_be_bytes(*b"ROCK"));
        let vertical = vertical_run(count, scenery(1.0));
        let shaft = if scenery(1.0) < 0.5 {
            "chimney"
        } else {
            "drop"
        };
        let mut centre = [0.0; SECTION_SPANS + 1];
        let mut half_width = [0.0; SECTION_SPANS + 1];
        let mut first = FIRST;
        for i in 0..count {
            let (shape, difficulty) = sections.map_or(("random", "random"), |parts| {
                (parts[i].shape.as_str(), parts[i].difficulty.as_str())
            });
            let rolled = choose(shape, &SHAPES, draw(1.0));
            let shape = if sections.is_none() && vertical.contains(&i) {
                shaft
            } else {
                rolled
            };
            let difficulty = choose(difficulty, &DIFFICULTIES, draw(1.0));
            let half_gap = match difficulty {
                "easy" => 9.5,
                "medium" => 7.0,
                "hard" => 4.75,
                _ => unreachable!("validated section difficulty"),
            } + draw(0.5);
            let variation = 0.9 + draw(0.1);
            let last = boundary(i + 1, count);
            let spans = (last - first) as f32;
            if i == 0 {
                half_width[..=first].fill(half_gap);
            } else {
                half_width[first] = (half_width[first] + half_gap) * 0.5;
            }
            half_width[first + 1..=last].fill(half_gap);
            let entrance = centre[first];
            for (step, y) in centre[first + 1..=last].iter_mut().enumerate() {
                let t = (step + 1) as f32 / spans;
                *y = entrance + variation * offset(shape, t, spans);
            }
            first = last;
        }
        centre[SECTION_SPANS] = centre[LAST];
        half_width[SECTION_SPANS] = half_width[LAST];

        // Fit a stack of shafts as a whole. Clipping individual summits
        // would flatten later choices. Original profiles fit at full size.
        let low = centre.iter().copied().fold(0.0, f32::min);
        let high = centre.iter().copied().fold(0.0, f32::max);
        let range = high - low;
        let scale = if range > 23.0 { 23.0 / range } else { 1.0 };
        let spare = HEIGHT - 20.0 - range * scale;
        let shift = 10.0 - low * scale + spare * (0.3 + draw(0.4));
        let mut cave = Self {
            spans: SECTION_SPANS,
            start,
            gate,
            finish,
            gate_window: None,
            finish_window: None,
            floor: (0..=SECTION_SPANS)
                .map(|i| shift + centre[i] * scale - half_width[i])
                .collect(),
            roof: (0..=SECTION_SPANS)
                .map(|i| shift + centre[i] * scale + half_width[i])
                .collect(),
            hazards: vec![None; MAX_SECTIONS],
            scroll: None,
        };
        cave.add_hazards(count, sections, scenery);
        cave.with_windows(0.72, [0.5; 2])
    }
}
