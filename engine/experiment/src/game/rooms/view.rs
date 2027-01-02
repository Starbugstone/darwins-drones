//! The level as seen in a replay. Only a builder example adds a suggested line.

use super::{Difficulty, HazardKind, Kind, Level, MoverKind, Point};
use crate::game::{PlanRoute, TICKS_PER_SECOND};
use serde::Serialize;

// Widen before writing, so JavaScript reads back the exact game numbers.
type Wide = [f64; 2];

fn wide(p: Point) -> Wide {
    p.map(f64::from)
}

/// Draw a fresh example without a session or any pilot draws. Accept only the
/// builder's static room plans. The same checks as training reject positional
/// records, explicit nulls, duplicate fields and incompatible lengths.
pub fn preview_rooms(route_json: &str, cave_seed: u32) -> Result<String, String> {
    #[derive(Serialize)]
    struct Example {
        #[serde(flatten)]
        level: LevelView,
        path: Vec<Wide>,
    }

    PlanRoute::check_shape(&serde_json::from_str(route_json).map_err(|e| e.to_string())?)?;
    let route: PlanRoute = serde_json::from_str(route_json).map_err(|e| e.to_string())?;
    let PlanRoute::Rooms(plan) = route else {
        return Err("expected a room plan".into());
    };
    if !super::valid_plan("custom", &plan)
        || !plan
            .plan
            .as_ref()
            .is_some_and(|rooms| rooms.iter().all(|r| r.mover == MoverKind::None))
    {
        return Err("expected a custom plan without moving obstacles".into());
    }
    let level = Level::build("custom", &plan, cave_seed);
    let path = super::guide::example_path(&level).ok_or("no line through this example")?;
    serde_json::to_string(&Example {
        level: level.view(),
        path: path.into_iter().map(wide).collect(),
    })
    .map_err(|e| e.to_string())
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LevelView {
    layout: u8,
    size: Wide,
    start: Wide,
    time_limit_ms: u32,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    gate_limits_ms: Vec<u32>,
    rings: Vec<Vec<Wide>>,
    rooms: Vec<RoomView>,
    gates: Vec<GateView>,
    hazards: Vec<HazardView>,
    movers: Vec<MoverView>,
}

#[derive(Debug, PartialEq, Serialize)]
struct RoomView {
    kind: Kind,
    difficulty: Difficulty,
    hazard: HazardKind,
    mover: MoverKind,
    x0: f64,
    y0: f64,
    x1: f64,
    y1: f64,
    gates: [usize; 2],
}

#[derive(Debug, PartialEq, Serialize)]
struct GateView {
    a: Wide,
    b: Wide,
    span: [Wide; 2],
    dir: Wide,
    room: usize,
    turn: bool,
}

#[derive(Debug, PartialEq, Serialize)]
struct HazardView {
    kind: HazardKind,
    shape: [Wide; 3],
    room: usize,
}

#[derive(Debug, PartialEq, Serialize)]
struct MoverView {
    kind: MoverKind,
    a: Wide,
    b: Wide,
    r: f64,
    travel: Wide,
    period: u32,
    phase: u32,
    anchored: bool,
    room: usize,
}

impl Level {
    pub fn view(&self) -> LevelView {
        LevelView {
            layout: 5,
            size: wide(self.size),
            start: wide(self.start),
            gate_limits_ms: self
                .gate_ticks
                .iter()
                .map(|ticks| ticks * 1000 / TICKS_PER_SECOND)
                .collect(),
            time_limit_ms: self.time_ticks * 1000 / TICKS_PER_SECOND,
            rings: self
                .rings
                .iter()
                .map(|ring| {
                    self.walls[ring.clone()]
                        .iter()
                        .map(|wall| wide(wall.a))
                        .collect()
                })
                .collect(),
            rooms: self
                .rooms
                .iter()
                .map(|room| RoomView {
                    kind: room.spec.kind,
                    difficulty: room.spec.difficulty,
                    hazard: room.spec.hazard,
                    mover: room.spec.mover,
                    x0: room.x[0].into(),
                    y0: room.y[0].into(),
                    x1: room.x[1].into(),
                    y1: room.y[1].into(),
                    gates: [room.gates.start, room.gates.end],
                })
                .collect(),
            gates: self
                .gates
                .iter()
                .map(|gate| GateView {
                    a: wide(gate.a),
                    b: wide(gate.b),
                    span: gate.span.map(wide),
                    dir: wide(gate.dir),
                    room: gate.room,
                    turn: gate.turn,
                })
                .collect(),
            hazards: self
                .hazards
                .iter()
                .map(|hazard| HazardView {
                    kind: hazard.kind,
                    shape: hazard.shape.map(wide),
                    room: hazard.room,
                })
                .collect(),
            movers: self
                .movers
                .iter()
                .map(|mover| MoverView {
                    kind: mover.kind,
                    a: wide(mover.a),
                    b: wide(mover.b),
                    r: mover.r.into(),
                    travel: wide(mover.travel),
                    period: mover.period,
                    phase: mover.phase,
                    anchored: mover.anchored,
                    room: mover.room,
                })
                .collect(),
        }
    }
}
