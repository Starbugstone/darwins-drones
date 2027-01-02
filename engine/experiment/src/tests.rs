//! Session fixtures use synthetic populations. Recording tests replay individual games.

mod attribution;
mod extras;
mod memories;
mod two_screens;

use super::*;
use game::fixtures::{finish_weights, impact_weights};
use game::{Gates, Habits, Trial};
use serde_json::json;

// Existing game and checkpoint fixtures request either a full tape or no tape.
impl From<bool> for Recording<'_> {
    fn from(record: bool) -> Self {
        if record {
            Self::Comparison
        } else {
            Self::None
        }
    }
}

impl Session {
    pub(super) fn advance_with(
        &mut self,
        count: u32,
        mut play: impl FnMut(&Network, u32, &str, bool) -> Trial,
    ) -> String {
        self.advance_recorded(count, |net, seed, style, record| {
            let mut trial = play(net, seed, style, !matches!(record, Recording::None));
            if let Recording::Live(sampling) = record {
                sampling.record_fixture(&trial.tape.take().unwrap());
            }
            trial
        })
    }
}

impl Sampling {
    fn record_fixture(&mut self, tape: &Value) {
        use serde::Deserialize;
        let (poses, _) = self.begin(|| sample::Course::deserialize(tape).unwrap());
        poses.extend(
            tape["frames"]
                .as_array()
                .unwrap()
                .iter()
                .map(|frame| sample::Pose::deserialize(frame).unwrap()),
        );
    }
}

fn config(generations: usize, visible: usize) -> Value {
    json!({
        "population":16, "generations":generations, "visible":visible,
        "style":"gentle", "preset":"balanced"
    })
}

fn session(generations: usize, visible: usize) -> Session {
    Session::new(&config(generations, visible).to_string(), 0).unwrap()
}

fn take_field(update: &mut Value, key: &str) -> Value {
    update.as_object_mut().unwrap().remove(key).unwrap()
}

fn outcome(finished: bool) -> Trial {
    Trial {
        deadline: None,
        finished,
        checkpoint: finished,
        progress: if finished { 1.0 } else { 0.25 },
        hp: if finished { 80 } else { 0 },
        ms: 4000,
        gates: None,
        backtracked: 0,
        habits: Habits::default(),
        tape: None,
    }
}

fn tape(slot: usize) -> Value {
    json!({
        "length":22, "height":8, "gate":11, "finish":20,
        "roof":[[0,8],[22,7]], "floor":[[0,0],[22,1]],
        "frames":[
            {"t":0,"x":1,"y":1,"a":0,"hp":100,"rays":[[1,2]],"memory":[0.5]},
            {"t":4000,"x":slot,"y":2.5,"a":-0.25,"hp":if slot < 8 {0} else {80}}
        ]
    })
}

#[derive(Default)]
struct Fixture {
    training: Vec<u32>,
    recorded: Vec<(usize, u32)>,
    validation: Vec<u32>,
    replays: Vec<u32>,
    test: Vec<u32>,
    exam: Vec<u32>,
}

impl Fixture {
    // All training fixtures are identical across sessions. Only observation
    // and validation vary, so leakage into selection is detectable.
    fn advance(&mut self, session: &mut Session, count: u32, success: bool) -> Value {
        let json = session.advance_with(count, |network, seed, style, record| {
            assert_eq!(style, "gentle");
            let slot = (self.training.len() / 3) % 16;
            let mut result = match seed >> 28 {
                1 => {
                    if record {
                        assert_eq!(self.training.len() % 3, 0);
                        self.recorded.push((slot, seed));
                    }
                    self.training.push(seed);
                    outcome(slot >= 8)
                }
                2 => {
                    assert!(!record);
                    self.validation.push(seed);
                    outcome(success)
                }
                3 => {
                    assert!(record);
                    self.replays.push(seed);
                    outcome(success)
                }
                4 => {
                    assert!(!record);
                    let index = self.test.len() % 8;
                    self.test.push(seed);
                    let mut trial = outcome(success && index < 2);
                    trial.ms += index as u32;
                    trial
                }
                5 => {
                    assert!(!record);
                    self.exam.push(seed);
                    outcome(success)
                }
                _ => panic!("unexpected local cave range"),
            };
            result.tape = record.then(|| tape(slot));
            // Make both comparison outputs sensitive to the frozen pilot and cave.
            if matches!(seed >> 28, 3 | 4) {
                let mut state = dd_neural::State::default();
                let mut inputs = [0.0; dd_neural::INPUTS];
                inputs[0] = (seed & 0xffff) as f32 / 65536.0;
                let [progress, ..] = network.step(&inputs, &mut state);
                if let Some(tape) = &mut result.tape {
                    tape["frames"][1]["memory"] = json!(state.as_array());
                } else if success && !result.finished {
                    result.progress = progress;
                }
            }
            result
        });
        serde_json::from_str(&json).unwrap()
    }
}

#[test]
fn config_checks_bounds_shapes_and_uses_defaults() {
    let defaults =
        Config::parse(r#"{"generations":1,"style":"chamber","preset":"speed"}"#).unwrap();
    assert_eq!((defaults.population, defaults.visible), (256, 12));
    assert_eq!(defaults.weights.values(), [1.0; 8]);
    for (field, invalid) in [
        ("visible", json!(17)),
        ("visible", json!(-1)),
        ("visible", json!(1.5)),
        ("population", json!(15)),
        ("population", json!(1025)),
        ("generations", json!(0)),
        ("generations", json!(101)),
        ("style", json!("other")),
        ("preset", json!("other")),
        ("weights", json!([1, 1, 1, 1, 1, 1, 1, 1])),
        ("weights", json!({"time":10.00001})),
        ("weights", json!({"time":-3.1})),
        ("weights", json!({"finish":3.00001})),
        ("weights", json!({"health":-3.1})),
        ("weights", json!({"extra":1})),
        ("weights", json!({"finish":"1"})),
        ("extras", json!([1])),
        ("extras", Value::Null),
        ("extras", json!({"near":3.00001})),
        ("extras", json!({"idle":-3.1})),
        ("extras", json!({"near":"1"})),
        ("extras", json!({"cards":1})),
        ("cards", json!(["soft", null, null])),
        ("network", json!([])),
    ] {
        let mut input = config(1, 0);
        input[field] = invalid;
        assert!(Session::new(&input.to_string(), 0).is_err(), "{input}");
    }
    for bad in ["null", "[]", "{}", "{", r#"{"weights":1e999}"#] {
        assert!(Session::new(bad, u32::MAX).is_err());
    }
    let mut fast = config(1, 0);
    fast["weights"]["time"] = json!(10);
    assert!(Session::new(&fast.to_string(), 0).is_ok());
    let mut max = config(100, 1024);
    max["population"] = json!(1024);
    assert!(Session::new(&max.to_string(), u32::MAX).is_ok());
}

#[test]
fn sections_are_ordered_objects_only_for_custom_caves() {
    let mut input = config(1, 0);
    let section = json!({"shape":"straight","difficulty":"easy"});
    for style in ["gentle", "chamber", "random"] {
        input["style"] = json!(style);
        input.as_object_mut().unwrap().remove("sections");
        assert!(Config::parse(&input.to_string()).is_ok());
        input["sections"] = json!([section]);
        assert!(Config::parse(&input.to_string()).is_err());
        input["sections"] = Value::Null;
        assert!(Config::parse(&input.to_string()).is_err());
    }
    input["style"] = json!("custom");
    input.as_object_mut().unwrap().remove("sections");
    assert!(Config::parse(&input.to_string()).is_err());
    input["sections"] = json!([section]);
    assert!(Config::parse(&input.to_string()).is_ok());
    for invalid in [
        json!([]),
        json!([["straight", "easy"]]),
        json!([{"shape":"straight","difficulty":"other"}]),
        json!([{"shape":"other","difficulty":"easy"}]),
        json!([{"shape":"dip","difficulty":"easy","hazard":null}]),
        json!([{"shape":"dip","difficulty":"easy","hazard":"other"}]),
        json!([{"shape":"rise","difficulty":"hard","extra":0}]),
        Value::Array(vec![section; 6]),
    ] {
        input["sections"] = invalid;
        assert!(Config::parse(&input.to_string()).is_err(), "{input}");
    }
}

#[test]
fn scrolling_plans_accept_all_styles_and_keep_the_layout_schedule_separate() {
    let mut input = config(10, 0);
    let legacy = session(10, 0);
    for screens in 2..=6 {
        input["route"] = json!({"version":4,"seed":u32::MAX,"screens":screens});
        for style in ["starter", "breeze", "gentle", "chamber", "random"] {
            input["style"] = json!(style);
            let run = Session::new(&input.to_string(), 0).unwrap();
            assert_eq!(run.caves.training, legacy.caves.training);
            assert_eq!(run.caves.validation, legacy.caves.validation);
            assert_eq!(run.caves.test, legacy.caves.test);
            assert_eq!(run.caves.replay, legacy.caves.replay);
        }
        let mut custom = input.clone();
        custom["style"] = json!("custom");
        custom["sections"] = Value::Array(vec![
            json!({"shape":"straight","difficulty":"medium","hazard":"thorns"});
            screens
        ]);
        custom["route"]["picks"] = json!(&[0, 1, 2, 3, 4, 0][..screens]);
        let run = Session::new(&custom.to_string(), 0).unwrap();
        assert_eq!(
            serde_json::to_value(run.config.route).unwrap(),
            custom["route"]
        );
    }
}

#[test]
fn scrolling_plans_reject_malformed_routes_and_mismatched_choices() {
    let mut input = config(1, 0);
    for route in [
        Value::Null,
        json!([4, 42, 2, null]),
        json!({"version":4,"screens":2}),
        json!({"version":3,"seed":42,"screens":2}),
        json!({"version":5,"seed":42,"screens":2}),
        json!({"version":4,"seed":0,"screens":2}),
        json!({"version":4,"seed":4294967296u64,"screens":2}),
        json!({"version":4,"seed":42,"screens":1}),
        json!({"version":4,"seed":42,"screens":7}),
        json!({"version":4,"seed":42,"screens":2.5}),
        json!({"version":4,"seed":42,"screens":2,"extra":0}),
        json!({"version":4,"seed":42,"screens":2,"picks":null}),
        json!({"version":4,"seed":42,"screens":2,"picks":[]}),
        json!({"version":4,"seed":42,"screens":2,"picks":[0,1]}),
    ] {
        input["route"] = route;
        assert!(Session::new(&input.to_string(), 1).is_err(), "{input}");
    }
    let section = json!({"shape":"rise","difficulty":"easy"});
    input["route"] = json!({"version":4,"seed":42,"screens":2});
    input["sections"] = json!([section, section]);
    assert!(Config::parse(&input.to_string()).is_err());
    input["style"] = json!("custom");
    assert!(Config::parse(&input.to_string()).is_err());
    for picks in [
        json!(null),
        json!([0]),
        json!([0, 1, 2]),
        json!([5, 0]),
        json!([0, -1]),
        json!([1.5, 2]),
    ] {
        input["route"]["picks"] = picks;
        assert!(Config::parse(&input.to_string()).is_err(), "{input}");
    }
    input["route"]["picks"] = json!([0, 4]);
    for sections in [
        Value::Null,
        json!([section]),
        json!([section, section, section]),
        json!([section, ["dip", "easy", "ice"]]),
    ] {
        input["sections"] = sections;
        assert!(Config::parse(&input.to_string()).is_err(), "{input}");
    }
    assert!(Config::parse(
        r#"{"generations":1,"style":"gentle","preset":"speed",
        "route":{"version":4,"seed":1,"seed":2,"screens":2}}"#
    )
    .is_err());
}

#[test]
fn rewards_apply_signed_edits_once_and_pay_no_survival_bonus() {
    let finished = std::array::from_fn(|_| outcome(true));
    let lost = std::array::from_fn(|_| outcome(false));
    assert_eq!(Score::new(&finished, Terms::default(), None).total, 1728.0);
    assert_eq!(Score::new(&lost, Terms::default(), None).total, 13.0);

    let mut edited = config(1, 0);
    edited["preset"] = json!("precision");
    edited["weights"] = json!({"finish":-3, "damage":0, "spin":-1, "loss":3});
    let config = Config::parse(&edited.to_string()).unwrap();
    assert_eq!(Score::new(&finished, config.weights, None).total, -2262.0);
    assert_eq!(Score::new(&lost, config.weights, None).total, -57.0);
    // Pip no longer turns, so the rotation multiplier never moves a score.
    for spin in [-3.0, 0.0, 3.0] {
        let weights = [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, spin, 1.0];
        let score = json!(Score::new(&finished, Terms::from_values(weights), None));
        assert_eq!(
            (&score["total"], &score["terms"]["spin"]),
            (&json!(1728.0), &json!(0.0))
        );
    }

    let mut hover = std::array::from_fn(|_| Trial {
        hp: 100,
        progress: 0.0,
        ..outcome(false)
    });
    let before = Score::new(&hover, Terms::default(), None).total;
    assert_eq!(before, -2.0);
    hover[0].ms += 1000;
    assert!(Score::new(&hover, Terms::default(), None).total < before);
}

#[test]
fn scrolling_credit_averages_each_caves_share_and_changes_no_other_term() {
    let caves = |passed: [usize; 3]| {
        passed.map(|passed| Trial {
            checkpoint: passed == 5,
            gates: Some(Gates { passed, total: 5 }),
            ..outcome(false)
        })
    };
    let none = json!(Score::new(&caves([0; 3]), Terms::default(), None));
    for (passed, credit) in [
        ([0, 0, 1], 40.0 / 3.0),
        ([1, 2, 5], 320.0 / 3.0),
        ([5; 3], 200.0),
    ] {
        for multiplier in [-3.0, -0.5, 0.0, 1.0, 2.5] {
            let mut weights = [1.0; 8];
            weights[2] = multiplier;
            let score = json!(Score::new(
                &caves(passed),
                Terms::from_values(weights),
                None
            ));
            let earned = score["terms"]["checkpoint"].as_f64().unwrap();
            assert!((earned - multiplier * credit).abs() < 1e-9);
            let change = score["total"].as_f64().unwrap() - none["total"].as_f64().unwrap();
            assert!((change - earned).abs() < 1e-9);
            let mut others = score["terms"].clone();
            others["checkpoint"] = none["terms"]["checkpoint"].clone();
            assert_eq!(others, none["terms"]);
        }
    }
    // A single room still pays all or nothing for its one checkpoint.
    let room = [false, true, true].map(|checkpoint| Trial {
        checkpoint,
        ..outcome(false)
    });
    let room = json!(Score::new(&room, Terms::default(), None));
    assert_eq!(room["terms"]["checkpoint"], 200.0 * (2.0 / 3.0));
}

// Only the checkpoint multiplier is on, so the total is its contribution.
fn checkpoint_total(trials: [Trial; 3], multiplier: f64) -> f64 {
    let mut weights = [0.0; 8];
    weights[2] = multiplier;
    Score::new(&trials, Terms::from_values(weights), None).total
}

fn gated(passed: [usize; 3], total: usize) -> [Trial; 3] {
    passed.map(|passed| Trial {
        checkpoint: passed == total,
        gates: Some(Gates { passed, total }),
        ..outcome(false)
    })
}

#[test]
fn equal_gate_counts_tie_exactly_in_any_cave_order() {
    assert_eq!(checkpoint_total(gated([4, 1, 1], 5), 1.0), 80.0);
    assert_eq!(checkpoint_total(gated([1, 1, 4], 5), 1.0), 80.0);
    for multiplier in [-3.0, -0.5, 0.1, 1.0, 2.5, 3.0] {
        for total in 1..=5_usize {
            // One exact value per number of gates passed over the three caves.
            let mut values = vec![None; 3 * total + 1];
            for i in 0..(total + 1).pow(3) {
                let passed = [1, total + 1, (total + 1).pow(2)].map(|step| i / step % (total + 1));
                let value = checkpoint_total(gated(passed, total), multiplier);
                let first: &mut f64 = values[passed.iter().sum::<usize>()].get_or_insert(value);
                assert_eq!(value.to_bits(), first.to_bits(), "{passed:?} of {total}");
            }
            let values: Vec<_> = values.into_iter().flatten().collect();
            assert_eq!(values.len(), 3 * total + 1);
            assert!(values
                .windows(2)
                .all(|pair| (pair[1] - pair[0]) * multiplier > 0.0));
        }
        // Rooms keep the original mean of their one-bit checkpoints. A route
        // with one gate has always scored the same.
        for i in 0..8 {
            let passed = [1, 2, 4].map(|step| i / step % 2);
            let room = passed.map(|passed| Trial {
                checkpoint: passed == 1,
                ..outcome(false)
            });
            let mean = passed.iter().map(|&n| n as f64).sum::<f64>() / 3.0;
            let room = checkpoint_total(room, multiplier);
            assert_eq!(room, multiplier * 200.0 * mean);
            let route = checkpoint_total(gated(passed, 1), multiplier);
            assert_eq!(route.to_bits(), room.to_bits());
        }
    }
}

#[test]
fn tied_checkpoint_scores_keep_the_earlier_slot() {
    // Slots 1 to 16 pass six gates each, in every order of four splits. The
    // first slot passes one fewer and the last slot one more.
    const PASSED: [[usize; 3]; 18] = [
        [1, 1, 3],
        [4, 1, 1],
        [1, 1, 4],
        [1, 4, 1],
        [3, 2, 1],
        [1, 2, 3],
        [0, 1, 5],
        [5, 1, 0],
        [2, 2, 2],
        [2, 3, 1],
        [1, 3, 2],
        [5, 0, 1],
        [1, 0, 5],
        [3, 1, 2],
        [2, 1, 3],
        [0, 5, 1],
        [1, 5, 0],
        [1, 1, 5],
    ];
    let mut random = Random::new(0);
    let born: Vec<_> = (0..PASSED.len())
        .map(|_| Pilot::fresh(&mut random))
        .collect();
    for multiplier in [-3.0, -0.5, 0.1, 1.0, 2.5] {
        let mut plan = config(1, 0);
        plan["population"] = json!(PASSED.len());
        plan["route"] = json!({"version":4,"seed":42,"screens":6});
        plan["weights"] = json!({
            "finish":0, "progress":0, "checkpoint":multiplier, "health":0,
            "time":0, "damage":0, "spin":0, "loss":0
        });
        let mut run = Session::new(&plan.to_string(), 0).unwrap();
        let mut flown = 0;
        run.advance_with(PASSED.len() as u32, |_, seed, _, record| {
            let mut trial = outcome(false);
            if seed >> 28 == 1 {
                let passed = PASSED[flown / 3][flown % 3];
                trial.checkpoint = passed == 5;
                trial.gates = Some(Gates { passed, total: 5 });
                flown += 1;
            }
            trial.tape = record.then(|| tape(0));
            trial
        });
        assert_eq!((run.generation, flown), (1, 3 * PASSED.len()));
        let mut ranks: Vec<_> = (0..PASSED.len()).collect();
        if multiplier > 0.0 {
            ranks.swap(0, PASSED.len() - 1);
        }
        for (rank, (parent, slot)) in run.parents.iter().zip(ranks).enumerate() {
            assert!(parent == &born[slot], "rank {rank} at {multiplier}");
        }
    }
}

#[test]
fn only_scrolling_runs_report_how_many_checkpoints_they_passed() {
    fn play(gates: Option<Gates>) -> impl FnMut(&Network, u32, &str, bool) -> Trial {
        move |_, _, _, record| Trial {
            gates,
            tape: record.then(|| tape(0)),
            ..outcome(false)
        }
    }
    let mut plan = config(2, 1);
    let room = Session::new(&plan.to_string(), 0)
        .unwrap()
        .advance_with(16, play(None));
    plan["route"] = json!({"version":4,"seed":42,"screens":6});
    let partial = play(Some(Gates {
        passed: 2,
        total: 5,
    }));
    let route = Session::new(&plan.to_string(), 0)
        .unwrap()
        .advance_with(16, partial);
    // Match the reply's text, so rooms keep their exact bytes.
    for run in ["early", "latest"] {
        for (reply, count) in [
            (&room, ""),
            (&route, r#""passedCheckpoints":2,"checkpointCount":5,"#),
        ] {
            let expected = format!(
                r#""{run}":{{"finished":false,"checkpoint":false,{count}"progress":0.25,"hp":0,"ms":4000,"tape":{{"#
            );
            assert!(reply.contains(&expected), "{expected} in {reply}");
        }
    }
    assert!(!room.contains("passedCheckpoints") && !room.contains("checkpointCount"));
    let update: Value = serde_json::from_str(&route).unwrap();
    let credit = update["summary"]["terms"]["checkpoint"].as_f64().unwrap();
    assert!((credit - 80.0).abs() < 1e-9);
}

#[test]
fn one_boundary_per_call_and_a_worse_latest_result_stays_visible() {
    let mut run = session(2, 1);
    let mut fixture = Fixture::default();
    let idle: Value = serde_json::from_str(&run.advance(0)).unwrap();
    assert_eq!(
        idle,
        json!({"generation":0,"evaluated":0,"population":16,"done":false})
    );
    let partial = fixture.advance(&mut run, 15, true);
    assert_eq!(partial["evaluated"], 15);
    assert!(partial.get("summary").is_none());
    assert!(run.parents.is_empty());
    assert_eq!(fixture.training, run.caves.training[0].repeat(15));

    let first = fixture.advance(&mut run, u32::MAX, true);
    assert_eq!(first["generation"], 1);
    assert_eq!(first["evaluated"], 0);
    assert_eq!(first["done"], false);
    assert_eq!(
        first["summary"],
        json!({
            "best":1728.0, "median":870.5, "completion":0.5, "progress":0.625, "meanHp":40.0,
            "simulatedMs":192000,
            "terms":{"finish":1000.0,"progress":500.0,"checkpoint":200.0,"health":40.0,
                     "time":-2.0,"damage":-10.0,"spin":0.0,"loss":0.0}
        })
    );
    let early = &first["comparison"];
    assert_eq!(early["early"], early["latest"]);
    assert_eq!(early["earlyStats"], early["latestStats"]);
    assert_eq!(early["earlyStats"]["medianMs"], 4000.5);
    assert_eq!(early["earlyStats"]["completion"], 0.25);
    assert_eq!(fixture.recorded, [(0, run.caves.training[0][0])]);
    fixture.recorded.clear();
    run.set_visible(0);

    let elite = run.parents[0].clone();
    fixture.advance(&mut run, 15, false);
    assert!(run.current[0].pilot == elite);
    assert!(run.current[1..]
        .iter()
        .all(|c| !run.parents.contains(&c.pilot)));
    let last = fixture.advance(&mut run, 1, false);
    assert_eq!(last["done"], true);
    let comparison = &last["comparison"];
    assert_eq!(comparison["early"], early["early"]);
    assert_eq!(comparison["earlyStats"], early["earlyStats"]);
    assert_eq!(comparison["latest"]["finished"], false);
    assert_eq!(
        comparison["latestStats"],
        json!({
            "trials":8, "completion":0.0, "progress":0.25, "meanHp":0.0, "medianMs":null
        })
    );
    assert_eq!(fixture.replays, [run.caves.replay; 2]);
    assert_eq!(fixture.test, run.caves.test.repeat(2));
    assert!(fixture.recorded.is_empty());
    // The final exam: one pilot per call. Here all do equally well, so the champion stays.
    assert_eq!(last["exam"], json!({"pilots":16, "caves":16, "flown":0}));
    let ranked = run.parents.clone();
    for flown in 1..=16 {
        let reply = fixture.advance(&mut run, u32::MAX, true);
        assert_eq!(reply["exam"]["flown"], flown);
        assert!(reply.get("comparison").is_none());
    }
    assert_eq!(fixture.exam, run.caves.exam.repeat(16));
    assert_eq!(fixture.test.len(), 16);
    assert!(run.parents == ranked);
    let spent = json!({"generation":2,"evaluated":0,"population":16,"done":true});
    for count in [u32::MAX, 0] {
        let reply: Value = serde_json::from_str(&run.advance(count)).unwrap();
        assert_eq!(reply, spent);
    }
}

#[test]
fn simulated_ms_counts_only_current_training_trials_even_with_zero_rewards() {
    let mut run = session(2, 0);
    run.config.weights = Terms::from_values([0.0; 8]);
    for generation in 1..=2 {
        let mut training = 0;
        let reply = run.advance_with(16, |_, seed, _, record| {
            let mut trial = outcome(false);
            if seed >> 28 == 1 {
                training += 1;
                trial.ms = generation * 1000 + training;
            }
            trial.tape = record.then(|| tape(0));
            trial
        });
        let update: Value = serde_json::from_str(&reply).unwrap();
        let expected: u32 = (1..=48).map(|i| generation * 1000 + i).sum();
        assert_eq!(training, 48);
        assert_eq!(update["summary"]["simulatedMs"], expected);
    }
}

#[test]
fn same_initial_pilots_but_inverted_rewards_select_different_elites() {
    let mut baseline = session(2, 0);
    let mut input = config(2, 0);
    input["weights"] = json!({"finish": -3});
    let mut inverted = Session::new(&input.to_string(), 0).unwrap();
    let mut left = Fixture::default();
    let mut right = Fixture::default();
    left.advance(&mut baseline, 15, true);
    right.advance(&mut inverted, 15, true);
    assert!(baseline
        .current
        .iter()
        .zip(&inverted.current)
        .all(|(a, b)| a.pilot == b.pilot));
    left.advance(&mut baseline, 1, true);
    right.advance(&mut inverted, 1, true);
    assert!(baseline.parents[0] == inverted.parents[8]);
    assert!(inverted.parents[0] == baseline.parents[8]);
    left.advance(&mut baseline, 1, true);
    right.advance(&mut inverted, 1, true);
    assert!(baseline.current[0].pilot != inverted.current[0].pilot);
}

#[test]
fn validation_and_chunking_do_not_influence_selection() {
    let mut a = session(21, 0);
    let mut b = session(21, 0);
    let mut left = Fixture::default();
    let mut right = Fixture::default();
    for generation in 1..=21 {
        let all = left.advance(&mut a, 16, true);
        right.advance(&mut b, 7, false);
        let chunked = right.advance(&mut b, 9, false);
        assert_eq!(all["summary"], chunked["summary"]);
        assert_eq!(all["summary"]["simulatedMs"], 16 * 3 * 4000);
        assert!(a.parents == b.parents);
        for (run, fixture, update) in [(&a, &left, &all), (&b, &right, &chunked)] {
            assert!(fixture.recorded.is_empty());
            assert!(update.get("sample").is_none());
            if generation < 21 {
                assert!(update.get("comparison").is_none());
                assert!(fixture.replays.is_empty());
                assert!(fixture.test.is_empty());
                assert!(run.early.is_none());
            } else {
                assert_eq!(fixture.replays, [run.caves.replay; 2]);
                assert_eq!(fixture.test, run.caves.test.repeat(2));
                assert_eq!(update["comparison"]["seed"], run.caves.replay);
            }
        }
        assert_eq!(left.training, a.caves.training[generation - 1].repeat(16));
        assert_eq!(left.training, right.training);
        if generation % 10 == 0 {
            let checkpoints = generation / 10 + 1;
            let seeds = a.caves.validation[generation / 10 - 1];
            assert_eq!(left.validation, seeds.repeat(16 + checkpoints));
            assert_eq!(all["validation"]["initial"]["trials"], 48);
            assert_eq!(all["validation"]["initial"]["completion"], 1.0);
            assert_eq!(chunked["validation"]["initial"]["completion"], 0.0);
            let saved = all["validation"]["champions"].as_array().unwrap();
            assert_eq!(saved.len(), checkpoints);
            assert_eq!(saved[0]["generation"], 1);
            assert_eq!(saved.last().unwrap()["generation"], generation);
        } else {
            assert!(left.validation.is_empty());
            assert!(all.get("validation").is_none());
        }
        left.training.clear();
        right.training.clear();
        left.validation.clear();
        right.validation.clear();
    }
}

#[test]
fn visibility_only_changes_observation_and_records_each_requested_slot_once() {
    let mut hidden = session(2, 0);
    let mut single = session(2, 1);
    let mut dozen = session(2, 12);
    let mut fixtures = [Fixture::default(), Fixture::default(), Fixture::default()];
    for round in 1..=2 {
        let expected = fixtures[0].advance(&mut hidden, 16, true);
        assert!(expected.get("sample").is_none());
        assert_eq!(expected.get("comparison").is_some(), round == 2);
        let mut first_comparisons = Vec::new();
        for (i, run, n) in [(1, &mut single, 1), (2, &mut dozen, 12)] {
            let fixture = &mut fixtures[i];
            let mut boundary = fixture.advance(run, 16, true);
            let sample = take_field(&mut boundary, "sample");
            if round == 1 {
                first_comparisons.push(take_field(&mut boundary, "comparison"));
            }
            assert_eq!(boundary, expected);
            assert_eq!(sample["generation"], round);
            assert_eq!(sample["tracks"].as_array().unwrap().len(), n);
            assert_eq!(sample["gate"], 11.0);
            for slot in 0..n {
                assert_eq!(
                    fixture.recorded[slot],
                    (slot, run.caves.training[round - 1][0])
                );
                assert_eq!(sample["tracks"][slot][1][1], slot as f64);
            }
            assert!(hidden.parents == run.parents);
            fixture.recorded.clear();
        }
        if round == 1 {
            assert_eq!(first_comparisons[0], first_comparisons[1]);
        }
        assert!(fixtures[0].recorded.is_empty());
    }
}

#[test]
fn lead_events_are_optional_and_leave_replies_and_saves_intact() {
    let mut plan = config(2, 5);
    plan["route"] = json!({"version":4,"seed":4729,"screens":2});
    plan["style"] = json!("starter");
    let start = || Session::new(&plan.to_string(), 731).unwrap();
    let (mut original, mut display) = (start(), start());
    display.enable_lead_events();
    for generation in 1..=2 {
        // The group spans batches, while a hidden final generation still
        // records a comparison. The first pair shares one actual flight.
        assert_eq!(original.advance(8), display.advance(8));
        let expected = original.advance(8);
        assert!(!expected.contains("leadEvents"));
        let mut expected: Value = serde_json::from_str(&expected).unwrap();
        let mut actual: Value = serde_json::from_str(&display.advance(8)).unwrap();
        if generation == 1 {
            let sample = &mut actual["sample"];
            let others = take_field(sample, "otherEvents");
            let progress = take_field(sample, "trackProgress");
            let headings = take_field(sample, "trackHeadings");
            assert_eq!(headings.as_array().unwrap().len(), 5);
            assert_eq!(others.as_array().unwrap().len(), 4);
            for (i, track) in sample["tracks"].as_array().unwrap().iter().enumerate() {
                let track = track.as_array().unwrap();
                let distances = progress[i].as_array().unwrap();
                assert_eq!(headings[i].as_array().unwrap().len(), track.len());
                assert_eq!(headings[i][0], json!([32767, 0]));
                assert_eq!(distances.len(), track.len());
                assert_eq!(distances[0], 0);
                assert!(distances.windows(2).all(|p| p[0].as_u64() <= p[1].as_u64()));
                if i > 0 {
                    let end = others[i - 1].as_array().unwrap().last().unwrap();
                    assert_eq!(end["t"].as_f64(), track.last().unwrap()[0].as_f64());
                }
            }
            let events = take_field(sample, "leadEvents");
            let terminal = events.as_array().unwrap().last().unwrap();
            let last = sample["tracks"][0].as_array().unwrap().last().unwrap();
            assert_eq!(terminal["t"].as_f64(), last[0].as_f64());
        } else {
            assert!(actual.get("sample").is_none());
            take_field(&mut expected, "sample");
            // Match the visible count stored in the save header.
            display.set_visible(5);
        }
        let latest = &mut actual["comparison"]["latest"];
        let events = take_field(&mut latest["tape"], "leadEvents");
        let events = events.as_array().unwrap();
        assert!(events.len() <= 116);
        assert_eq!(events.last().unwrap()["t"], latest["ms"]);
        assert_eq!(
            events.iter().filter(|e| e["kind"] == "checkpoint").count(),
            latest["passedCheckpoints"]
        );
        assert!(actual == expected);
        let bytes = display.checkpoint().unwrap();
        assert!(original.checkpoint().unwrap() == bytes);
        if generation == 1 {
            display = Session::resume(&bytes).unwrap();
            assert!(!display.sampling.record_lead);
            display.enable_lead_events();
            display.set_visible(0);
        }
    }
    let mut legacy = session(1, 1);
    legacy.enable_lead_events();
    let shown: Value = serde_json::from_str(&legacy.advance(16)).unwrap();
    assert!(shown["sample"]["leadEvents"].is_array());
    assert!(shown["comparison"]["latest"]["tape"]
        .get("leadEvents")
        .is_none());
}

#[test]
fn a_single_hidden_generation_returns_the_full_comparison() {
    let mut run = session(1, 0);
    let mut fixture = Fixture::default();
    let update = fixture.advance(&mut run, 16, true);
    assert_eq!(update["done"], true);
    assert!(update.get("sample").is_none());
    assert!(fixture.recorded.is_empty());
    assert_eq!(fixture.replays, [run.caves.replay]);
    assert_eq!(fixture.test, run.caves.test);
    let comparison = &update["comparison"];
    assert_eq!(comparison["early"], comparison["latest"]);
    assert_eq!(comparison["earlyStats"], comparison["latestStats"]);
    assert_eq!(comparison["earlyStats"]["trials"], 8);
    let frames = comparison["early"]["tape"]["frames"].as_array().unwrap();
    assert_eq!(frames.len(), 2);

    // On the same seed, the previous winner must reproduce both measurements.
    let save = run.checkpoint().unwrap();
    let mut next = Session::continue_on(&save, &config(1, 0).to_string(), 0).unwrap();
    let mut fixture = Fixture::default();
    let update = fixture.advance(&mut next, 16, true);
    assert_eq!(fixture.replays, [next.caves.replay; 2]);
    assert_eq!(fixture.test, next.caves.test.repeat(2));
    assert_eq!(next.caves.replay, run.caves.replay);
    assert_eq!(update["comparison"]["early"], comparison["latest"]);
    assert_eq!(
        update["comparison"]["earlyStats"],
        comparison["latestStats"]
    );
    assert_ne!(update["comparison"]["latest"], comparison["latest"]);
    assert_ne!(
        update["comparison"]["latestStats"],
        comparison["latestStats"]
    );
}

#[test]
fn deferred_comparisons_match_visible_runs_across_resume_and_continuation() {
    let mut old = session(1, 0);
    Fixture::default().advance(&mut old, 16, true);
    let save = old.checkpoint().unwrap();
    for continued in [false, true] {
        let start = |visible| {
            let plan = config(13, visible).to_string();
            if continued {
                Session::continue_on(&save, &plan, 42).unwrap()
            } else {
                Session::new(&plan, 42).unwrap()
            }
        };
        let mut reference = start(1);
        let mut run = start(0);
        let mut left = Fixture::default();
        let mut right = Fixture::default();
        for round in 1..=13 {
            let visible = matches!(round, 3 | 11);
            run.set_visible(u32::from(visible));
            let mut expected = left.advance(&mut reference, 16, true);
            let actual = right.advance(&mut run, 16, true);
            if !visible {
                take_field(&mut expected, "sample");
                if round < 13 {
                    take_field(&mut expected, "comparison");
                    assert!(run.early.is_none());
                }
            }
            assert_eq!(actual, expected, "round {round}, continued {continued}");
            assert_eq!(left.training, right.training);
            assert_eq!(left.validation, right.validation);
            // The requested visibility is stored in the save header.
            reference.set_visible(u32::from(visible));
            let bytes = run.checkpoint().unwrap();
            assert!(reference.checkpoint().unwrap() == bytes);
            reference.set_visible(1);
            if matches!(round, 1 | 9 | 10 | 12) {
                run = Session::resume(&bytes).unwrap();
            }
        }
    }
}

#[test]
fn sample_is_immediate_once_and_runtime_edits_latch_at_the_next_start() {
    let mut run = session(3, 12);
    let mut fixture = Fixture::default();
    let partial = fixture.advance(&mut run, 11, true);
    assert!(partial.get("sample").is_none());
    run.set_visible(0);
    let ready = fixture.advance(&mut run, 1, true);
    assert_eq!(ready["generation"], 0);
    assert_eq!(ready["sample"]["generation"], 1);
    assert_eq!(ready["sample"]["tracks"].as_array().unwrap().len(), 12);
    let first = fixture.advance(&mut run, 4, true);
    assert!(first.get("sample").is_none());
    assert!(first.get("comparison").is_some());
    assert!(fixture.advance(&mut run, 5, true).get("sample").is_none());
    run.set_visible(u32::MAX);
    let hidden = fixture.advance(&mut run, 11, true);
    assert!(hidden.get("sample").is_none());
    assert!(hidden.get("comparison").is_none());
    assert!(run.early.is_none());
    assert_eq!(fixture.replays, [run.caves.replay]);
    assert_eq!(fixture.recorded.len(), 12);
    let final_update = fixture.advance(&mut run, 16, true);
    assert_eq!(
        final_update["sample"]["tracks"].as_array().unwrap().len(),
        16
    );
    assert_eq!(
        final_update["comparison"]["early"],
        first["comparison"]["early"]
    );
    assert_eq!(
        final_update["comparison"]["earlyStats"],
        first["comparison"]["earlyStats"]
    );
    assert!(final_update["done"].as_bool().unwrap());
}

#[test]
fn tracks_are_bounded_measured_poses_including_the_final_frame() {
    let mut sampling = Sampling::default();
    sampling.visible = 1;
    let mut recording = tape(0);
    recording["frames"] = Value::Array(
        (0..=301)
            .map(
                |t| json!({"t":t*10,"x":t,"y":2.5,"a":-0.25,"hp":51,"jets":[0,100,7,50],"memory":[0.5],"rays":[[1,2]]}),
            )
            .collect(),
    );
    sampling.record_fixture(&recording);
    let sample = serde_json::to_value(sampling.finish(1).unwrap()).unwrap();
    let track = sample["tracks"][0].as_array().unwrap();
    assert!(track.len() <= 100);
    assert_eq!(
        track[0],
        json!([0.0, 0.0, 2.5, -0.25, 51.0, 0.0, 100.0, 7.0, 50.0])
    );
    assert_eq!(
        track[1],
        json!([40.0, 4.0, 2.5, -0.25, 51.0, 0.0, 100.0, 7.0, 50.0])
    );
    assert_eq!(
        track.last().unwrap(),
        &json!([3010.0, 301.0, 2.5, -0.25, 51.0, 0.0, 100.0, 7.0, 50.0])
    );
    assert!(sample.get("frames").is_none());
    assert!(sample.get("hazards").is_none());
}

#[test]
fn live_sample_preserves_the_tapes_obstacle_markers_once() {
    let mut sampling = Sampling::default();
    sampling.visible = 2;
    let mut recording = tape(0);
    recording["roof"] = json!([[0, 8], [4, 8], [7, 6], [9, 8], [22, 7]]);
    recording["floor"] = json!([[0, 0], [12, 0], [15, 2], [18, 1], [22, 1]]);
    recording["hazards"] = json!([
        {"kind":"ice","side":"roof","start":4.0,"tip":7.0,"end":9.0},
        {"kind":"thorns","side":"floor","start":12.0,"tip":15.0,"end":18.0}
    ]);
    sampling.record_fixture(&recording);
    assert!(sampling.finish(1).is_none());
    sampling.record_fixture(&recording);
    let sample = serde_json::to_value(sampling.finish(1).unwrap()).unwrap();
    assert_eq!(sample["hazards"], recording["hazards"]);
    assert_eq!(sample["tracks"].as_array().unwrap().len(), 2);
}

// Use the full comparison as an independent reference for every public
// number, including the widened f32s and the ordering of each pose.
fn check_recordings(weights: &[f32], seed: [u8; 4], style: &str) -> Trial {
    let net = Network::from_slice(weights).unwrap();
    let play = |record| game::trial_planned(&net, u32::from_be_bytes(seed), style, record, None);
    let mut sampling = Sampling::default();
    sampling.visible = 1;
    let plain = play(Recording::None);
    let mut comparison = play(Recording::Comparison);
    let mut tape = comparison.tape.take().unwrap();
    let live = play(Recording::Live(&mut sampling));
    assert_eq!(live, plain);
    assert_eq!(comparison, plain);

    let frames = take_field(&mut tape, "frames");
    let (last, earlier) = frames.as_array().unwrap().split_last().unwrap();
    assert_eq!(last["t"], plain.ms);
    assert_eq!(last["hp"], plain.hp);
    assert_eq!(last["rays"].as_array().unwrap().len(), 22);
    assert_eq!(last["memory"].as_array().unwrap().len(), dd_neural::HIDDEN);
    assert_eq!(tape.get("hazards").is_some(), style == "random");
    for key in ["gateWindow", "finishWindow"] {
        assert_eq!(tape.get(key).is_some(), style != "starter");
    }
    // At 15 Hz for up to ten seconds the only possible strides are 1 and 2.
    let stride = if earlier.len() < 100 { 1 } else { 2 };
    let track: Vec<_> = earlier
        .iter()
        .step_by(stride)
        .chain([last])
        .map(|frame| {
            let pose = ["t", "x", "y", "a", "hp"].map(|key| frame[key].as_f64().unwrap());
            let jets = frame["jets"].as_array().unwrap().iter();
            let percent = jets.map(|power| (power.as_f64().unwrap() * 100.0).round());
            pose.into_iter().chain(percent).collect::<Vec<_>>()
        })
        .collect();
    tape["generation"] = json!(1);
    tape["tracks"] = json!([track]);
    // Serialize as the worker does. Direct conversion to Value would hide
    // a switch from f64 to rounded f32 text in the live payload.
    let sample = serde_json::to_string(&sampling.finish(1).unwrap()).unwrap();
    assert_eq!(
        serde_json::from_str::<Value>(&sample).unwrap(),
        serde_json::from_str::<Value>(&tape.to_string()).unwrap()
    );
    plain
}

#[test]
fn live_tracks_match_comparison_through_timeout_and_lethal_impact() {
    let weights = [0.0; dd_neural::PARAM_COUNT];
    for style in ["starter", "breeze", "random"] {
        let timeout = check_recordings(&weights, *b"BELL", style);
        assert_eq!(timeout.ms, 10_000);
    }
    let crash = check_recordings(&impact_weights(), *b"BOOM", "chamber");
    assert_eq!(crash.hp, 0);
    assert!(crash.ms < 10_000);
}

#[test]
fn live_tracks_match_comparison_through_the_finish() {
    let winner = check_recordings(&finish_weights(), *b"Pip!", "gentle");
    assert!(winner.finished && winner.checkpoint);
    assert_eq!(winner.ms, 3458); // Between the regular 3400 and 3467 ms frames.
}
