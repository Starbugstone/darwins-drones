//! Paired with `paired_chamber`. Only the GRU's carried state is removed.
//! Inputs 26 and 27 still carry the previous choices, so the pilot can use
//! feedback. This comparison is specific to the existing network and search.

use super::*;
use crate::evolution::{Pilot, Random, TEST_COURSES};

fn reset_flight(net: &Network, cave: &Cave) -> Flight {
    fly(cave, |pip, gate, previous| {
        let inputs = pip.inputs(cave, gate, previous);
        net.step(&inputs, &mut State::default())
    })
}

// Match the original audit's frozen replays. Preserve the cave order for
// paired comparisons and pooled medians. A failed trial has no finish time.
fn evaluate(net: &Network, tests: [u32; TEST_COURSES], stats: &Value) -> Value {
    let mut checkpoints = 0;
    let mut crashes = 0;
    let times = tests.map(|id| {
        let t = reset_flight(net, &Cave::new(id, "chamber")).trial;
        checkpoints += usize::from(t.checkpoint);
        crashes += usize::from(t.hp == 0);
        t.finished.then_some(t.ms)
    });
    let finishes = times.iter().flatten().count();
    let failures = tests.len() - finishes;
    assert_eq!(stats["trials"], tests.len());
    assert_eq!(stats["completion"], finishes as f64 / tests.len() as f64);
    json!({"stats":stats, "checkpoints":checkpoints, "finishes":finishes,
        "failures":failures, "crashes":crashes, "timeouts":failures-crashes,
        "finishMsByCave":times})
}

#[test]
#[ignore = "same chamber experiment with recurrent state reset each decision"]
fn reset_each_decision() {
    println!(); // Keep the first JSON row clear of the test runner's prefix.
    for seed in CHAMBER_SEEDS {
        let mut session = fresh(seed, "chamber", 0);
        let tests = session.caves.test;
        let validation = session.caves.validation[0];
        let replay = session.caves.replay;
        let scored = session.caves.training.as_flattened();
        assert!(validation.iter().all(|id| !scored.contains(id)));
        assert!(tests
            .iter()
            .all(|id| !scored.contains(id) && !validation.contains(id)));
        let mut report = String::new();
        let mut training = 0;
        let mut validations = 0usize;
        let mut assessments = 0usize;
        for round in 0..GENERATIONS {
            let batch = session.caves.training[round];
            // Use the session's selection, scoring, mutation and validation.
            // Only training courses enter the 256 × 3 scored slots per round.
            report = session.advance_recorded(POPULATION as u32, |net, id, style, record| {
                match id >> 28 {
                    1 => {
                        assert_eq!(id, batch[training % COURSES]);
                        training += 1;
                    }
                    2 => {
                        assert_eq!(round + 1, GENERATIONS);
                        assert!(validation.contains(&id));
                        validations += 1;
                    }
                    3 | 4 => {
                        assert_eq!(training, GENERATIONS * POPULATION * COURSES);
                        assert!(id == replay || tests.contains(&id));
                        assessments += 1;
                    }
                    _ => panic!("unexpected practice course"),
                }
                let mut flight = reset_flight(net, &Cave::new(id, style));
                if matches!(record, Recording::Comparison) {
                    // Session requires a tape for the separate replay cave.
                    // This headless test retains only its measured endpoint.
                    assert_eq!(id, replay);
                    flight.trial.tape = Some(json!({"end":flight.end}));
                }
                flight.trial
            });
            assert_eq!(training, (round + 1) * POPULATION * COURSES);
            if round == 0 {
                // Verify the starting weights in slot order without consuming
                // any draws from the session's reproduction stream.
                let mut reference = Random::new(seed);
                assert_eq!(session.archive.initial.len(), POPULATION);
                for pilot in &session.archive.initial {
                    assert!(pilot == &Pilot::fresh(&mut reference));
                }
            }
        }
        // The initial population and two champions validate. Only the two
        // champions get the replay and eight tests, after selection.
        assert_eq!(validations, (POPULATION + 2) * validation.len());
        assert_eq!(assessments, 2 * (1 + tests.len()));
        let result = serde_json::from_str::<Value>(&report).unwrap();
        let comparison = &result["comparison"];
        let early = session.archive.champions[0].1.network();
        let latest = session.parents[0].network();
        println!(
            "{}",
            json!({
                "study":"chamber_memory", "arm":"recurrent state reset each decision",
                "seed":seed, "trainingTrials":training, "test":tests,
                "early":evaluate(&early, tests, &comparison["earlyStats"]),
                "latest":evaluate(&latest, tests, &comparison["latestStats"])
            })
        );
    }
}
