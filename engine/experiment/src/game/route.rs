//! Opt-in scrolling practice caves. A screen owns its exit shelf, so
//! appending another screen never redraws an earlier part of the cave.

use super::cave::{draws, Window};
use super::hazards::HAZARDS;
use super::rooms::{RoomSpec, MAX_ROOMS, MIN_ROOMS};
use super::sections::{choose, valid_section, DIFFICULTIES, SHAPES};
use super::{
    play, Cave, CourseSection, Craft, Recording, RoomPlan, Trial, HEIGHT, TICKS_PER_SECOND,
};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;

pub(super) const SCREEN_WIDTH: u32 = 64;
const WIDTH: f32 = SCREEN_WIDTH as f32;
const SPANS: usize = 16;
const MAX_SCREENS: usize = 6;
// Without gravity or drag a careful flight takes its time. Six seconds cut
// most trained flights short on Fully random.
const SECONDS_PER_SCREEN: u32 = 15;
pub(super) const SCREEN_TICKS: u32 = SECONDS_PER_SCREEN * TICKS_PER_SECOND;

// Screens keep their fields and the order of those in saves.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(untagged, try_from = "Fields")]
pub(crate) enum PlanRoute {
    Screens(Route),
    Rooms(RoomPlan),
}

/// Every field that a route can have. The length says which kind it is.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Fields {
    version: u8,
    seed: u32,
    #[serde(default, deserialize_with = "present")]
    screens: Option<usize>,
    #[serde(default, deserialize_with = "present")]
    picks: Option<Vec<u8>>,
    #[serde(default, deserialize_with = "present")]
    rooms: Option<usize>,
    #[serde(default, deserialize_with = "present")]
    plan: Option<Vec<RoomSpec>>,
}

// Like the optional section hazard, an explicit null isn't a choice.
fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    input: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(input).map(Some)
}

impl TryFrom<Fields> for PlanRoute {
    type Error = &'static str;

    fn try_from(fields: Fields) -> Result<Self, Self::Error> {
        let Fields {
            version,
            seed,
            screens,
            picks,
            rooms,
            plan,
        } = fields;
        match (screens, rooms) {
            (Some(screens), None) if plan.is_none() => Ok(Self::Screens(Route {
                version,
                seed,
                screens,
                picks,
            })),
            (None, Some(rooms)) if picks.is_none() => Ok(Self::Rooms(RoomPlan {
                version,
                seed,
                rooms,
                plan,
            })),
            _ => Err("a route needs either screens or rooms"),
        }
    }
}

impl PlanRoute {
    pub(crate) fn seed(&self) -> u32 {
        match self {
            Self::Screens(route) => route.seed,
            Self::Rooms(plan) => plan.seed,
        }
    }

    /// How many screens or rooms long.
    pub(crate) fn length(&self) -> usize {
        match self {
            Self::Screens(route) => route.screens,
            Self::Rooms(plan) => plan.rooms,
        }
    }

    #[cfg(test)]
    pub(crate) fn as_screens(&self) -> Option<&Route> {
        match self {
            Self::Screens(route) => Some(route),
            Self::Rooms(_) => None,
        }
    }

    #[cfg(test)]
    pub(crate) fn read_rooms(route: Value) -> Option<RoomPlan> {
        match serde_json::from_value(route) {
            Ok(Self::Rooms(plan)) => Some(plan),
            _ => None,
        }
    }

    // Serde also reads structs from arrays, and a unit choice from an object.
    // Plans and saves need named records, plain words and no explicit null.
    pub(crate) fn check_shape(route: &Value) -> Result<(), String> {
        if !route.is_object() || route.get("picks").is_some_and(|p| !p.is_array()) {
            return Err("route must be an object and picks must be an array".into());
        }
        if let Some(plan) = route.get("plan") {
            let named_room = |room: &Value| {
                room.is_object()
                    && ["kind", "difficulty", "hazard", "mover"]
                        .iter()
                        .all(|&field| room[field].is_string())
            };
            if !plan.as_array().is_some_and(|rooms| {
                (MIN_ROOMS..=MAX_ROOMS).contains(&rooms.len()) && rooms.iter().all(named_room)
            }) {
                return Err("route plan must contain two to six room objects".into());
            }
        }
        Ok(())
    }
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub(crate) struct Route {
    pub(crate) version: u8,
    pub(crate) seed: u32,
    pub(crate) screens: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) picks: Option<Vec<u8>>,
}

pub(crate) fn valid_route(style: &str, sections: Option<&[CourseSection]>, route: &Route) -> bool {
    if route.version != 4 || route.seed == 0 || !(2..=MAX_SCREENS).contains(&route.screens) {
        return false;
    }
    match (style, sections, route.picks.as_deref()) {
        ("custom", Some(parts), Some(picks)) => {
            parts.len() == route.screens
                && parts.iter().all(valid_section)
                && picks.len() == route.screens
                && picks.iter().all(|&p| p < 5)
        }
        (_, None, None) => super::valid_course(style, None),
        _ => false,
    }
}

pub(crate) fn trial_route<'a, 'n>(
    craft: impl Into<Craft<'n>>,
    seed: u32,
    style: &str,
    record: impl Into<Recording<'a>>,
    sections: Option<&[CourseSection]>,
    route: &Route,
) -> Trial {
    assert!(
        valid_route(style, sections, route),
        "invalid scrolling cave"
    );
    play(
        craft.into(),
        Cave::scrolling(seed, style, sections, route),
        record.into(),
    )
}

// The first checkpoint and finish stay in Cave, shared with the old rooms.
#[derive(Debug, PartialEq)]
pub(super) struct Scroll {
    pub extra_windows: Vec<Window>,
}

impl Scroll {
    pub fn length(&self) -> f32 {
        (self.extra_windows.len() + 2) as f32 * WIDTH
    }

    pub fn timeout_ticks(&self) -> u32 {
        (self.extra_windows.len() + 2) as u32 * SCREEN_TICKS
    }
}

// Mix each screen independently. The public plan seed and choice never
// consume draws from the session's schedule or the population.
fn screen_seed(seed: u32, route: &Route, i: usize) -> u32 {
    let pick = route.picks.as_ref().map_or(0, |p| u32::from(p[i]));
    let slot = 5 * i as u32 + pick;
    let mut x = seed ^ route.seed.rotate_left(13) ^ slot.wrapping_mul(0x9e37_79b9);
    x = (x ^ (x >> 16)).wrapping_mul(0x7feb_352d);
    x = (x ^ (x >> 15)).wrapping_mul(0x846c_a68b);
    x ^ (x >> 16)
}

struct Screen<'a> {
    shape: &'a str,
    hazard: &'a str,
    half_gap: f32,
    bend: f32,
    aperture: Option<[f32; 2]>,
}

impl<'a> Screen<'a> {
    fn draw(
        style: &str,
        section: Option<&'a CourseSection>,
        featured: bool,
        draw: &mut impl FnMut(f32) -> f32,
    ) -> Self {
        // Keep the warm-ups broad. Gentle navigation changes direction
        // from one screen to the next without introducing spikes.
        let (half_gap, bend, aperture) = match style {
            "starter" => (15.5 + draw(0.75), 1.5 + draw(0.75), None),
            "chamber" => (
                13.5 + draw(0.75),
                1.0 + draw(2.0),
                Some([0.5, 0.28 + draw(0.44)]),
            ),
            "breeze" => (13.0 + draw(0.75), 3.5 + draw(1.0), Some([0.84, 0.5])),
            "gentle" => (
                8.5 + draw(0.75),
                7.5 + draw(2.0),
                Some([0.7, 0.4 + draw(0.2)]),
            ),
            _ => {
                let (shape, difficulty, hazard) = match section {
                    Some(part) => (
                        part.shape.as_str(),
                        part.difficulty.as_str(),
                        part.hazard.as_deref().unwrap_or("none"),
                    ),
                    // A wholly random route always gets a shaft and a
                    // natural obstacle in one of its first two screens.
                    None if featured => (
                        if draw(1.0) < 0.5 { "drop" } else { "chimney" },
                        if draw(1.0) < 0.5 { "medium" } else { "hard" },
                        "random",
                    ),
                    None => (
                        "random",
                        "random",
                        if draw(1.0) < 0.5 { "random" } else { "none" },
                    ),
                };
                let shape = choose(shape, &SHAPES, draw(1.0));
                let difficulty = choose(difficulty, &DIFFICULTIES, draw(1.0));
                let hazard = choose(hazard, &HAZARDS, draw(1.0));
                let (gap, opening) = match difficulty {
                    "easy" => (9.5, 0.8),
                    "medium" => (7.0, 0.7),
                    "hard" => (5.0, 0.58),
                    _ => unreachable!("validated difficulty"),
                };
                return Self {
                    shape,
                    hazard,
                    half_gap: gap + draw(0.5),
                    bend: 8.0 + draw(2.5),
                    aperture: Some([opening, 0.42 + draw(0.16)]),
                };
            }
        };
        Self {
            shape: if style == "gentle" && featured {
                "dip"
            } else {
                "arch"
            },
            half_gap,
            bend,
            aperture,
            hazard: "none",
        }
    }

    // The opening levels off for two spans at the exit. Shape changes
    // happen between x=12 and x=56. Keep enough space for every repeated
    // climb or drop without scaling the earlier screens to fit later ones.
    fn centre(&self, entry: f32, step: f32, i: usize) -> f32 {
        let ramp = |a: f32, b: f32| ((i as f32 - a) / (b - a)).clamp(0.0, 1.0);
        let room =
            |sign: f32| (if sign > 0.0 { HEIGHT - entry } else { entry }) - self.half_gap - 0.5;
        match self.shape {
            "straight" => entry,
            "arch" | "dip" => {
                let sign = if self.shape == "arch" { 1.0 } else { -1.0 };
                entry + sign * self.bend.min(room(sign)) * (ramp(3.0, 8.0) - ramp(9.0, 14.0))
            }
            "slalom" => {
                let wave = ramp(3.0, 6.0) - 2.0 * ramp(6.0, 11.0) + ramp(11.0, 14.0);
                entry + (0.64 * self.bend).min(room(1.0)).min(room(-1.0)) * wave
            }
            "rise" | "chimney" | "drop" => {
                let sign = if self.shape == "drop" { -1.0 } else { 1.0 };
                let (reach, climb) = if self.shape == "rise" {
                    (0.32 * self.bend, ramp(5.0, 12.0))
                } else {
                    (0.52 * self.bend, ramp(6.0, 11.0))
                };
                let low = reach.min(room(-sign));
                let high = reach.min(room(sign) - step);
                entry
                    + sign
                        * (-low * ramp(3.0, 5.0) + (low + step + high) * climb
                            - high * ramp(12.0, 14.0))
            }
            _ => unreachable!("validated shape"),
        }
    }
}

impl Cave {
    pub(super) fn scrolling(
        seed: u32,
        style: &str,
        sections: Option<&[CourseSection]>,
        route: &Route,
    ) -> Self {
        let spans = route.screens * SPANS;
        let mut layout = draws(seed ^ route.seed.rotate_left(7));
        let mut entry = HEIGHT * 0.5 - 0.75 + layout(1.5);
        let featured = layout(2.0) as usize;
        let mut cave = Self {
            spans,
            start: 4.0 + layout(3.0),
            gate: WIDTH,
            finish: WIDTH * route.screens as f32 - 5.0,
            gate_window: None,
            finish_window: None,
            scroll: Some(Scroll {
                extra_windows: vec![None; route.screens - 2],
            }),
            floor: vec![0.0; spans + 1],
            roof: vec![0.0; spans + 1],
            hazards: vec![None; route.screens],
        };
        for i in 0..route.screens {
            let mut draw = draws(screen_seed(seed, route, i));
            let screen = Screen::draw(style, sections.map(|s| &s[i]), i % 2 == featured, &mut draw);
            let start = i * SPANS;
            let step = 1.0 + draw(0.35);
            let pinch = 0.1 + draw(0.3);
            // Start the blend after the preceding screen's flat exit.
            let previous = if i == 0 {
                screen.half_gap
            } else {
                (cave.roof[start] - cave.floor[start]) * 0.5
            };
            let first = if i == 0 { 0 } else { 2 };
            for k in first..=SPANS {
                let centre = screen.centre(entry, step, k);
                let half_gap = match k {
                    2 => (previous + screen.half_gap) * 0.5,
                    4..=13 => screen.half_gap - pinch * (1.0 - (k as f32 - 8.5).abs() / 5.5),
                    _ => screen.half_gap,
                };
                cave.floor[start + k] = centre - half_gap;
                cave.roof[start + k] = centre + half_gap;
            }
            entry = screen.centre(entry, step, SPANS);
            cave.hazards[i] = cave.place_hazard(
                start + 3..start + 14,
                screen.hazard,
                draw(1.0) < 0.5,
                draw(1.0),
                0.4 + draw(0.06),
            );

            // A whole flat span beyond a seam keeps the opening and its
            // clearance independent of the next screen's profile.
            let end = start + SPANS;
            let x = if end == spans {
                cave.finish
            } else {
                cave.floor[end + 1] = cave.floor[end];
                cave.roof[end + 1] = cave.roof[end];
                WIDTH * (i + 1) as f32
            };
            let window = screen
                .aperture
                .map(|[fraction, centre]| cave.window(x, fraction, centre));
            if i == 0 {
                cave.gate_window = window;
            } else if i + 1 == route.screens {
                cave.finish_window = window;
            } else {
                cave.scroll.as_mut().unwrap().extra_windows[i - 1] = window;
            }
        }
        cave
    }
}
