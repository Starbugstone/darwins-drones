use super::*;
use crate::{game, Comparison, Games};
use dd_neural::{Network, State, INPUTS};
use serde_json::{json, Value};

mod rooms;

fn plan(style: &str, generations: usize) -> Value {
    json!({
        "population":16, "generations":generations, "visible":0,
        "style":style, "preset":"precision", "weights":{"progress":0.12345678901234567,"spin":-0.0}
    })
}

// A short deterministic fixture for many generations. Each outcome depends on
// the actual pilot and course so restoring the wrong frozen pilot is observable.
fn play(network: &Network, seed: u32, style: &str, record: bool) -> game::Trial {
    let mut inputs = [0.0; INPUTS];
    inputs[0] = (seed & 0xffff) as f32 / 65536.0;
    inputs[1] = style.len() as f32 / 10.0;
    let [progress, y] = network
        .step(&inputs, &mut State::default())
        .map(|v| (v + 1.0) * 0.5);
    game::Trial {
        progress,
        hp: 100,
        tape: record.then(|| {
            json!({
                "length":22, "height":8, "gate":11, "finish":20, "roof":[], "floor":[],
                "frames":[{"t":5,"x":progress,"y":y,"a":0,"hp":100}]
            })
        }),
        ..Default::default()
    }
}

fn reload(run: &Session) -> Session {
    let saved = run.checkpoint().unwrap();
    let mut restored = Session::resume(&saved).unwrap();
    assert!(restored.parents == run.parents);
    assert!(restored.prior == run.prior);
    assert!(restored.first == run.first);
    assert!(restored.archive.champions == run.archive.champions);
    assert!(restored.archive.initial == run.archive.initial);
    assert_eq!(restored.caves.training, run.caves.training);
    assert_eq!(restored.caves.validation, run.caves.validation);
    assert_eq!(restored.caves.test, run.caves.test);
    assert_eq!(restored.caves.replay, run.caves.replay);
    assert_eq!(restored.random.0, run.random.0);
    assert_eq!(restored.config.route, run.config.route);
    assert_eq!(
        restored.config.weights.values().map(f64::to_bits),
        run.config.weights.values().map(f64::to_bits)
    );
    assert_eq!(restored.generation, run.generation);
    assert!(restored.checkpoint().unwrap() == saved);
    assert_eq!(
        serde_json::from_str::<Value>(&restored.advance(0)).unwrap()["evaluated"],
        0
    );
    restored
}

// Compare the JSON numbers as Float32 bits, including the sign of zero.
fn check_parameters(report: &Value, pilot: &Pilot) {
    let bits = |v: &Value| (v.as_f64().unwrap() as f32).to_bits();
    assert_eq!(bits(&report["sigma"]), pilot.sigma.to_bits());
    let weights = report["weights"].as_array().unwrap();
    assert_eq!(weights.len(), Network::PARAM_COUNT);
    for (i, &weight) in pilot.weights.iter().enumerate() {
        assert_eq!(bits(&weights[i]), weight.to_bits(), "parameter {i}");
    }
}

fn check_inspection(run: &Session) -> Value {
    let saved = run.checkpoint().unwrap();
    let inspected = Session::inspect_champion(&saved).unwrap();
    assert!(Session::inspect_champion(&saved).unwrap() == inspected);
    assert!(run.checkpoint().unwrap() == saved);
    let report: Value = serde_json::from_str(&inspected).unwrap();
    assert_eq!(report["seed"], run.caves.seed);
    assert_eq!(report["generation"], run.generation);
    assert_eq!(report["generations"], run.config.generations);
    assert_eq!(report["continued"], run.prior.is_some());
    assert_eq!(report["population"], run.parents.len());
    assert_eq!(report["rank"], 1);
    check_parameters(&report, &run.parents[0]);
    let restored = Session::resume(&saved).unwrap();
    if let Some(prior) = &restored.prior {
        assert_eq!(report["reference"]["kind"], "previous");
        check_parameters(&report["reference"], prior);
    } else if restored.generation > 1 {
        let (round, first) = &restored.archive.champions[0];
        assert_eq!(*round, 1);
        assert_eq!(report["reference"]["kind"], "first");
        check_parameters(&report["reference"], first);
    } else {
        assert!(report.get("reference").is_none());
    }
    report
}

#[test]
fn inspection_keeps_the_same_reference_across_milestones_and_archive_compaction() {
    let mut room = Session::new(&plan("gentle", 21).to_string(), 78).unwrap();
    room.advance_with(16, play);
    let first = room.parents[0].clone();
    for round in 2..=21 {
        room.advance_with(16, play);
        if matches!(round, 2 | 10 | 11 | 20 | 21) {
            check_parameters(&check_inspection(&room)["reference"], &first);
        }
    }

    // At generation one a short plan stores the prior alone. The longer
    // plan keeps the initial population until its final validation at 20.
    let saved = room.checkpoint().unwrap();
    for generations in [1, 21] {
        let mut next = plan("starter", generations);
        next["route"] = json!({"version":4,"seed":4729,"screens":2});
        let mut run = Session::continue_on(&saved, &next.to_string(), 79).unwrap();
        for round in 1..=generations {
            run.advance_with(16, play);
            if matches!(round, 1 | 2 | 10 | 11 | 19 | 20 | 21) {
                let report = check_inspection(&run);
                check_parameters(&report["reference"], &room.parents[0]);
            }
        }
    }
}

#[test]
fn inspection_matches_live_winners_without_changing_training_or_saves() {
    for scrolling in [false, true] {
        let mut config = plan("gentle", 2);
        if scrolling {
            config["route"] = json!({"version":4,"seed":4729,"screens":2});
        }
        let mut run = Session::new(&config.to_string(), u32::MAX).unwrap();
        let hidden: Value = serde_json::from_str(&run.advance(16)).unwrap();
        assert!(hidden.get("comparison").is_none());
        let saved = run.checkpoint().unwrap();
        let mut control = Session::resume(&saved).unwrap();
        let report = check_inspection(&run);
        assert_eq!(report["generator"], if scrolling { 4 } else { 3 });
        assert_eq!(report.get("routeSeed"), Some(&config["route"]["seed"]));
        assert_eq!(report["screens"], if scrolling { 2 } else { 1 });
        run.enable_lead_events();
        control.enable_lead_events();
        let actual = run.advance(16);
        assert!(actual == control.advance(16));
        let update: Value = serde_json::from_str(&actual).unwrap();
        assert!(update["comparison"]["latest"]["tape"]["frames"].is_array());
        assert_eq!(check_inspection(&run)["generation"], update["generation"]);
        assert!(run.checkpoint().unwrap() == control.checkpoint().unwrap());
    }
}

#[test]
fn inspection_uses_the_first_tied_winner_even_after_a_level_change() {
    let mut room = Session::new(&plan("gentle", 2).to_string(), 31).unwrap();
    room.advance_with(16, play);
    let mut config = plan("starter", 10);
    config["route"] = json!({"version":4,"seed":73,"screens":6});
    let mut run =
        Session::continue_on(&room.checkpoint().unwrap(), &config.to_string(), 32).unwrap();
    run.advance_with(16, play);
    // Slots 4 and 5 tie above every other slot in round two.
    let trial = |progress| {
        move |_: &Network, _, _: &str, _| game::Trial {
            progress,
            hp: 100,
            ..Default::default()
        }
    };
    run.advance_with(4, trial(0.0));
    run.advance_with(2, trial(1.0));
    let winner = run.current[4].pilot.clone();
    assert!(run.checkpoint().is_err());
    run.advance_with(10, trial(0.0));
    assert!(run.parents[0] == winner);
    assert!(run.prior.as_ref() != Some(&winner));
    assert!(run.archive.champions[0].1 != winner);
    let report = check_inspection(&run);
    assert_eq!(report["generation"], 2);
    assert_eq!(report["continued"], true);
}

#[test]
fn inspection_preserves_float32_limits_and_layout_three_offsets() {
    let mut run = Session::new(&plan("gentle", 2).to_string(), 42).unwrap();
    run.advance_with(16, play);
    run.parents[0].weights[..5].copy_from_slice(&[-0.0, f32::from_bits(1), -1e18, 1e18, 0.1]);
    let report = check_inspection(&run);
    assert_eq!(report["layout"], 4);
    assert_eq!(report["inputOrder"], 5);
    assert_eq!(report["dimensions"], json!([29, 24, 32, 12, 2]));
    assert_eq!(report["parameters"], 6614);
    assert_eq!(
        report["blocks"],
        json!([
            {"name":"encoder",   "rows":24,"cols":29,"w":0,   "u":null,"b":696},
            {"name":"update",    "rows":32,"cols":24,"w":720, "u":1488,"b":2512},
            {"name":"reset",     "rows":32,"cols":24,"w":2544,"u":3312,"b":4336},
            {"name":"candidate", "rows":32,"cols":24,"w":4368,"u":5136,"b":6160},
            {"name":"decoder",   "rows":12,"cols":32,"w":6192,"u":null,"b":6576},
            {"name":"output",    "rows":2, "cols":12,"w":6588,"u":null,"b":6612}
        ])
    );
}

#[test]
fn same_output_and_next_population_across_two_validation_boundaries() {
    let mut config = plan("custom", 21);
    config["sections"] = json!([
        {"shape":"chimney","difficulty":"easy","hazard":"ice"},
        {"shape":"drop","difficulty":"hard","hazard":"magma"},
        {"shape":"slalom","difficulty":"medium","hazard":"thorns"},
        {"shape":"dip","difficulty":"random","hazard":"none"},
        {"shape":"random","difficulty":"hard","hazard":"random"}
    ]);
    let mut full = Session::new(&config.to_string(), u32::MAX).unwrap();
    let mut split = Session::new(&config.to_string(), u32::MAX).unwrap();
    for round in 1..=21 {
        for count in [5, 11] {
            let expected = full.advance_with(count, play);
            let actual = split.advance_with(count, play);
            assert_eq!(actual, expected);
            if count == 11 && round % 10 == 0 {
                let v: Value = serde_json::from_str(&actual).unwrap();
                assert_eq!(
                    v["validation"]["champions"].as_array().unwrap().len(),
                    1 + round / 10
                );
            }
        }
        if round == 9 {
            full.set_visible(3);
            split.set_visible(3);
        }
        if matches!(round, 1 | 9 | 10 | 19 | 20 | 21) {
            split = reload(&split);
            assert_eq!(
                serde_json::to_value(&split.config.sections).unwrap(),
                serde_json::to_value(&full.config.sections).unwrap()
            );
            assert!(split.archive.initial == full.archive.initial);
            assert!(full.checkpoint().unwrap() == split.checkpoint().unwrap());
        }
    }
    // Only the run that never stopped has the final exam ahead of it.
    for _ in 0..16 {
        full.advance_with(16, play);
    }
    assert_eq!(split.advance(16), full.advance(16));
}

#[test]
fn independent_histories_survive_resizing_interleaving_and_validation() {
    let mut original = plan("gentle", 3);
    let mut a = Session::new(&original.to_string(), 77).unwrap();
    original["weights"]["progress"] = json!(-1);
    let mut b = Session::new(&original.to_string(), 77).unwrap();
    for _ in 0..3 {
        a.advance_with(16, play);
        b.advance_with(16, play);
    }
    assert!(a.parents[0] != b.parents[0]);
    let saves = [a.checkpoint().unwrap(), b.checkpoint().unwrap()];
    let mut next = plan("random", 11);
    next["population"] = json!(30);
    // Keep comparisons visible. Both chunk sizes deliver the sample at the boundary.
    next["visible"] = json!(3);
    let start = |i: usize| Session::continue_on(&saves[i], &next.to_string(), 123).unwrap();
    let alone = [0, 1].map(|i| {
        let mut bot = start(i);
        let updates: Vec<_> = (0..11).map(|_| bot.advance_with(30, play)).collect();
        (updates, bot.checkpoint().unwrap())
    });
    // The second bot's previous rewards favoured the opposite outcome.
    // Its old winner must remain on the early side even after losing round one.
    let update: Value = serde_json::from_str(&alone[1].0[0]).unwrap();
    let comparison = &update["comparison"];
    let replay = comparison["seed"].as_u64().unwrap() as u32;
    let old = play(&b.parents[0].network(), replay, "random", true);
    let old_tape: Value = serde_json::from_str(&old.tape.unwrap().to_string()).unwrap();
    assert_eq!(comparison["early"]["tape"], old_tape);
    assert_ne!(comparison["latest"]["tape"], old_tape);
    let mut bots = [start(0), start(1)];
    for (i, old) in [&a, &b].into_iter().enumerate() {
        let bot = &mut bots[i];
        assert!(bot.checkpoint().is_err());
        assert_eq!(bot.generation, 0);
        assert!(bot.prior.as_ref() == Some(&old.parents[0]));
        bot.advance_with(2, play);
        assert!(bot.current[0].pilot == old.parents[0]);
        assert!(bot.current[1].pilot == old.parents[1]);
        assert!(bot.checkpoint().is_err());
        assert!(Session::resume(&saves[i]).unwrap().parents == old.parents);
    }
    for round in 1..=11 {
        if round != 1 {
            bots[0].advance_with(2, play);
            bots[1].advance_with(2, play);
        }
        for i in [1, 0] {
            let actual = bots[i].advance_with(28, play);
            assert_eq!(actual, alone[i].0[round - 1]);
            if matches!(round, 1 | 9 | 10) {
                bots[i] = reload(&bots[i]);
            }
        }
    }
    for (i, bot) in bots.iter().enumerate() {
        assert!(bot.checkpoint().unwrap() == alone[i].1);
    }
    assert!(bots[0].parents != bots[1].parents);
    let smaller = plan("chamber", 1);
    let mut run =
        Session::continue_on(&bots[1].checkpoint().unwrap(), &smaller.to_string(), 5).unwrap();
    run.advance_with(1, play);
    assert!(run.current[0].pilot == bots[1].parents[0]);
    run.advance_with(15, play);
    assert_eq!(run.parents.len(), 16);
    reload(&run);

    let mut larger = plan("chamber", 1);
    larger["population"] = json!(1024);
    let mut expanded = Session::continue_on(&saves[0], &larger.to_string(), 6).unwrap();
    expanded.advance_with(51, play);
    for (slot, candidate) in expanded.current.iter().enumerate() {
        assert!(candidate.pilot == a.parents[slot % a.parents.len()]);
    }
}

#[test]
fn scrolling_pilots_share_three_fresh_layouts_with_or_without_live_tracks() {
    use crate::{game::Recording, Sampling};
    use std::collections::{BTreeMap, BTreeSet};

    let mut config = plan("custom", VALIDATE_EVERY);
    config["route"] = json!({"version":4,"seed":4729,"screens":2,"picks":[4,2]});
    config["sections"] = json!([
        {"shape":"chimney","difficulty":"easy","hazard":"ice"},
        {"shape":"drop","difficulty":"medium","hazard":"magma"}
    ]);
    let mut hidden = Session::new(&config.to_string(), 73).unwrap();
    // Reach the last two rounds cheaply. Both measured rounds use the game,
    // including the live, validation, replay and unseen test calls.
    for _ in 0..VALIDATE_EVERY - 2 {
        hidden.advance_with(16, play);
    }
    let mut shown = reload(&hidden);
    let held_out: BTreeSet<_> = hidden.caves.validation[0]
        .into_iter()
        .chain(hidden.caves.test)
        .chain([hidden.caves.replay])
        .collect();
    assert_eq!(
        held_out.len(),
        hidden.caves.validation[0].len() + hidden.caves.test.len() + 1
    );
    let mut expected = held_out.clone();
    let mut layouts = BTreeMap::<u32, Value>::new();
    let route = hidden.config.route.clone().unwrap();
    let route = route.as_screens().unwrap();
    let sections = hidden.config.sections.clone().unwrap();
    // A group sample stores just one outline. Recover the whole course
    // separately for each actual draw, without scoring the extra recording.
    let probe = |net: &Network, seed| {
        let mut sample = Sampling::default();
        sample.visible = 1;
        game::trial_route(
            net,
            seed,
            "custom",
            Recording::Live(&mut sample),
            Some(&sections),
            route,
        );
        let mut course = json!(sample.finish(1).unwrap());
        let fields = course.as_object_mut().unwrap();
        fields.remove("tracks");
        fields.remove("trackDeadlinesMs");
        fields.remove("generation");
        course
    };
    for round in VALIDATE_EVERY - 1..=VALIDATE_EVERY {
        let batch = hidden.caves.training[round - 1];
        assert_eq!(batch.len(), 3);
        for seed in batch {
            assert!(expected.insert(seed), "reused training seed {seed}");
        }
        shown.set_visible(3);
        let [off, on] = [&mut hidden, &mut shown].map(|run| {
            assert_eq!(json!(run.config.route), config["route"]);
            assert_eq!(json!(run.config.sections), config["sections"]);
            let mut assessments = BTreeSet::new();
            let mut live = 0;
            let mut tracks = 0;
            let mut update = Value::Null;
            for slot in 0..run.config.population {
                // One slot per call separates its three trials from any
                // assessments that the engine schedules immediately after.
                let mut draws = Vec::new();
                let reply = run.advance_recorded(1, |net, seed, style, record| {
                    assert_eq!(style, "custom");
                    if matches!(record, Recording::Live(_)) {
                        assert!(draws.is_empty());
                        live += 1;
                    }
                    draws.push(seed);
                    if draws.len() <= 3 || !layouts.contains_key(&seed) {
                        if let Some(previous) = layouts.insert(seed, probe(net, seed)) {
                            assert_eq!(
                                layouts[&seed], previous,
                                "round {round}, slot {slot}, seed {seed}"
                            );
                        }
                    }
                    game::trial_route(net, seed, style, record, Some(&sections), route)
                });
                assert_eq!(&draws[..3], &batch, "round {round}, slot {slot}");
                assert!(draws[3..].iter().all(|id| held_out.contains(id)));
                assessments.extend(draws[3..].iter().copied());
                update = serde_json::from_str(&reply).unwrap();
                if let Some(sample) = update.get("sample") {
                    tracks += sample["tracks"].as_array().unwrap().len();
                    let first: Value =
                        serde_json::from_str(&layouts[&batch[0]].to_string()).unwrap();
                    for (key, value) in first.as_object().unwrap() {
                        assert_eq!(&sample[key], value, "sample {key}");
                    }
                }
            }
            assert_eq!(live, run.config.visible);
            assert_eq!(tracks, live);
            if round == VALIDATE_EVERY {
                assert_eq!(assessments, held_out);
            }
            update
        });
        assert_eq!(off["summary"], on["summary"]);
        assert_eq!(off["validation"], on["validation"]);
        shown.set_visible(0);
        assert!(hidden.checkpoint().unwrap() == shown.checkpoint().unwrap());
    }
    assert!(layouts.keys().eq(expected.iter()));
    let mut terrain = BTreeSet::new();
    for (seed, layout) in layouts {
        let walls = (layout["floor"].to_string(), layout["roof"].to_string());
        assert!(terrain.insert(walls), "reused terrain for {seed}");
    }
}

#[test]
fn each_legacy_bot_keeps_its_own_ranks_on_a_scrolling_plan_and_after_resume() {
    let old = [31, 32].map(|seed| {
        let mut bot = Session::new(&plan("gentle", 1).to_string(), seed).unwrap();
        bot.advance_with(16, play);
        bot
    });
    let saves = old.each_ref().map(|bot| bot.checkpoint().unwrap());
    let mut next = plan("custom", 2);
    next["route"] = json!({"version":4,"seed":73,"screens":2,"picks":[4,0]});
    next["sections"] = json!([
        {"shape":"dip","difficulty":"easy","hazard":"ice"},
        {"shape":"rise","difficulty":"medium","hazard":"none"}
    ]);
    let [mut full, mut other] = saves
        .each_ref()
        .map(|save| Session::continue_on(save, &next.to_string(), 33).unwrap());
    assert!(full.parents == old[0].parents && other.parents == old[1].parents);
    assert!(full.parents != other.parents);
    assert!(full.prior.as_ref() == Some(&old[0].parents[0]));
    let first: Value = serde_json::from_str(&full.advance(16)).unwrap();
    assert!(first.get("sample").is_none() && first.get("comparison").is_none());
    let mut split = reload(&full);
    other.advance(1);
    assert!(other.current[0].pilot == old[1].parents[0]);
    assert_eq!(other.generation, 0);

    // Compare the resumed public API against explicit route trials for
    // all three training draws, the replay and the unseen tests.
    full.set_visible(1);
    split.set_visible(1);
    let route: PlanRoute = serde_json::from_value(next["route"].clone()).unwrap();
    let route = route.as_screens().unwrap();
    let sections: Vec<CourseSection> = serde_json::from_value(next["sections"].clone()).unwrap();
    let expected = full.advance_recorded(16, |net, seed, style, record| {
        game::trial_route(net, seed, style, record, Some(&sections), route)
    });
    let actual = split.advance(16);
    assert!(actual == expected);
    assert!(split.checkpoint().unwrap() == full.checkpoint().unwrap());
    let update: Value = serde_json::from_str(&actual).unwrap();
    assert_eq!(update["sample"]["tracks"].as_array().unwrap().len(), 1);
    assert_eq!(update["comparison"]["earlyStats"]["trials"], 8);
    assert_eq!(update["comparison"]["seed"], full.caves.replay);
    for (bot, save) in old.iter().zip(saves) {
        assert!(bot.checkpoint().unwrap() == save);
    }
}

#[test]
fn transferred_winner_records_the_requested_training_cave() {
    let mut previous = Session::new(&plan("gentle", 2).to_string(), 88).unwrap();
    previous.advance_with(16, play);
    previous.advance_with(16, play);
    let saved = previous.checkpoint().unwrap();
    for style in ["random", "custom"] {
        let mut config = plan(style, 1);
        config["visible"] = json!(1);
        if style == "custom" {
            config["sections"] = json!([
                {"shape":"dip","difficulty":"easy"},
                {"shape":"rise","difficulty":"hard"}
            ]);
        }
        let mut run = Session::continue_on(&saved, &config.to_string(), 89).unwrap();
        let actual: Value = serde_json::from_str(&run.advance(1)).unwrap();
        let trial = game::trial_planned(
            &previous.parents[0].network(),
            run.caves.training[0][0],
            style,
            true,
            run.config.sections.as_deref(),
        );
        let tape = trial.tape.unwrap();
        for field in ["floor", "roof", "gateWindow", "finishWindow", "hazards"] {
            let expected = tape
                .get(field)
                .map(|v| serde_json::from_str::<Value>(&v.to_string()).unwrap());
            assert_eq!(actual["sample"].get(field), expected.as_ref());
        }
    }
}

#[test]
fn new_cave_replays_the_old_winner_and_reassesses_both_sides_in_the_game() {
    let mut old = Session::new(&plan("gentle", 1).to_string(), 31).unwrap();
    let previous: Value = serde_json::from_str(&old.advance(16)).unwrap();
    let saved = old.checkpoint().unwrap();
    assert!(saved.len() <= 16 * PILOT_BYTES + MAX_HEADER + 11);
    let mut next = plan("chamber", 2);
    next["visible"] = json!(1);
    let mut run = Session::continue_on(&saved, &next.to_string(), 32).unwrap();
    let actual: Value = serde_json::from_str(&run.advance(16)).unwrap();
    let mut games = Games {
        play: &mut |net, seed, style, record| game::trial_planned(net, seed, style, record, None),
        style: "chamber",
    };
    let early = games.assess(&old.parents[0].network(), &run.caves, false);
    let latest = games.assess(&run.parents[0].network(), &run.caves, false);
    let expected = Comparison::new(run.caves.replay, &early, &latest);
    let expected: Value = serde_json::from_str(&serde_json::to_string(&expected).unwrap()).unwrap();
    assert!(actual["comparison"] == expected);
    assert_ne!(
        actual["comparison"]["early"]["tape"]["roof"],
        previous["comparison"]["latest"]["tape"]["roof"]
    );
    assert_eq!(
        actual["comparison"]["early"]["tape"]["frames"][0]["memory"],
        json!(vec![0.0; 32])
    );
    assert!(reload(&run).advance(16) == run.advance(16));
    assert!(old.checkpoint().unwrap() == saved);
}

fn records_start(bytes: &[u8]) -> usize {
    7 + usize::from(u16::from_le_bytes([bytes[5], bytes[6]]))
}

fn has_first(bytes: &[u8]) -> bool {
    bytes.len() > FIRST_BYTES && bytes[bytes.len() - FIRST_BYTES..].starts_with(FIRST_MARK)
}

// The complete save, as the browser stores it when it has no room for more.
fn without_first(bytes: &[u8]) -> &[u8] {
    assert!(has_first(bytes));
    &bytes[..bytes.len() - FIRST_BYTES]
}

fn reseal(bytes: &mut [u8]) {
    let end = bytes.len();
    let save = if has_first(bytes) {
        end - FIRST_BYTES
    } else {
        end
    };
    for end in [save, end] {
        let (body, sum) = bytes[..end].split_at_mut(end - 4);
        sum.copy_from_slice(&checksum(body).to_le_bytes());
    }
}

// Keep the checksum valid so these cases exercise the compatibility checks.
fn edit_header(bytes: &[u8], edit: impl FnOnce(&mut Value)) -> Vec<u8> {
    let start = records_start(bytes);
    let mut metadata: Value = serde_json::from_slice(&bytes[7..start]).unwrap();
    edit(&mut metadata);
    replace_header(bytes, &serde_json::to_vec(&metadata).unwrap())
}

fn replace_header(bytes: &[u8], encoded: &[u8]) -> Vec<u8> {
    let mut updated = bytes[..5].to_vec();
    updated.extend((encoded.len() as u16).to_le_bytes());
    updated.extend(encoded);
    updated.extend(&bytes[records_start(bytes)..]);
    reseal(&mut updated);
    updated
}

fn reject_all(bytes: &[u8], message: &str) {
    for result in [
        Session::resume(bytes).err(),
        Session::continue_on(bytes, &plan("chamber", 2).to_string(), 3).err(),
        Session::inspect_champion(bytes).err(),
        Session::replay_champion(bytes).err(),
        Session::champion_brain(bytes).err(),
        Session::measure_changes(bytes).err(),
        Session::measure_memory(bytes, &plan("chamber", 2).to_string()).err(),
    ] {
        let error = result.expect("accepted invalid checkpoint");
        assert!(error.contains(message), "expected {message:?} in {error:?}");
    }
}

#[test]
fn v7_container_with_generator_3_and_first_generation_match_the_frozen_vector() {
    // All candidates tie, so their weights follow the original SplitMix64
    // draws. A separate program worked these bytes out from the format alone.
    // It also reproduces the vectors frozen for the two earlier containers.
    let mut run = Session::new(
        r#"{"population":16,"generations":10,"visible":0,"style":"gentle","preset":"balanced","weights":{"progress":0}}"#,
        42,
    ).unwrap();
    run.advance_with(16, play);
    let saved = run.checkpoint().unwrap();
    let header = concat!(
        r#"{"build":"dd-experiment@0.1.0","rules":{"motion":9,"input_order":5,"generator":3,"#,
        r#""seed_schedule":1,"evolution":1,"rewards":6,"layout":4,"dimensions":[29,24,32,12,2],"parameters":6614},"#,
        r#""seed":42,"random":15289131306061687050,"generation":1,"continued":false,"population":16,"#,
        r#""generations":10,"visible":0,"style":"gentle","preset":"balanced","weights":["#,
        "4607182418800017408,0,4607182418800017408,4607182418800017408,4607182418800017408,",
        "4607182418800017408,4607182418800017408,4607182418800017408]}",
    );
    assert_eq!(saved.len(), 423_864);
    assert_eq!(&saved[..7], b"PIPS\x07\xed\x01");
    assert_eq!(&saved[7..500], header.as_bytes());
    let (records, sum) = saved[500..].split_last_chunk::<4>().unwrap();
    assert_eq!(
        &records[..12],
        &[0x8f, 0xc2, 0xf5, 0x3d, 0x59, 0x27, 0x2d, 0x3e, 0xb7, 0xc6, 0x73, 0xbe]
    );
    assert_eq!(checksum(records), 0x0bea_2d32);
    assert_eq!(u32::from_le_bytes(*sum), 0xee75_9f23);
    assert!(Session::resume(&saved).unwrap().checkpoint().unwrap() == saved);
}

#[test]
fn saves_of_earlier_brains_are_refused_in_rooms_and_routes() {
    let mut routed = plan("chamber", 10);
    routed["route"] = json!({"version":4,"seed":7,"screens":2});
    for (config, generator, two_boosters) in [(plan("chamber", 10), 3, 2), (routed, 4, 3)] {
        let mut run = Session::new(&config.to_string(), 9).unwrap();
        run.advance_with(16, play);
        let saved = run.checkpoint().unwrap();
        assert!(Session::resume(&saved).is_ok());

        // Everything each earlier game wrote before its records: the last with
        // two boosters, the one with four jets and 16 memory values, then the
        // last with gravity, four outputs and finally the short fixed fan.
        for (version, parameters, rules) in [
            (
                2,
                2990,
                json!({"motion":two_boosters,"input_order":1,"generator":generator,
                "seed_schedule":1,"evolution":1,"rewards":two_boosters,"layout":1,
                "dimensions":[32,24,16,12,2],"parameters":2990}),
            ),
            (
                3,
                2992,
                json!({"motion":6,"input_order":2,"generator":generator,
                "seed_schedule":1,"evolution":1,"rewards":6,"layout":2,
                "dimensions":[31,24,16,12,4],"parameters":2992}),
            ),
            (
                4,
                6688,
                json!({"motion":6,"input_order":2,"generator":generator,
                "seed_schedule":1,"evolution":1,"rewards":6,"layout":3,
                "dimensions":[31,24,32,12,4],"parameters":6688}),
            ),
            (
                5,
                6688,
                json!({"motion":7,"input_order":3,"generator":generator,
                "seed_schedule":1,"evolution":1,"rewards":6,"layout":3,
                "dimensions":[31,24,32,12,4],"parameters":6688}),
            ),
            (
                6,
                6614,
                json!({"motion":9,"input_order":4,"generator":generator,
                "seed_schedule":1,"evolution":1,"rewards":6,"layout":4,
                "dimensions":[29,24,32,12,2],"parameters":6614}),
            ),
        ] {
            let mut before = edit_header(&saved, |h| h["rules"] = rules);
            // Those rules stay unknown even if the save claims the new version.
            reject_all(&before, "incompatible Pip checkpoint rules");
            let records = records_start(&before);
            before[4] = version;
            before.truncate(records + 16 * 4 * (parameters + 1) + 4);
            reseal(&mut before);
            let refusal = format!("unsupported Pip checkpoint version {version}, expected 7");
            reject_all(&before, &refusal);
        }
    }
}

#[test]
fn v7_saves_require_generator_4_for_scrolling_routes() {
    let mut config = plan("random", 10);
    let mut original = Session::new(&config.to_string(), 9).unwrap();
    original.advance_with(16, play);
    let room = original.checkpoint().unwrap();
    config["route"] = json!({"version":4,"seed":u32::MAX,"screens":6});
    let mut scrolling = Session::new(&config.to_string(), 9).unwrap();
    scrolling.advance_with(16, play);
    let saved = scrolling.checkpoint().unwrap();
    let header = |bytes: &[u8]| -> Value {
        serde_json::from_slice(&bytes[7..records_start(bytes)]).unwrap()
    };
    let mut expected = header(&room);
    assert!(expected.get("route").is_none());
    expected["rules"]["generator"] = json!(4);
    expected["route"] = config["route"].clone();
    assert_eq!(&saved[..5], b"PIPS\x07");
    assert_eq!(header(&saved), expected);
    // With identical synthetic trials only the header and checksum change.
    assert!(
        saved[records_start(&saved)..saved.len() - 4] == room[records_start(&room)..room.len() - 4]
    );
    reload(&scrolling);

    // Every earlier motion number belongs to a game or a draft with gravity,
    // and every earlier reward number to one with two boosters, so none of
    // them can supply ranks.
    for (bytes, own) in [(&room, 3), (&saved, 4)] {
        for generator in [2, 3, 4] {
            for motion in 1..=10 {
                for rewards in 1..=8 {
                    let changed = edit_header(bytes, |h| {
                        h["rules"]["generator"] = json!(generator);
                        h["rules"]["motion"] = json!(motion);
                        h["rules"]["rewards"] = json!(rewards);
                    });
                    if [generator, motion, rewards] == [own, 9, 6] {
                        assert!(Session::resume(&changed).is_ok());
                    } else {
                        reject_all(&changed, "incompatible Pip checkpoint rules");
                    }
                }
            }
        }
    }
    let no_plan = edit_header(&saved, |h| {
        h.as_object_mut().unwrap().remove("route");
    });
    reject_all(&no_plan, "incompatible Pip checkpoint rules");
    for route in [
        Value::Null,
        json!([4, 42, 2, null]),
        json!({"version":4,"seed":42,"screens":2,"picks":null}),
    ] {
        let invalid = edit_header(&saved, |h| h["route"] = route);
        reject_all(&invalid, "invalid checkpoint header");
    }
    let null = edit_header(&room, |h| h["route"] = Value::Null);
    reject_all(&null, "invalid checkpoint header");
    for (key, value) in [
        ("version", json!(3)),
        ("seed", json!(0)),
        ("screens", json!(7)),
        ("picks", json!([0, 1, 2, 3, 4, 0])),
    ] {
        let invalid = edit_header(&saved, |h| h["route"][key] = value);
        reject_all(&invalid, "invalid cave");
    }
}

#[test]
fn ranks_from_a_room_can_start_a_route_but_older_motion_cannot() {
    let mut room = Session::new(&plan("gentle", 1).to_string(), 41).unwrap();
    room.advance_with(16, play);
    let saved = room.checkpoint().unwrap();
    let mut config = plan("starter", 2);
    config["route"] = json!({"version":4,"seed":73,"screens":2});
    let next = |bytes: &[u8]| Session::continue_on(bytes, &config.to_string(), 42);
    let mut route = next(&saved).unwrap();
    assert!(route.parents == room.parents);
    route.advance_with(16, play);
    let current = route.checkpoint().unwrap();
    let rules = Checkpoint::read(&current).unwrap().header.rules;
    assert_eq!((rules.generator, rules.motion, rules.rewards), (4, 9, 6));
    assert!(next(&current).unwrap().parents == route.parents);
    assert!(Session::resume(&saved).unwrap().checkpoint().unwrap() == saved);

    // Keep the route, rewards, records and checksum valid. Changing the
    // destination plan must never let an older motion through.
    let draft = edit_header(&current, |h| h["rules"]["motion"] = json!(6));
    reject_all(&draft, "incompatible Pip checkpoint rules");
    assert!(matches!(next(&draft), Err(e) if e.contains("incompatible Pip checkpoint rules")));
}

#[test]
fn six_screen_custom_checkpoint_stays_bounded_through_validation() {
    let mut short = plan("starter", 1);
    short["route"] = json!({"version":4,"seed":1,"screens":2});
    let mut bot = Session::new(&short.to_string(), 42).unwrap();
    bot.advance_with(16, play);

    let mut config = plan("custom", 10);
    config["sections"] = Value::Array(vec![
        json!({"shape":"straight","difficulty":"medium","hazard":"thorns"});
        6
    ]);
    config["route"] = json!({"version":4,"seed":u32::MAX,"screens":6,"picks":[0,1,2,3,4,0]});
    let mut full =
        Session::continue_on(&bot.checkpoint().unwrap(), &config.to_string(), u32::MAX).unwrap();
    assert!(full.parents == bot.parents);
    for _ in 0..9 {
        full.advance_with(16, play);
    }
    let saved = full.checkpoint().unwrap();
    assert!(records_start(&saved) <= 7 + MAX_HEADER);
    // Sixteen ranks, this level's first champion and sixteen frozen initial pilots.
    // The bot's very first champion follows the complete save.
    let level = records_start(&saved) + 33 * PILOT_BYTES + 4;
    assert_eq!(saved.len(), level + FIRST_BYTES);
    let mut resumed = reload(&full);
    let timeout = |net: &Network, seed, style: &str, record| {
        let mut trial = play(net, seed, style, record);
        if seed >> 28 == 1 {
            trial.ms = 90_000;
        }
        trial
    };
    let result = resumed.advance_with(16, timeout);
    assert_eq!(result, full.advance_with(16, timeout));
    let update: Value = serde_json::from_str(&result).unwrap();
    assert_eq!(update["summary"]["simulatedMs"], 16 * 3 * 90_000);
    assert_eq!(
        update["validation"]["seeds"],
        json!(full.caves.validation[0])
    );
    assert!(resumed.checkpoint().unwrap() == full.checkpoint().unwrap());

    let missing = edit_header(&saved, |h| h["route"]["picks"] = json!([0, 1, 2, 3, 4]));
    reject_all(&missing, "invalid cave");
    let positional = edit_header(&saved, |h| h["sections"][0] = json!(["dip", "easy", "ice"]));
    reject_all(&positional, "invalid checkpoint header");
    let oversized = edit_header(&saved, |h| h["padding"] = json!("x".repeat(MAX_HEADER)));
    reject_all(&oversized, "checkpoint header too large");
}

#[test]
fn all_readers_reject_incompatible_versions_rules_and_same_length_layouts() {
    let mut run = Session::new(&plan("random", 11).to_string(), 8).unwrap();
    run.advance_with(16, play);
    let saved = run.checkpoint().unwrap();
    let mut old = edit_header(&saved, |h| {
        let h = h.as_object_mut().unwrap();
        h.remove("build");
        h.remove("rules");
    });
    old[4] = 1;
    reseal(&mut old);
    reject_all(&old, "version 1, expected 7");
    let mut future = saved.clone();
    future[4] = 8;
    reseal(&mut future);
    reject_all(&future, "version 8, expected 7");

    let other_build = edit_header(&saved, |h| h["build"] = json!("dd-experiment@0.2.0"));
    reject_all(&other_build, "incompatible Pip checkpoint build");
    for (field, changed) in [
        ("motion", json!(8)),
        ("generator", json!(1)),
        ("input_order", json!(2)),
        ("input_order", json!(3)),
        ("seed_schedule", json!(2)),
        ("evolution", json!(2)),
        ("rewards", json!(7)),
        ("layout", json!(2)),
        ("parameters", json!(6687)),
        ("dimensions", json!([31, 24, 16, 12, 4])),
        // These other widths still give exactly 6,614 values.
        ("dimensions", json!([37, 21, 32, 18, 2])),
    ] {
        let bad = edit_header(&saved, |h| h["rules"][field] = changed);
        reject_all(&bad, "incompatible Pip checkpoint rules");
    }
}

#[test]
fn a_course_from_a_newer_game_is_refused_by_its_rules_before_it_is_read() {
    let mut config = plan("random", 10);
    config["route"] = json!({"version":4,"seed":7,"screens":2});
    let mut run = Session::new(&config.to_string(), 9).unwrap();
    run.advance_with(16, play);
    let saved = run.checkpoint().unwrap();
    // The page shows its clear message only for an error that starts like this.
    let refused = |bytes: &[u8], start: &str| {
        reject_all(bytes, start);
        assert!(Session::resume(bytes).err().unwrap().starts_with(start));
    };
    let unreadable = [
        json!({"version":6,"seed":7,"tunnels":3}),
        json!({"version":5,"seed":7,"rooms":2,"plan":[{"kind":"spiral"}]}),
        json!({"version":4,"seed":7,"screens":2,"picks":"new"}),
        json!("new"),
    ];
    for route in unreadable {
        let newer = edit_header(&saved, |h| {
            h["rules"]["generator"] = json!(6);
            h["route"] = route.clone();
        });
        refused(&newer, "incompatible Pip checkpoint rules");
        let other = edit_header(&saved, |h| {
            h["build"] = json!("dd-experiment@0.2.0");
            h["route"] = route.clone();
        });
        refused(&other, "incompatible Pip checkpoint build");
        // With the rules of this game, such a route is only damage.
        let damaged = edit_header(&saved, |h| h["route"] = route);
        refused(&damaged, "invalid checkpoint header");
    }
    let extended = edit_header(&saved, |h| h["rules"]["wind"] = json!(1));
    refused(&extended, "incompatible Pip checkpoint rules");
    let extra = edit_header(&saved, |h| h["wind"] = json!(1));
    refused(&extra, "invalid checkpoint header");
    let positional = edit_header(&saved, |h| h["rules"] = json!([6, 2, 4]));
    refused(&positional, "invalid checkpoint header");
}

#[test]
fn header_budget_includes_eight_full_hazard_sections_and_every_reward() {
    // Exercise the codec bound independently of the game's section limit.
    let mut run = Session::new(&plan("random", 10).to_string(), u32::MAX).unwrap();
    run.advance_with(16, play);
    let mut header = Checkpoint::read(&run.checkpoint().unwrap()).unwrap().header;
    header.population = 1024;
    header.visible = 1024;
    header.generation = 100;
    header.generations = 100;
    header.random = u64::MAX;
    header.rules.rewards = 7;
    header.weights = [(-3.0f64).to_bits(); 8];
    header.extras = Some([(-3.0f64).to_bits(); 12]);
    header.style = "custom".into();
    let section = serde_json::from_value(json!({
        "shape":"straight","difficulty":"medium","hazard":"thorns"
    }))
    .unwrap();
    header.sections = Some(vec![section; 8]);
    let encoded = serde_json::to_vec(&header).unwrap();
    assert_eq!(encoded.len(), 1300);
    assert!(encoded.len() <= MAX_HEADER);
    assert_eq!(
        serde_json::from_slice::<Header>(&encoded)
            .unwrap()
            .sections
            .unwrap()
            .len(),
        8
    );
}

#[test]
fn continuation_validates_the_old_archive_but_only_uses_ranked_parents() {
    let config = plan("gentle", 11).to_string();
    let mut original = Session::new(&config, 77).unwrap();
    original.advance_with(16, play);
    let fresh = original.checkpoint().unwrap();
    let mut second = Session::continue_on(&fresh, &config, 78).unwrap();
    assert!(second.archive.initial.is_empty());
    assert!(second.archive.champions.is_empty());
    assert!(second.parents == original.parents);
    second.advance_with(16, play);
    second.advance_with(16, play);
    let saved = second.checkpoint().unwrap();
    // One older champion and sixteen frozen initial pilots, all borrowed.
    let read = Checkpoint::read(&saved).unwrap();
    assert_eq!(read.archive.len(), 17 * PILOT_BYTES);
    let end = without_first(&saved).len() - 4;
    let last = end - 4;
    let mut changed = saved.clone();
    changed[last..end].copy_from_slice(&f32::NAN.to_le_bytes());
    reseal(&mut changed);
    reject_all(&changed, "weight out of range");
    changed[last..end].copy_from_slice(&1.0f32.to_le_bytes());
    reseal(&mut changed);
    assert!(Session::resume(&changed).unwrap().archive.initial != second.archive.initial);

    let next = plan("chamber", 2).to_string();
    let mut a = Session::continue_on(&saved, &next, 79).unwrap();
    let mut b = Session::continue_on(&changed, &next, 79).unwrap();
    assert!(a.parents == second.parents);
    assert!(a.prior.as_ref() == Some(&second.parents[0]));
    assert_eq!((a.generation, a.random.0, a.caves.seed), (0, 79, 79));
    assert!(a.archive.initial.is_empty() && a.archive.champions.is_empty());
    for _ in 0..2 {
        assert_eq!(a.advance_with(16, play), b.advance_with(16, play));
        assert!(a.checkpoint().unwrap() == b.checkpoint().unwrap());
    }
}

fn kept(bytes: &[u8]) -> Option<Pilot> {
    let saved = Checkpoint::read(bytes).unwrap();
    saved.kept_first.map(|r| read_pilots(r).next().unwrap())
}

#[test]
fn every_later_level_keeps_the_very_first_champion() {
    // A room, then a level that still holds its initial group, then one that doesn't.
    for stop in [1, 2, 11] {
        let mut run = Session::new(&plan("gentle", 11).to_string(), 1).unwrap();
        run.advance_with(16, play);
        let first = run.parents[0].clone();
        for _ in 1..stop {
            run.advance_with(16, play);
        }
        let mut saved = run.checkpoint().unwrap();
        assert!(!has_first(&saved) && run.first.is_none());
        for (level, generations) in [(1, 10), (2, 1), (3, 12)] {
            run =
                Session::continue_on(&saved, &plan("chamber", generations).to_string(), 1 + level)
                    .unwrap();
            assert!(run.prior.as_ref() != Some(&first) || (stop, level) == (1, 1));
            for _ in 0..generations.min(2) {
                run.advance_with(16, play);
                saved = run.checkpoint().unwrap();
                assert!(kept(&saved).as_ref() == Some(&first));
                run = reload(&run);
                assert!(run.checkpoint().unwrap() == saved);
            }
            let report: Value =
                serde_json::from_str(&Session::inspect_champion(&saved).unwrap()).unwrap();
            check_parameters(&report["first"], &first);
            assert_eq!(report["reference"]["kind"], "previous");
        }
    }
}

#[test]
fn a_save_without_its_first_champion_still_trains_and_never_names_another() {
    let config = plan("gentle", 3).to_string();
    let mut run = Session::new(&config, 77).unwrap();
    run.advance_with(16, play);
    let mut run = Session::continue_on(&run.checkpoint().unwrap(), &config, 78).unwrap();
    run.advance_with(16, play);
    let full = run.checkpoint().unwrap();
    let small = without_first(&full);
    assert_eq!(full.len() - small.len(), 26_468);
    let mut restored = Session::resume(small).unwrap();
    assert!(restored.first.is_none());
    assert!(restored.checkpoint().unwrap() == small);
    // The copy never changes what training does.
    assert_eq!(restored.advance_with(16, play), run.advance_with(16, play));
    assert!(restored.checkpoint().unwrap() == without_first(&run.checkpoint().unwrap()));
    let report: Value = serde_json::from_str(&Session::inspect_champion(small).unwrap()).unwrap();
    assert!(report.get("first").is_none());
    // A later level can't guess her, so it leaves her out too.
    let mut next = Session::continue_on(small, &config, 79).unwrap();
    assert!(next.first.is_none());
    next.advance_with(16, play);
    assert!(!has_first(&next.checkpoint().unwrap()));
}

#[test]
fn refuses_a_damaged_foreign_or_misplaced_first_champion() {
    let config = plan("gentle", 3).to_string();
    let mut run = Session::new(&config, 77).unwrap();
    run.advance_with(16, play);
    let fresh = run.checkpoint().unwrap();
    let later = |seed| {
        let mut run = Session::continue_on(&fresh, &config, seed).unwrap();
        run.advance_with(16, play);
        run.checkpoint().unwrap()
    };
    let good = later(78);
    let start = without_first(&good).len();
    for end in [start + 1, start + 4, start + PILOT_BYTES, good.len() - 1] {
        reject_all(&good[..end], "trailing bytes");
    }
    let mut longer = good.clone();
    longer.push(0);
    reject_all(&longer, "trailing bytes");
    for (offset, reason) in [
        (start - 1, "checksum mismatch"),
        (start, "trailing bytes"),
        (start + 4, "checksum mismatch"),
        (good.len() - 5, "checksum mismatch"),
        (good.len() - 1, "checksum mismatch"),
    ] {
        let mut bad = good.clone();
        bad[offset] ^= 0xff;
        reject_all(&bad, reason);
    }
    // Sealed correctly, but no pilot can hold these values.
    for (offset, value) in [(0, 0.31), (4, f32::NAN), (PILOT_BYTES - 4, f32::MAX)] {
        let mut bad = good.clone();
        let at = start + 4 + offset;
        bad[at..at + 4].copy_from_slice(&value.to_le_bytes());
        reseal(&mut bad);
        reject_all(&bad, "out of range");
    }
    // The end of another save, and an end on a first level, which has its own first champion.
    let mut mixed = without_first(&later(79)).to_vec();
    mixed.extend(&good[start..]);
    reject_all(&mixed, "checksum mismatch");
    let mut extra = fresh.clone();
    extra.extend(&good[start..]);
    reseal(&mut extra);
    reject_all(&extra, "trailing bytes");
}

#[test]
fn rejects_partial_corrupt_and_out_of_range_saves_without_losing_the_last_boundary() {
    let config = plan("chamber", 2).to_string();
    let mut run = Session::new(&config, 9).unwrap();
    assert!(run.checkpoint().is_err());
    run.advance_with(16, play);
    let good = run.checkpoint().unwrap();
    run.advance_with(1, play);
    assert!(run.checkpoint().is_err());
    for end in [0, 3, 5, 7, 42, good.len() / 2, good.len() - 1] {
        reject_all(&good[..end], "truncated checkpoint");
    }
    let mut longer = good.clone();
    longer.push(0);
    reject_all(&longer, "trailing bytes");
    for (offset, reason) in [
        (0, "not a Pip checkpoint"),
        (4, "unsupported Pip checkpoint version"),
        (6, "header too large"),
        (good.len() / 2, "checksum mismatch"),
        (good.len() - 1, "checksum mismatch"),
    ] {
        let mut bad = good.clone();
        bad[offset] ^= 0xff;
        reject_all(&bad, reason);
    }
    let start = records_start(&good);
    for (key, value) in [
        ("generation", json!(0)),
        ("generation", json!(3)),
        ("population", json!(u64::MAX)),
        ("visible", json!(17)),
        ("generations", json!(101)),
        ("weights", json!(vec![f64::NAN.to_bits(); 8])),
        ("style", json!("custom")),
        ("continued", json!(true)),
    ] {
        let bad = edit_header(&good, |h| h[key] = value);
        assert!(Session::resume(&bad).is_err());
        assert!(Session::continue_on(&bad, &config, 2).is_err());
        assert!(Session::inspect_champion(&bad).is_err());
    }
    for (offset, value) in [
        (0, 0.01),
        (0, 0.31),
        (0, f32::NAN),
        (4, f32::INFINITY),
        (4, f32::MAX),
        (PILOT_BYTES + 4, f32::NAN),
        (15 * PILOT_BYTES, 0.0),
    ] {
        let mut bad = good.clone();
        bad[start + offset..start + offset + 4].copy_from_slice(&value.to_le_bytes());
        reseal(&mut bad);
        reject_all(&bad, "out of range");
    }
    let mut restored = Session::resume(&good).unwrap();
    assert_eq!(restored.advance_with(16, play), run.advance_with(15, play));
}

// Habits that depend on the pilot and the cave, so the extra rewards change the ranks.
fn play_with_habits(network: &Network, seed: u32, style: &str, record: bool) -> game::Trial {
    let trial = play(network, seed, style, record);
    game::Trial {
        habits: game::Habits {
            near: (1.0 - trial.progress) * 10.0,
            jets: [trial.progress; 4],
            pace: 1.0,
            ..Default::default()
        },
        ..trial
    }
}

fn saved_header(bytes: &[u8]) -> Value {
    serde_json::from_slice(&bytes[7..records_start(bytes)]).unwrap()
}

fn routed(generations: usize) -> Value {
    let mut plan = plan("chamber", generations);
    plan["route"] = json!({"version":4,"seed":7,"screens":2});
    plan
}

/// The same plan with extra rewards and the most time.
fn with_cards(mut plan: Value) -> Value {
    plan["extras"] = json!({"near":1, "up":-0.4, "idle":-3, "jumpy":0.1, "dance":3});
    plan["weights"]["time"] = json!(10);
    plan
}

#[test]
fn only_a_plan_with_newer_rewards_asks_for_a_newer_game() {
    let mut time = routed(2);
    time["weights"]["time"] = json!(3);
    let mut more_time = routed(2);
    more_time["weights"]["time"] = json!(3.1);
    let mut extras = routed(2);
    extras["extras"] = json!({"miss":-0.1});
    for (plan, rewards) in [(routed(2), 6), (time, 6), (more_time, 7), (extras, 7)] {
        let mut run = Session::new(&plan.to_string(), 9).unwrap();
        run.advance_with(16, play_with_habits);
        let saved = run.checkpoint().unwrap();
        let header = saved_header(&saved);
        assert_eq!(header["rules"]["rewards"], rewards, "{plan}");
        assert_eq!(
            header.get("extras").is_some(),
            plan.get("extras").is_some(),
            "{plan}"
        );
        reload(&run);
        // The number must fit the plan, so no reader can lose a part of it.
        let swapped = edit_header(&saved, |h| h["rules"]["rewards"] = json!(13 - rewards));
        reject_all(&swapped, "incompatible Pip checkpoint rules");
    }
    let mut run = Session::new(&with_cards(routed(2)).to_string(), 9).unwrap();
    run.advance_with(16, play_with_habits);
    let saved = run.checkpoint().unwrap();
    let lost = edit_header(&saved, |h| {
        h.as_object_mut().unwrap().remove("extras");
        h["weights"][4] = json!(1.0f64.to_bits());
    });
    reject_all(&lost, "incompatible Pip checkpoint rules");
    for bad in [json!([1, 2]), json!(null), json!({"near":1})] {
        let invalid = edit_header(&saved, |h| h["extras"] = bad);
        reject_all(&invalid, "invalid checkpoint header");
    }
    let too_much = edit_header(&saved, |h| h["extras"][2] = json!(3.5f64.to_bits()));
    reject_all(&too_much, "extra rewards must be in -3..=3");
}

// If the owner takes the cards back, today's screens train every bot with the
// eight rewards they know. Nothing that the cards did may stand in the way.
#[test]
fn a_bot_trained_with_cards_loads_trains_and_saves_without_them() {
    let cards = with_cards(routed(3));
    let mut run = Session::new(&cards.to_string(), 9).unwrap();
    run.advance_with(16, play_with_habits);
    run.advance_with(16, play_with_habits);

    // An unfinished level goes on with its own plan and gives the same result.
    let mut resumed = reload(&run);
    assert_eq!(
        resumed.advance_with(16, play_with_habits),
        run.advance_with(16, play_with_habits)
    );
    let saved = run.checkpoint().unwrap();
    assert!(resumed.checkpoint().unwrap() == saved);
    assert_eq!(saved_header(&saved)["rules"]["rewards"], 7);

    // The next level starts from exactly the same brains as it would from a
    // save that never knew a card.
    let never = edit_header(&saved, |h| {
        h.as_object_mut().unwrap().remove("extras");
        h["rules"]["rewards"] = json!(6);
        h["weights"][4] = json!(1.0f64.to_bits());
    });
    let plain = routed(2).to_string();
    let mut levels = [&saved, &never].map(|s| Session::continue_on(s, &plain, 10).unwrap());
    for _ in 0..2 {
        let [with, without] = levels
            .each_mut()
            .map(|level| level.advance_with(16, play_with_habits));
        assert_eq!(with, without);
        let [with, without] = levels.each_ref().map(|level| level.checkpoint().unwrap());
        assert!(with == without);
        let header = saved_header(&with);
        assert_eq!(header["rules"]["rewards"], 6);
        assert!(header.get("extras").is_none());
        assert!(kept(&with) == Some(run.archive.champions[0].1.clone()));
    }
    let [with, _] = levels;
    let saved = with.checkpoint().unwrap();
    reload(&with);

    // And cards can come back on a bot that had none for a while.
    let mut again = Session::continue_on(&saved, &cards.to_string(), 11).unwrap();
    again.advance_with(16, play_with_habits);
    assert_eq!(
        saved_header(&again.checkpoint().unwrap())["rules"]["rewards"],
        7
    );
    reload(&again);
}

#[test]
fn a_brain_keeps_its_chassis_on_resume_and_every_new_level() {
    // Rank the same pilots in every body. Only handling can account for a
    // different path when we fly the actual champion and replay the save.
    let advance = |session: &mut Session| session.advance_with(16, play_with_habits);
    for mut config in [plan("chamber", 3), routed(3), with_cards(routed(3))] {
        config["visible"] = json!(1);
        if config.get("extras").is_some() {
            config["style"] = json!("random");
            config["route"] = json!({"version":5,"seed":77,"rooms":2});
        }
        let mut control = Session::new(&config.to_string(), 42).unwrap();
        advance(&mut control);
        let legacy = control.checkpoint().unwrap();
        let mut paths = Vec::new();
        for body in ["pip", "scout", "racer", "acrobat"] {
            config["chassis"] = json!(body);
            let mut session = Session::new(&config.to_string(), 42).unwrap();
            advance(&mut session);
            assert!(session.parents == control.parents);
            let saved = session.checkpoint().unwrap();
            let header = saved_header(&saved);
            if body == "pip" {
                assert!(saved == legacy);
                assert!(header.get("chassis").is_none());
                assert_eq!(header["rules"]["motion"], 9);
            } else {
                assert_eq!(header["chassis"], body);
                assert_eq!(header["rules"]["motion"], 10);
                reject_all(
                    &edit_header(&saved, |h| h["rules"]["motion"] = json!(7)),
                    INCOMPATIBLE_RULES,
                );
                reject_all(
                    &edit_header(&saved, |h| {
                        h.as_object_mut().unwrap().remove("chassis");
                    }),
                    INCOMPATIBLE_RULES,
                );
            }
            let mut levels = crate::Levels::new();
            let flight = crate::flyer(&session.config, &mut levels)(
                &session.parents[0].network(),
                session.caves.replay,
                &session.config.style,
                game::Recording::Comparison,
            );
            let replay: Value =
                serde_json::from_str(&Session::replay_champion(&saved).unwrap()).unwrap();
            let frames = &replay["comparison"]["latest"]["tape"]["frames"];
            assert!(!frames.as_array().unwrap().is_empty());
            // Compare the same JSON representation that a player receives.
            let expected: Value = serde_json::from_str(&flight.tape.unwrap().to_string()).unwrap();
            assert!(*frames == expected["frames"]);
            assert!(!paths.contains(frames));
            paths.push(frames.clone());
            let mut again = Session::resume(&saved).unwrap();
            assert!(advance(&mut session) == advance(&mut again));
            assert!(session.checkpoint().unwrap() == again.checkpoint().unwrap());
            again.set_visible(0);
            advance(&mut session);
            advance(&mut again);
            again.set_visible(1);
            assert!(session.checkpoint().unwrap() == again.checkpoint().unwrap());
            for other in ["pip", "scout", "racer", "acrobat"] {
                if other == body {
                    continue;
                }
                let mut changed = config.clone();
                if other == "pip" {
                    changed.as_object_mut().unwrap().remove("chassis");
                } else {
                    changed["chassis"] = json!(other);
                }
                assert_eq!(
                    Session::continue_on(&saved, &changed.to_string(), 43).err(),
                    Some("a trained bot cannot change its flight body".into())
                );
            }
            let mut next = Session::continue_on(&saved, &config.to_string(), 43).unwrap();
            assert!(next.parents == control.parents);
            assert_eq!(next.config.chassis, session.config.chassis);
            advance(&mut next);
            assert_eq!(
                saved_header(&next.checkpoint().unwrap())["chassis"],
                header["chassis"]
            );
        }
    }
}

#[test]
fn a_plan_cannot_supply_handling_or_an_unknown_chassis() {
    for invalid in [
        json!("jet"),
        json!(""),
        json!(null),
        json!({"scout": null}),
        json!({"push":1.0}),
    ] {
        let mut config = routed(1);
        config["chassis"] = invalid;
        assert!(Session::new(&config.to_string(), 42).is_err());
    }
}

#[test]
fn techniques_resume_exactly_and_require_rewards_eight() {
    let mut plan = routed(3);
    plan["extras"] = json!({"turn": -1.0 / 3.0, "near": 1.0});
    let mut run = Session::new(&plan.to_string(), 9).unwrap();
    run.advance_with(16, play_with_habits);
    let saved = run.checkpoint().unwrap();
    let header = saved_header(&saved);
    assert_eq!(header["rules"]["rewards"], 8);
    assert_eq!(header["technique"][4], (-1.0f64 / 3.0).to_bits());
    let mut resumed = reload(&run);
    run.advance(16);
    resumed.advance(16);
    assert_eq!(run.checkpoint().unwrap(), resumed.checkpoint().unwrap());
    for name in ["technique", "extras"] {
        let lost = edit_header(&saved, |h| {
            h.as_object_mut().unwrap().remove(name);
        });
        reject_all(&lost, "incompatible Pip checkpoint rules");
    }
    let old = edit_header(&saved, |h| h["rules"]["rewards"] = json!(7));
    reject_all(&old, "incompatible Pip checkpoint rules");
    for bad in [3.1f64, -3.1, f64::INFINITY, f64::NAN] {
        let corrupted = edit_header(&saved, |h| h["technique"][1] = json!(bad.to_bits()));
        reject_all(&corrupted, "extra rewards must be in -3..=3");
    }
}
