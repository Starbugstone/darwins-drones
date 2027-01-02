//! Saves of bots that train in caves made of rooms, generator 5.

use super::*;

const DRAWN: &str = r#"{"version":5,"seed":42,"rooms":2}"#;

fn drawn(generations: usize) -> Value {
    let mut config = plan("random", generations);
    config["route"] = serde_json::from_str(DRAWN).unwrap();
    config
}

/// Six rooms, each with its longest names.
fn custom() -> Value {
    let rooms: Vec<_> = (0..6)
        .map(|i| {
            json!({
                "kind":"shaft-down", "difficulty":"medium", "hazard":"thorns",
                "mover":"none", "stamp":u32::MAX - i
            })
        })
        .collect();
    json!({"version":5,"seed":u32::MAX,"rooms":6,"plan":rooms})
}

#[test]
fn a_bot_from_the_easier_courses_carries_on_into_rooms_and_back() {
    for generator in [3, 4] {
        let mut easy = plan("gentle", 2);
        if generator == 4 {
            easy["route"] = json!({"version":4,"seed":4729,"screens":2});
        }
        let mut bot = Session::new(&easy.to_string(), 31).unwrap();
        bot.advance_with(16, play);
        let original = bot.checkpoint().unwrap();
        assert_eq!(check_inspection(&bot)["generator"], generator);

        let next = drawn(11);
        let mut run = Session::continue_on(&original, &next.to_string(), 32).unwrap();
        assert!(run.parents == bot.parents);
        run.advance_with(16, play);
        let mut resumed = reload(&run);
        for round in 2..=11 {
            assert_eq!(run.advance_with(16, play), resumed.advance_with(16, play));
            if matches!(round, 2 | 10 | 11) {
                let saved = run.checkpoint().unwrap();
                assert!(saved == resumed.checkpoint().unwrap());
                let header = Checkpoint::read(&saved).unwrap().header;
                assert_eq!(json!(header.route), next["route"]);
                assert_eq!((header.rules.generator, header.rules.motion), (5, 9));
                let report = check_inspection(&resumed);
                assert_eq!(report["generator"], 5);
                assert_eq!(report["routeSeed"], 42);
                assert_eq!(report["screens"], 2);
                check_parameters(&report["reference"], &bot.parents[0]);
                resumed = reload(&resumed);
            }
        }
        let saved = run.checkpoint().unwrap();
        let back = Session::continue_on(&saved, &easy.to_string(), 33).unwrap();
        assert!(back.parents == run.parents);
        assert!(bot.checkpoint().unwrap() == original);
    }
}

/// Real flights, so a reload also has to rebuild every cave wall for wall.
#[test]
fn training_goes_on_after_a_reload_as_if_it_had_never_stopped() {
    let mut config = drawn(2);
    config["visible"] = json!(4);
    let mut run = Session::new(&config.to_string(), 17).unwrap();
    run.advance(16);
    let mut resumed = Session::resume(&run.checkpoint().unwrap()).unwrap();
    resumed.set_visible(4);
    assert_eq!(run.advance(16), resumed.advance(16));
    assert!(run.checkpoint().unwrap() == resumed.checkpoint().unwrap());
}

#[test]
fn the_longest_plan_fits_the_save_and_only_its_own_rules_read_it() {
    let mut config = plan("custom", 100);
    config["route"] = custom();
    let mut run = Session::new(&config.to_string(), u32::MAX).unwrap();
    run.advance_with(16, play);
    let saved = run.checkpoint().unwrap();
    assert!(records_start(&saved) <= 7 + MAX_HEADER);
    let restored = reload(&run);
    assert_eq!(json!(restored.config.route), config["route"]);
    for (field, value) in [("generator", 3), ("generator", 4), ("motion", 6)] {
        let bad = edit_header(&saved, |h| h["rules"][field] = json!(value));
        reject_all(&bad, INCOMPATIBLE_RULES);
    }
    let screens = edit_header(&saved, |h| {
        h["route"] = json!({"version":4,"seed":13,"screens":2});
        h["style"] = json!("random");
    });
    reject_all(&screens, INCOMPATIBLE_RULES);
}

#[test]
fn malformed_plans_enter_neither_training_nor_a_resealed_save() {
    let mut config = plan("custom", 2);
    config["route"] = custom();
    let mut bot = Session::new(&config.to_string(), 17).unwrap();
    bot.advance_with(16, play);
    let saved = bot.checkpoint().unwrap();
    let header: Value = serde_json::from_slice(&saved[7..records_start(&saved)]).unwrap();
    let plain = custom().to_string();
    let reject = |json: &str| {
        assert!(crate::preview_rooms(json, 18).is_err(), "{json}");
        let bad = config.to_string().replace(&plain, json);
        assert!(Session::new(&bad, 18).is_err(), "{json}");
        assert!(Session::continue_on(&saved, &bad, 18).is_err(), "{json}");
        let bad = replace_header(&saved, header.to_string().replace(&plain, json).as_bytes());
        assert!(Session::resume(&bad).is_err(), "{json}");
        assert!(Session::inspect_champion(&bad).is_err(), "{json}");
        assert!(Session::replay_champion(&bad).is_err(), "{json}");
    };
    for (field, value) in [
        ("version", json!(4)),
        ("version", json!(6)),
        ("seed", json!(0)),
        ("rooms", json!(1)),
        ("rooms", json!(5)),
        ("rooms", json!(7)),
        ("plan", Value::Null),
        ("plan", json!([])),
        ("screens", json!(2)),
        ("picks", json!([0, 1])),
    ] {
        let mut bad = custom();
        bad[field] = value;
        reject(&bad.to_string());
    }
    for (field, value) in [
        ("kind", json!("spiral")),
        ("difficulty", json!("expert")),
        ("hazard", json!("lava")),
        ("mover", json!("door")),
        ("stamp", json!(0)),
        ("stamp", json!(1.5)),
        ("extra", json!(1)),
    ] {
        let mut bad = custom();
        bad["plan"][0][field] = value;
        reject(&bad.to_string());
    }
    for field in ["kind", "difficulty", "hazard", "mover", "stamp"] {
        let mut bad = custom();
        bad["plan"][0].as_object_mut().unwrap().remove(field);
        reject(&bad.to_string());
    }
    // Neither lists in place of objects nor repeated keys.
    reject(&format!("[5,{},6,{}]", u32::MAX, custom()["plan"]));
    reject(&plain.replace(r#""version":5"#, r#""version":5,"version":5"#));
}

#[test]
fn the_builder_previews_static_custom_rooms_only() {
    let mut plan = custom();
    let preview = |route: &Value| crate::preview_rooms(&route.to_string(), 18);
    assert!(preview(&plan).is_ok());
    plan["plan"][0]["mover"] = json!("lift");
    assert!(preview(&plan).is_err());
    assert!(preview(&drawn(1)["route"]).is_err());
    assert!(preview(&json!({"version":4,"seed":4729,"screens":2})).is_err());
}

#[test]
fn rooms_go_only_with_their_own_style_and_without_sections() {
    let mut config = drawn(2);
    for style in ["starter", "breeze", "chamber", "gentle", "custom"] {
        config["style"] = json!(style);
        assert!(Session::new(&config.to_string(), 17).is_err(), "{style}");
    }
    config["route"] = custom();
    config["style"] = json!("random");
    assert!(Session::new(&config.to_string(), 17).is_err());
    config["style"] = json!("custom");
    assert!(Session::new(&config.to_string(), 17).is_ok());
    config["sections"] = json!([{"shape":"dip","difficulty":"easy"}]);
    assert!(Session::new(&config.to_string(), 17).is_err());
}

#[test]
fn cavern_rules_survive_resume_and_leave_old_flights_alone() {
    let mut config = plan("custom", 4);
    config["route"] = custom();
    config["route"]["plan"][0]["kind"] = json!("cavern");
    let mut old = Session::new(&config.to_string(), 17).unwrap();
    old.advance(16);
    let saved = old.checkpoint().unwrap();
    assert!(Checkpoint::read(&saved)
        .unwrap()
        .header
        .rules
        .cavern
        .is_none());
    let mut resumed = reload(&old);
    assert_eq!(old.advance(16), resumed.advance(16));
    let before = Session::champion_brain(&saved).unwrap();
    for enabled in [false, true] {
        config["waypoints"] = json!(enabled);
        let mut run = Session::continue_on(&saved, &config.to_string(), 21).unwrap();
        assert!(run.parents == Session::resume(&saved).unwrap().parents);
        let mut levels = crate::Levels::new();
        for (i, seeds) in run.caves.training.iter().enumerate() {
            run.config.prepare_training(&mut levels, i, seeds);
            for seed in seeds {
                if enabled && i < 2 {
                    assert_eq!(
                        levels[seed].navigation,
                        game::Navigation::Practice {
                            guidance: 1.0 - 0.5 * i as f32
                        }
                    );
                } else {
                    assert!(!levels.contains_key(seed));
                }
            }
        }
        run.advance(16);
        let bytes = run.checkpoint().unwrap();
        assert_eq!(
            Checkpoint::read(&bytes).unwrap().header.rules.cavern,
            Some(if enabled { 2 } else { 1 })
        );
        let mut copy = reload(&run);
        copy.set_visible(3);
        run.set_visible(3);
        assert_eq!(run.advance(16), copy.advance(16));
        assert_eq!(run.checkpoint().unwrap(), copy.checkpoint().unwrap());
        let bad = edit_header(&bytes, |h| h["rules"]["cavern"] = json!(3));
        reject_all(&bad, INCOMPATIBLE_RULES);
    }
    assert_eq!(Session::champion_brain(&saved).unwrap(), before);
}
