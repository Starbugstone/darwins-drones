use super::*;

fn plan(style: &str, progress: f64) -> String {
    let mut plan = config(3, 0);
    plan["route"] = json!({"version":4,"seed":51,"screens":2});
    plan["style"] = json!(style);
    plan["weights"] = json!({"progress":progress,"finish":0,"health":0,"damage":0,
        "checkpoint":0,"loss":0,"time":0,"spin":0});
    plan.to_string()
}

#[test]
fn memory_scores_its_own_flight_and_keeps_all_three_in_the_totals() {
    let here = Config::parse(&plan("gentle", 0.3)).unwrap();
    let earlier = Config::parse(&plan("chamber", -0.1)).unwrap();
    let score = Score::with_memory(
        [outcome(true), outcome(true), outcome(false)],
        &here,
        &earlier,
    );
    let value = serde_json::to_value(score).unwrap();
    assert_eq!(value["terms"]["progress"], 100.0);
    assert_eq!(value["terms"]["memory"], -12.5 / 3.0);
    assert_eq!(value["total"], 287.5 / 3.0);
}

#[test]
fn rotation_survives_reload_and_the_exam_uses_only_the_current_course() {
    let current = plan("gentle", 0.3);
    let first = plan("chamber", 0.3);
    let mut run = Session::new(&first, 17).unwrap();
    assert!(run.set_memories(std::slice::from_ref(&first)).is_err());
    run.advance(16);
    let bytes = run.checkpoint().unwrap();
    let mut run = Session::continue_on(&bytes, &current, 99).unwrap();
    assert!(run.set_memories(&vec![first.clone(); 3]).is_err());
    let plans = [first, plan("random", -0.3)];
    run.set_memories(&plans).unwrap();
    run.advance(1);
    assert!(run.set_memories(&[]).is_err());
    let end = run.advance(15);
    let points = |text: &str| {
        serde_json::from_str::<Value>(text).unwrap()["summary"]["terms"]["memory"]
            .as_f64()
            .unwrap()
    };
    assert!(points(&end) > 0.0);
    let mut resumed = Session::resume(&run.checkpoint().unwrap()).unwrap();
    resumed.set_memories(&plans).unwrap();
    for generation in 2..=3 {
        let reply = run.advance(16);
        assert_eq!(reply, resumed.advance(16));
        assert_eq!(
            points(&reply).signum(),
            if generation == 2 { -1.0 } else { 1.0 }
        );
    }
    resumed.set_memories(&[]).unwrap();
    for _ in 0..16 {
        assert_eq!(run.advance(1), resumed.advance(1));
    }
    let final_save = run.checkpoint().unwrap();
    assert_eq!(final_save, resumed.checkpoint().unwrap());
    assert_eq!(
        Session::measure_changes(&final_save),
        Session::measure_memory(&final_save, &current)
    );
    assert_ne!(
        Session::measure_changes(&final_save).unwrap(),
        Session::measure_memory(&final_save, &plans[0]).unwrap()
    );
}

#[test]
fn backtracking_is_separate_from_cards_and_the_memory_pays_its_own_share() {
    let here = Config::parse(&plan("gentle", 0.3)).unwrap();
    let earlier = Config::parse(&plan("chamber", -0.1)).unwrap();
    let flight = |total, backtracked| Trial {
        gates: Some(Gates {
            passed: total,
            total,
        }),
        backtracked,
        ..outcome(true)
    };
    let score = Score::with_memory([flight(2, 1), flight(2, 0), flight(1, 1)], &here, &earlier);
    let value = serde_json::to_value(score).unwrap();
    assert_eq!(value["terms"]["progress"], 100.0);
    assert_eq!(value["terms"]["backtrack"], -0.1 / 3.0);
    assert_eq!(value["terms"]["memory"], -50.1 / 3.0);
    assert_eq!(value["total"], (300.0 - 0.1 - 50.1) / 3.0);
}
