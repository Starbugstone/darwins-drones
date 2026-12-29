//! Synthetic local routes only. Reuse the single-room clearance, ray and
//! obstacle checks against the complete outline, including every join.

use super::*;
use crate::score::{Score, Terms};

fn plan(screens: usize, custom: bool) -> Route {
    Route {
        version: 4,
        seed: u32::from_be_bytes(*b"Glow"),
        screens,
        picks: custom.then(|| (0..screens).map(|i| (i % 5) as u8).collect()),
    }
}

fn parts() -> [CourseSection; 6] {
    [
        with_hazard("chimney", "hard", "ice"),
        with_hazard("drop", "easy", "magma"),
        with_hazard("slalom", "medium", "thorns"),
        with_hazard("arch", "hard", "ice"),
        with_hazard("dip", "hard", "magma"),
        with_hazard("random", "random", "random"),
    ]
}

#[test]
fn routes_are_opt_in_and_only_custom_has_one_pick_per_screen() {
    let sections = parts();
    let route = plan(6, true);
    assert!(!valid_course("custom", Some(&sections)));
    assert!(valid_route("custom", Some(&sections), &route));
    assert!(!valid_route("custom", Some(&sections[..5]), &route));
    assert!(!valid_route("custom", None, &route));
    assert_eq!(
        serde_json::from_value::<Route>(json!(route)).unwrap(),
        route
    );
    for picks in [None, Some(vec![0; 5]), Some(vec![5; 6]), Some(vec![1; 7])] {
        let invalid = Route {
            picks,
            ..route.clone()
        };
        assert!(!valid_route("custom", Some(&sections), &invalid));
    }
    for n in 0..=7 {
        let plain = plan(n, false);
        assert!(json!(plain).get("picks").is_none());
        for style in ["starter", "breeze", "chamber", "gentle", "random"] {
            assert_eq!(valid_route(style, None, &plain), (2..=6).contains(&n));
            assert!(!valid_route(style, Some(&sections), &plain));
            assert!(!valid_route(style, None, &route));
        }
    }
    let mut plain = plan(2, false);
    assert!(!valid_route("unknown", None, &plain));
    for field in ["picks", "extra"] {
        let mut bad = json!(plain);
        bad[field] = Value::Null;
        assert!(serde_json::from_value::<Route>(bad).is_err());
    }
    plain.version = 3;
    assert!(!valid_route("starter", None, &plain));
    plain.version = 4;
    plain.seed = 0;
    assert!(!valid_route("starter", None, &plain));
}

#[test]
fn adding_a_screen_preserves_every_previous_knot_and_aperture() {
    let sections = parts();
    for style in ["starter", "breeze", "chamber", "gentle", "random", "custom"] {
        let custom = style == "custom";
        let draw = |seed, n| {
            Cave::scrolling(
                seed,
                style,
                custom.then_some(&sections[..n]),
                &plan(n, custom),
            )
        };
        let full = draw(PIP, 6);
        assert_eq!(full, draw(PIP, 6));
        let fresh = draw(PIP + 1, 6);
        for n in 2..=6 {
            let cave = draw(PIP, n);
            assert_eq!(cave.length(), 64.0 * n as f32);
            assert_eq!(cave.timeout_ticks(), n as u32 * 720);
            assert_eq!(cave.gate_count(), n - 1);
            assert_eq!(cave.start, full.start);
            assert_eq!(cave.floor, full.floor[..=cave.spans]);
            assert_eq!(cave.roof, full.roof[..=cave.spans]);
            assert_eq!(cave.hazards, full.hazards[..n]);
            for i in 0..n {
                let (x, window) = cave.target(i);
                assert_eq!(
                    x,
                    if i + 1 == n {
                        cave.finish
                    } else {
                        (i + 1) as f32 * 64.0
                    }
                );
                assert_eq!(window, full.target(i).1);
                assert_eq!(window.is_none(), style == "starter");
                let span = 16 * i..16 * (i + 1);
                assert_ne!(cave.floor[span.clone()], fresh.floor[span]);
            }
        }
        let report = json!(full.course());
        assert_eq!(report["screenWidth"], 64);
        assert_eq!(report["timeLimitMs"], 36_000);
        assert_eq!(report["checkpoints"].as_array().unwrap().len(), 5);
        assert_eq!(report["gate"], report["checkpoints"][0]["x"]);
        assert_eq!(
            report.get("gateWindow"),
            report["checkpoints"][0].get("window")
        );
        assert_eq!(report.get("finishWindow").is_none(), style == "starter");
        for (i, marker) in report["checkpoints"].as_array().unwrap().iter().enumerate() {
            let (x, window) = full.target(i);
            assert_eq!(marker["x"], x);
            assert_eq!(marker["window"], json!(window));
        }
    }
}

#[test]
fn five_picks_and_the_draft_seed_change_the_draw_without_replacing_custom_choices() {
    let sections = parts();
    let route = plan(6, true);
    let draw = |route: &Route| Cave::scrolling(PIP, "custom", Some(&sections), route);
    let original = draw(&route);
    assert_ne!(
        original.floor,
        draw(&Route {
            seed: 1,
            ..route.clone()
        })
        .floor
    );
    for (i, section) in sections.iter().enumerate() {
        let mut seen = Vec::new();
        for pick in 0..5 {
            let mut selected = route.clone();
            selected.picks.as_mut().unwrap()[i] = pick;
            let cave = draw(&selected);
            let start = 16 * i;
            assert_eq!(original.floor[..start], cave.floor[..start]);
            let profile = cave.floor[start..=start + 16].to_vec();
            assert!(!seen.contains(&profile));
            seen.push(profile);
            let choice = section.hazard.as_deref().unwrap();
            if choice != "random" {
                assert_eq!(cave.hazards[i].unwrap().kind, choice);
            }
            check_obstacles(&cave);
        }
    }
}

#[test]
fn repeated_turns_and_shafts_stay_distinct_and_passable_at_every_difficulty() {
    let route = plan(6, true);
    for shape in sections::SHAPES {
        let mut previous = f32::INFINITY;
        for difficulty in sections::DIFFICULTIES {
            let repeated = vec![part(shape, difficulty); 6];
            let cave = Cave::scrolling(PIP, "custom", Some(&repeated), &route);
            check_clearance(&cave);
            let [low, high] = cave.gate_window.unwrap();
            assert!(high - low < previous);
            previous = high - low;
            for i in 0..6 {
                let start = 64.0 * i as f32;
                let y = |x| cave.middle(start + x) - cave.middle(start);
                match shape {
                    "straight" => close(y(32.0), 0.0),
                    "rise" => assert!(y(64.0) > 0.9 && y(48.0) - y(20.0) > 5.0),
                    "arch" => assert!(y(32.0) > 7.0),
                    "dip" => assert!(y(32.0) < -7.0),
                    "slalom" => assert!(y(24.0) > 5.0 && y(44.0) < -5.0),
                    "chimney" => assert!(y(64.0) > 0.9 && y(44.0) - y(24.0) > 7.0),
                    "drop" => assert!(y(64.0) < -0.9 && y(24.0) - y(44.0) > 7.0),
                    _ => unreachable!(),
                }
            }
        }
    }
}

#[test]
fn windows_hazards_and_look_lines_share_the_complete_drawn_outline() {
    let parts = parts();
    for seed in (0..64_u32).map(|n| n.wrapping_mul(0x9e37_79b9)) {
        for cave in [
            Cave::scrolling(seed, "custom", Some(&parts), &plan(6, true)),
            Cave::scrolling(seed, "random", None, &plan(6, false)),
        ] {
            check_obstacles(&cave);
            assert!(cave.hazards.iter().any(Option::is_some));
            assert_eq!(cave.floor[..4], [cave.floor[0]; 4]);
            for i in 0..=cave.gate_count() {
                let (x, window) = cave.target(i);
                for y in window.unwrap() {
                    assert!(cave.touch(&cave.floor, x, y).is_none());
                    assert!(cave.touch(&cave.roof, x, y).is_none());
                }
                // Both directions see through the seam, including beyond
                // the old room's right edge. The far end is a real wall.
                let y = cave.middle(x);
                close(cave.visible(x - 1.0, y, 4.0, 0.0), 1.0);
                close(cave.visible(x + 1.0, y, -4.0, 0.0), 1.0);
            }
            close(
                cave.visible(cave.finish, cave.middle(cave.finish), 20.0, 0.0),
                0.25,
            );
        }
    }
}

#[test]
fn the_next_window_stays_active_until_a_living_rightward_crossing() {
    let cave = Cave::scrolling(PIP, "gentle", None, &plan(4, false));
    let mut pip = Pip::new(&cave);
    let mut run = Trial::default();
    let mut passed = 0usize;
    for i in 0..=cave.gate_count() {
        let (x, window) = cave.target(i);
        let [lo, hi] = window.unwrap();
        pip.x = x - 0.25;
        pip.y = lo;
        let inputs = pip.inputs(&cave, passed, [0.0; 2]);
        close(inputs[27], 0.25 / 60.0);
        close(inputs[28], ((lo + hi) * 0.5 - lo) / 22.0);
        let best = run.progress;
        // Enter the window after passing it. Neither coming back through
        // nor clearing a later curtain first should count.
        pip.x = x + 0.25;
        pip.y = hi - 0.125;
        run.advance_route(&cave, 1, [x - 0.25, hi + 0.375], &pip, &mut passed);
        if i < 3 {
            pip.x = cave.finish;
            pip.y = cave.finish_window.unwrap()[0];
            run.advance_route(&cave, 2, [pip.x - 0.25, pip.y], &pip, &mut passed);
        }
        assert_eq!(run.progress, best);
        assert_eq!(passed, i);
        assert!(!run.finished);
        pip.x = x - 0.25;
        pip.y = lo + 0.25;
        run.advance_route(&cave, 3, [x + 0.25, pip.y], &pip, &mut passed);
        assert_eq!(passed, i);
        let retry = run.progress;
        pip.x = x + 0.25;
        pip.y = hi - 0.25;
        // The centre crosses precisely on the inclusive upper edge.
        run.advance_route(&cave, 4, [x - 0.25, hi + 0.25], &pip, &mut passed);
        assert!(run.progress >= retry && retry >= best);
        assert_eq!(run.checkpoint, i >= 2);
        assert_eq!(run.finished, i == 3);
        assert_eq!(run.progress == 1.0, run.finished);
        if i < 3 {
            let earned = run.progress;
            assert!(earned >= (x - cave.start) / (cave.finish - cave.start));
            // Crossing an already credited checkpoint cannot farm points.
            run.advance_route(&cave, 5, [x - 0.25, hi + 0.25], &pip, &mut passed);
            assert_eq!(passed, i + 1);
            assert_eq!(run.progress, earned);
        }
    }
}

// Leave only the checkpoint multiplier on, so the total is its contribution.
fn checkpoint_credit(cave: &Cave, passed: usize, multiplier: f64) -> f64 {
    let run = Trial {
        checkpoint: passed == cave.gate_count(),
        gates: cave.gates(passed),
        ..Default::default()
    };
    let mut weights = [0.0; 8];
    weights[2] = multiplier;
    Score::for_trials(&[run], Terms::from_values(weights)).total
}

#[test]
fn each_checkpoint_earns_its_share_once_in_order_and_alive() {
    for total in [1, 2, 3, 5] {
        let cave = Cave::scrolling(PIP, "gentle", None, &plan(total + 1, false));
        for earned in 0..=total {
            let mut pip = Pip::new(&cave);
            let mut run = Trial::default();
            let mut passed = 0usize;
            let mut cross = |i: usize, tick: u32, hp: u8, rightward: bool| {
                let (x, window) = cave.target(i);
                let [low, high] = window.unwrap();
                let side = if rightward { 0.125 } else { -0.125 };
                pip.x = x + side;
                pip.y = (low + high) * 0.5;
                pip.hp = hp;
                run.advance_route(&cave, tick, [x - side, pip.y], &pip, &mut passed);
                (passed, run.checkpoint, run.finished)
            };
            for i in 0..earned {
                // Skipping ahead, even to the finish, or flying back through
                // the active checkpoint counts for nothing.
                for later in i + 1..=total {
                    assert_eq!(cross(later, 1, 100, true), (i, false, false));
                }
                assert_eq!(cross(i, 1, 100, false), (i, false, false));
                for again in (0..=i).rev() {
                    assert_eq!(cross(again, 1, 100, true), (i + 1, i + 1 == total, false));
                }
            }
            // A crossing on the last tick or a lethal one adds nothing. It
            // also takes nothing away from the checkpoints before it.
            let all = earned == total;
            for (tick, hp) in [(cave.timeout_ticks(), 100), (1, 0)] {
                assert_eq!(cross(earned, tick, hp, true), (earned, all, false));
            }
            if all {
                // The finish has its own reward and isn't another checkpoint.
                assert_eq!(cross(total, 1, 1, true), (total, true, true));
            }
            assert_eq!(
                cave.gates(passed),
                Some(Gates {
                    passed: earned,
                    total
                })
            );
            let full = 200.0 * earned as f64 / total as f64;
            for multiplier in [-3.0, -0.5, 0.0, 1.0, 3.0] {
                let credit = checkpoint_credit(&cave, passed, multiplier);
                assert!((credit - multiplier * full).abs() < 1e-9);
            }
        }
        assert_eq!(checkpoint_credit(&cave, total, 1.0), 200.0);
    }
    assert_eq!(Cave::new(PIP, "gentle").gates(1), None);
}

#[test]
fn a_flight_reports_every_checkpoint_it_reached_alive() {
    // Starter curtains span the full height, so the furthest living position
    // counts them independently of the cursor. This pilot clears the first.
    for screens in [2, 3, 6] {
        let cave = Cave::scrolling(PIP, "starter", None, &plan(screens, false));
        let mut furthest = 0.0_f32;
        let run = simulate(
            &finish_pilot(),
            &cave,
            |tick, pip, _, _| {
                if pip.hp > 0 && tick < cave.timeout_ticks() {
                    furthest = furthest.max(pip.x);
                }
            },
            |_, _, _, _| {},
        );
        let total = screens - 1;
        let passed = (0..total).filter(|&i| cave.target(i).0 <= furthest).count();
        assert!(passed > 0);
        assert_eq!(run.gates, Some(Gates { passed, total }));
        assert_eq!(run.checkpoint, passed == total);
    }
    assert_eq!(trial(&finish_pilot(), PIP, "starter", false).gates, None);
}

#[test]
fn slides_and_late_or_lethal_finishes_cannot_earn_extra_progress() {
    let cave = Cave::scrolling(PIP, "gentle", None, &plan(6, false));
    let mut pip = Pip::new(&cave);
    let mut run = Trial::default();
    let mut passed = 0usize;
    pip.x = cave.gate - 1.0;
    pip.y = cave.floor[16] + RADIUS;
    pip.touching[2] = true;
    run.advance_route(&cave, 1, [pip.x - 0.25, pip.y], &pip, &mut passed);
    assert_eq!(run.progress, 0.0);
    pip.touching[2] = false;
    pip.x = cave.finish;
    pip.y = cave.finish_window.unwrap()[0];
    for (tick, hp, finish) in [(4320, 100, false), (4319, 0, false), (4319, 1, true)] {
        let mut run = Trial {
            checkpoint: true,
            ..Default::default()
        };
        let mut passed = cave.gate_count();
        pip.hp = hp;
        run.advance_route(&cave, tick, [pip.x - 0.25, pip.y], &pip, &mut passed);
        assert_eq!(run.finished, finish);
        assert_eq!(run.progress == 1.0, finish);
    }
}

#[test]
fn gentle_contact_costs_less_and_crossing_a_seam_preserves_hp_and_motion() {
    let cave = Cave::scrolling(PIP, "starter", None, &plan(6, false));
    for (down, hp) in [(0.02, 100), (0.2, 48)] {
        let mut pip = Pip::new(&cave);
        pip.x = 320.0 - 0.05;
        pip.y = cave.floor[80] + RADIUS + 0.01;
        pip.dx = 0.25;
        pip.dy = -down;
        let from = [pip.x, pip.y];
        pip.step(&cave, [0.0; 2]);
        assert!(pip.x > 320.0 && pip.dx > 0.0 && pip.touching[2]);
        close(pip.y, cave.floor[80] + RADIUS);
        let mut run = Trial::default();
        let mut passed = 4;
        run.advance_route(&cave, 3000, from, &pip, &mut passed);
        assert!(run.checkpoint && !run.finished);
        assert_eq!(run.hp, hp);
        let x = pip.x;
        pip.step(&cave, [0.0; 2]);
        assert!(pip.x > x);
        assert_eq!(pip.hp, hp);
    }
}

#[test]
fn recording_is_observational_and_live_samples_end_exactly_with_bounded_gaps() {
    for (net, style, screens) in [
        (timeout_pilot(), "random", 6),
        (impact_pilot(), "gentle", 3),
        (finish_pilot(), "starter", 2),
    ] {
        let route = plan(screens, false);
        let mut sampling = Sampling::default();
        sampling.visible = 1;
        let hidden = trial_route(&net, PIP, style, Recording::None, None, &route);
        let live = trial_route(
            &net,
            PIP,
            style,
            Recording::Live(&mut sampling),
            None,
            &route,
        );
        let mut replay = trial_route(&net, PIP, style, Recording::Comparison, None, &route);
        let mut tape = replay.tape.take().unwrap();
        assert_eq!(hidden, live);
        assert_eq!(hidden, replay);
        let frames = tape.as_object_mut().unwrap().remove("frames").unwrap();
        let frames = frames.as_array().unwrap();
        let last = frames.last().unwrap();
        assert_eq!(last["t"], replay.ms);
        assert_eq!(last["hp"], replay.hp);
        if style == "random" {
            assert_eq!(replay.ms, 36_000);
            assert_eq!(frames.len(), 541);
            let cave = Cave::scrolling(PIP, style, None, &route);
            let markers = tape["hazards"].as_array().unwrap();
            assert_eq!(markers.len(), cave.hazards.iter().flatten().count());
            for (recorded, spike) in markers.iter().zip(cave.hazards.iter().flatten()) {
                assert_eq!(*recorded, json!(spike));
                let wall = if spike.side == "roof" {
                    &cave.roof
                } else {
                    &cave.floor
                };
                for x in [spike.start, spike.tip, spike.end] {
                    let k = (x / 4.0) as usize;
                    assert_eq!(tape[spike.side][k], json!([x, wall[k]]));
                }
            }
        }
        if style == "starter" {
            assert!(replay.checkpoint);
            let across = frames
                .iter()
                .find(|f| f["x"].as_f64().unwrap() >= 64.0)
                .unwrap();
            assert!(across["memory"][0].as_f64().unwrap() > 0.0);
            assert!(across["a"].as_f64().unwrap().abs() > 0.1);
        }

        let mut sample = json!(sampling.finish(1).unwrap());
        let fields = sample.as_object_mut().unwrap();
        fields.remove("generation");
        let tracks = fields.remove("tracks").unwrap();
        assert_eq!(sample, tape);
        let track = tracks[0].as_array().unwrap();
        assert!(track.len() <= 181);
        assert_eq!(track[0][0], 0.0);
        for pair in track.windows(2) {
            let dt = pair[1][0].as_f64().unwrap() - pair[0][0].as_f64().unwrap();
            assert!(dt > 0.0 && dt <= 200.0);
        }
        for (index, key) in ["t", "x", "y", "a", "hp"].iter().enumerate() {
            assert_eq!(track.last().unwrap()[index].as_f64(), last[*key].as_f64());
        }
    }

    let legacy = json!(Cave::new(PIP, "chamber").course());
    for name in ["checkpoints", "screenWidth", "timeLimitMs"] {
        assert!(legacy.get(name).is_none());
    }
}

#[test]
fn synthetic_long_outline_and_gate_walk_are_outside_the_practice_contract() {
    // This test-only layout uses ordinary gentle bends. Walk its centreline
    // independently of the pilot to exercise every seam, plus the finish.
    let route = plan(24, false);
    assert!(!valid_route("gentle", None, &route));
    let cave = Cave::scrolling(u32::from_be_bytes(*b"Test"), "gentle", None, &route);
    assert_eq!(cave.length(), 1536.0);
    assert_eq!(cave.timeout_ticks(), 144 * TICKS_PER_SECOND);
    assert_eq!(cave.gate_count(), 23);
    check_clearance(&cave);
    let mut pip = Pip::new(&cave);
    pip.y = cave.middle(pip.x);
    let mut run = Trial::default();
    let mut passed = 0usize;
    for tick in 1..cave.timeout_ticks() {
        let from = [pip.x, pip.y];
        pip.x += 0.125;
        pip.y = cave.middle(pip.x);
        assert!(cave.touch(&cave.floor, pip.x, pip.y).is_none());
        assert!(cave.touch(&cave.roof, pip.x, pip.y).is_none());
        let best = run.progress;
        run.advance_route(&cave, tick, from, &pip, &mut passed);
        assert!(run.progress >= best);
        assert_eq!(passed, (pip.x / 64.0) as usize);
        assert_eq!(run.checkpoint, passed == 23);
        assert_eq!(run.finished, pip.x >= cave.finish);
        if run.finished {
            break;
        }
    }
    assert!(run.finished && run.checkpoint && run.hp > 0);
    assert_eq!(run.progress, 1.0);
}
