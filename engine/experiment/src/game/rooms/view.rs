//! What the planner and replay need to draw a cave. The route stays out,
//! it only exists for scoring.

use super::{Difficulty, HazardKind, Kind, Level, MoverKind, Point};
use crate::game::TICKS_PER_SECOND;
use serde::Serialize;

// Widen before writing, so JavaScript reads back the exact game numbers.
type Wide = [f64; 2];

fn wide(p: Point) -> Wide {
    p.map(f64::from)
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LevelView {
    layout: u8,
    size: Wide,
    start: Wide,
    time_limit_ms: u32,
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
