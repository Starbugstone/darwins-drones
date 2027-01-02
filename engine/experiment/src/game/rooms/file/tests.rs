//! Practice caves only. Nothing makes a cave for a challenge yet.

use super::super::tests::{custom, every_room, random};
use super::*;
use serde_json::{json, Value};

fn again(level: &Level) -> Level {
    let read = Level::read(&level.write()).unwrap();
    // The file has only the doorway of the way through. Nothing in a flight asks for more.
    assert_eq!(read.route[1].y, level.route[1].y);
    Level {
        gate_ticks: level.gate_ticks.clone(),
        pace_ticks: level.pace_ticks,
        route: level.route.clone(),
        ..read
    }
}

#[test]
fn every_cave_comes_back_to_the_last_bit() {
    for (i, spec) in every_room().enumerate() {
        // One room of each kind, twice, so that the second stands somewhere else.
        let level = Level::build("custom", &custom(&[spec, spec]), i as u32);
        assert!(again(&level) == level, "{spec:?}");
    }
    for rooms in 2..=MAX_ROOMS {
        for seed in 1..=10 {
            let level = Level::build("random", &random(rooms), seed);
            assert!(again(&level) == level, "{rooms} rooms, seed {seed}");
        }
    }
    for seed in 1..=10 {
        let level = Level::twelve_rooms(seed, true);
        assert_eq!(level.rooms.len(), 12);
        assert_eq!(level.movers.len(), 12);
        assert!(level.hazards.len() > 6);
        assert!(level.gates.len() > MAX_GATES && level.time_ticks == MAX_OFFICIAL_TICKS);
        assert!(again(&level) == level, "twelve rooms, seed {seed}");
    }
}

fn cave() -> Value {
    serde_json::from_slice(&Level::twelve_rooms(1, true).write()).unwrap()
}

fn wrong(cave: &Value) -> String {
    Level::read(cave.to_string().as_bytes())
        .err()
        .unwrap_or_else(|| "nothing".into())
}

fn shift(value: &mut Value, by: f64) {
    *value = json!(value.as_f64().unwrap() + by);
}

/// A list that is far too long, or empty.
fn many(value: &mut Value, count: usize) {
    let first = value[0].clone();
    *value = json!(vec![first; count]);
}

type Break = (&'static str, fn(&mut Value));

#[test]
fn a_broken_file_is_refused_and_says_why() {
    let breaks: &[Break] = &[
        ("another version of the file", |c| c["version"] = json!(2)),
        ("too many rooms, or none", |c| c["rooms"] = json!([])),
        ("too many rooms, or none", |c| many(&mut c["rooms"], 13)),
        ("too many gates, or none", |c| c["gates"] = json!([])),
        ("too many gates, or none", |c| many(&mut c["gates"], 37)),
        ("too many outlines, or none", |c| c["rings"] = json!([])),
        ("too many outlines, or none", |c| many(&mut c["rings"], 39)),
        ("too many walls", |c| many(&mut c["rings"][0], 1281)),
        ("too many obstacles or spikes", |c| {
            many(&mut c["movers"], 13)
        }),
        ("too many obstacles or spikes", |c| {
            many(&mut c["hazards"], 13)
        }),
        ("too much time, or none", |c| c["ticks"] = json!(0)),
        ("too much time, or none", |c| {
            c["ticks"] = json!(MAX_OFFICIAL_TICKS + 1)
        }),
        ("too large or too small", |c| c["size"][0] = json!(1e300)),
        ("too large or too small", |c| c["size"][1] = json!(-1)),
        ("something lies outside of the cave", |c| {
            c["rings"][0][3][0] = json!(1e300)
        }),
        ("something lies outside of the cave", |c| {
            c["rings"][0][3][1] = json!(-0.1)
        }),
        ("something lies outside of the cave", |c| {
            c["start"][1] = json!(-1e300)
        }),
        ("something lies outside of the cave", |c| {
            c["gates"][4]["span"][1][0] = json!(1e300)
        }),
        ("something lies outside of the cave", |c| {
            c["rooms"][4]["y"][1] = json!(1e300)
        }),
        ("something lies outside of the cave", |c| {
            c["hazards"][1]["shape"][1][1] = json!(1e300)
        }),
        ("a room of no known kind", |c| {
            c["rooms"][2]["spec"]["kind"] = json!("random")
        }),
        ("a room of no known kind", |c| {
            c["rooms"][2]["spec"]["difficulty"] = json!("random")
        }),
        ("the rooms don't follow each other", |c| {
            shift(&mut c["rooms"][2]["x"][0], 1.0)
        }),
        ("the rooms don't follow each other", |c| {
            let end = c["rooms"][0]["x"][1].clone();
            c["rooms"][0]["x"][0] = end;
        }),
        ("a gate in the wrong room, or a room without one", |c| {
            c["gates"][0]["room"] = json!(1)
        }),
        ("a gate in the wrong room, or a room without one", |c| {
            c["rooms"][0]["gates"]["start"] = json!(1)
        }),
        ("a gate in the wrong room, or a room without one", |c| {
            c["rooms"][11]["gates"]["end"] = json!(99)
        }),
        ("a gate in the wrong room, or a room without one", |c| {
            // One gate more than the rooms know of.
            let last = c["gates"].as_array().unwrap().last().unwrap().clone();
            c["gates"].as_array_mut().unwrap().push(last);
        }),
        ("a gate that faces no side", |c| {
            c["gates"][0]["dir"] = json!([0, 0])
        }),
        ("a gate that faces no side", |c| {
            c["gates"][0]["dir"] = json!([0.7, 0.7])
        }),
        ("a gate that faces no side", |c| {
            c["gates"][0]["dir"] = json!([1e300, 0])
        }),
        ("a gate that isn't straight", |c| {
            shift(&mut c["gates"][0]["a"][0], 0.5)
        }),
        ("a gate that isn't straight", |c| {
            shift(&mut c["gates"][0]["a"][1], -9.0)
        }),
        ("a gate that Pip doesn't fit through", |c| {
            c["gates"][0]["b"] = c["gates"][0]["a"].clone()
        }),
        ("a gate that Pip doesn't fit through", |c| {
            // Into the roof.
            let gate = &mut c["gates"][0];
            for end in ["a", "b"] {
                shift(&mut gate[end][1], 5.0);
            }
            shift(&mut gate["span"][1][1], 5.0);
        }),
        ("gates without a distance between them", |c| {
            c["gates"][1]["s"] = c["gates"][0]["s"].clone()
        }),
        ("gates without a distance between them", |c| {
            c["gates"][1]["s"] = json!(1e300)
        }),
        ("gates without a distance between them", |c| {
            c["gates"][0]["s"] = json!(0)
        }),
        ("a way that is too long", |c| {
            c["gates"].as_array_mut().unwrap().last_mut().unwrap()["s"] = json!(2160.1)
        }),
        ("an obstacle of no known kind or size", |c| {
            c["movers"][0]["kind"] = json!("none")
        }),
        ("an obstacle of no known kind or size", |c| {
            c["movers"][0]["r"] = json!(0)
        }),
        ("an obstacle of no known kind or size", |c| {
            c["movers"][0]["a"][0] = json!(1e300)
        }),
        ("an obstacle of no known kind or size", |c| {
            c["movers"][0]["room"] = json!(12)
        }),
        ("an obstacle without a clock", |c| {
            c["movers"][0]["period"] = json!(0)
        }),
        ("an obstacle without a clock", |c| {
            c["movers"][0]["period"] = json!(u32::MAX)
        }),
        ("an obstacle without a clock", |c| {
            c["movers"][0]["phase"] = c["movers"][0]["period"].clone()
        }),
        ("an obstacle that is too fast", |c| {
            c["movers"][0]["period"] = json!(2);
            c["movers"][0]["phase"] = json!(0);
        }),
        // On average it's slow enough, but not in the middle of its way.
        ("an obstacle that is too fast", |c| {
            let mover = &mut c["movers"][0];
            let way = [0, 1].map(|i| mover["travel"][i].as_f64().unwrap());
            let slowest = way[0].hypot(way[1]) / f64::from(MAX_MOVER_STEP);
            mover["period"] = json!((2.9 * slowest) as u32);
            mover["phase"] = json!(0);
        }),
        ("a spike of no known kind", |c| {
            c["hazards"][0]["kind"] = json!("random")
        }),
        ("a spike of no known kind", |c| {
            c["hazards"][0]["room"] = json!(12)
        }),
        ("a wall without a length", |c| {
            c["rings"][0][4] = c["rings"][0][3].clone()
        }),
        ("a wall without a length", |c| {
            c["rings"][1].as_array_mut().unwrap().truncate(2);
        }),
        ("an outline that runs the wrong way", |c| {
            c["rings"][0].as_array_mut().unwrap().reverse()
        }),
        ("an outline that runs the wrong way", |c| {
            c["rings"][1].as_array_mut().unwrap().reverse()
        }),
        ("a start where Pip doesn't fit or stand", |c| {
            shift(&mut c["start"][1], -0.1)
        }),
        ("a start where Pip doesn't fit or stand", |c| {
            shift(&mut c["start"][1], 0.3)
        }),
        ("a start where Pip doesn't fit or stand", |c| {
            let start = c["start"].clone();
            c["movers"][0]["a"] = start.clone();
            c["movers"][0]["b"] = start;
        }),
        ("walls that cross or touch", |c| {
            // The tip of an island reaches into the floor below it.
            let at = c["rings"][1][0].clone();
            c["rings"][1] = json!([[at[0], 0.5], at, [at[0].as_f64().unwrap() + 1.0, at[1]]]);
        }),
        ("walls that cross or touch", |c| {
            // An island like the first, and exactly there.
            let island = c["rings"][1].clone();
            c["rings"].as_array_mut().unwrap().push(island);
        }),
        ("an island that isn't in open space", |c| {
            let corner = json!([[0.5, 0.5], [0.5, 1.5], [1.5, 0.5]]);
            c["rings"].as_array_mut().unwrap().push(corner);
        }),
    ];
    let whole = cave();
    assert_eq!(wrong(&whole), "nothing");
    for (i, (says, change)) in breaks.iter().enumerate() {
        let mut broken = whole.clone();
        change(&mut broken);
        assert_eq!(wrong(&broken), *says, "break {i}");
    }
}

#[test]
fn what_isnt_a_cave_is_refused_without_quoting_it() {
    let whole = cave().to_string();
    let mut other = cave();
    other["secret 4711"] = json!("secret 4711");
    let mut kind = cave();
    kind["rooms"][0]["spec"]["kind"] = json!("secret 4711");
    let mut missing = cave();
    missing["gates"][0].as_object_mut().unwrap().remove("s");
    // A later version might need what a field says, so none is skipped.
    let more = ["rooms", "gates", "movers", "hazards"].map(|part| {
        let mut file = cave();
        file[part][0]["secret 4711"] = json!(4711);
        file.to_string()
    });
    let files = [
        String::new(),
        "null".into(),
        "[]".into(),
        whole[..whole.len() - 1].into(),
        whole.clone() + "}",
        other.to_string(),
        kind.to_string(),
        missing.to_string(),
    ];
    for file in files.into_iter().chain(more) {
        let error = Level::read(file.as_bytes()).unwrap_err();
        assert!(error.starts_with("not a cave file, see line "), "{error}");
        assert!(!error.contains("4711"));
    }
}

/// Change one value anywhere in the file. Whatever it is, reading must end with a cave or an error.
#[test]
fn no_single_wrong_value_makes_it_panic() {
    fn leaves(value: &Value) -> usize {
        match value {
            Value::Array(parts) => parts.iter().map(leaves).sum(),
            Value::Object(parts) => parts.values().map(leaves).sum(),
            _ => 1,
        }
    }
    fn change(value: &mut Value, at: &mut usize, new: &Value) {
        match value {
            Value::Array(parts) => parts.iter_mut().for_each(|part| change(part, at, new)),
            Value::Object(parts) => parts.values_mut().for_each(|part| change(part, at, new)),
            _ => {
                if *at == 0 {
                    *value = new.clone();
                }
                *at = at.wrapping_sub(1);
            }
        }
    }
    // One with an island, one with turns, and in both a spike and an obstacle.
    let full = |kind| {
        every_room()
            .filter(|room| room.kind == kind)
            .last()
            .unwrap()
    };
    let rooms = [full(Kind::Cavern), full(Kind::HookUp)];
    let level = Level::build("custom", &custom(&rooms), 1);
    assert_eq!((level.movers.len(), level.hazards.len()), (2, 2));
    let whole: Value = serde_json::from_slice(&level.write()).unwrap();
    let found = leaves(&whole);
    let values = [0.0, -1.0, 0.5, 1e-30, 40.0, 1e6, 1e300].map(|v| json!(v));
    let words = [
        json!(null),
        json!("random"),
        json!(true),
        json!(0),
        json!(1),
        json!(u32::MAX),
        json!(u64::MAX),
    ];
    let mut read = 0;
    for leaf in 0..found {
        // Every value in every place would take too long.
        for new in values.iter().chain(&words).skip(leaf % 3).step_by(3) {
            let mut broken = whole.clone();
            change(&mut broken, &mut { leaf }, new);
            read += u32::from(Level::read(broken.to_string().as_bytes()).is_ok());
        }
    }
    assert!(found > 200 && read > 0);
}
