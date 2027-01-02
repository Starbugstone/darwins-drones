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
        serde_json::from_value::<PlanRoute>(json!(route)).unwrap(),
        PlanRoute::Screens(route.clone())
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
        assert!(serde_json::from_value::<PlanRoute>(bad).is_err());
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
            assert_eq!(cave.timeout_ticks(), n as u32 * 1800);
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
        assert_eq!(report["timeLimitMs"], 90_000);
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
        let inputs = pip.inputs(&cave, passed, OFF);
        close(inputs[24], 0.25 / 60.0);
        close(inputs[25], ((lo + hi) * 0.5 - lo) / 22.0);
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
    Score::for_trials(&[run], Terms::from_values(weights), None).total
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
            |tick, pip, _, _, _| {
                if pip.hp > 0 && tick < cave.timeout_ticks() {
                    furthest = furthest.max(pip.x);
                }
            },
            |_, _, _, _, _| {},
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
    for (tick, hp, finish) in [(1800, 100, false), (1799, 0, false), (1799, 1, true)] {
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
    for (down, hp) in [(0.02, 88), (0.2, 6)] {
        let mut pip = Pip::new(&cave);
        pip.x = 320.0 - 0.05;
        pip.y = cave.floor[80] + RADIUS + 0.01;
        pip.dx = 0.25;
        pip.dy = -down;
        let from = [pip.x, pip.y];
        pip.step(&cave, OFF);
        assert!(pip.x > 320.0 && pip.dx > 0.0 && pip.touching[2]);
        close(pip.y, cave.floor[80] + RADIUS);
        let mut run = Trial::default();
        let mut passed = 4;
        run.advance_route(&cave, 1000, from, &pip, &mut passed);
        assert!(run.checkpoint && !run.finished);
        assert_eq!(run.hp, hp);
        let x = pip.x;
        pip.step(&cave, OFF);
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
            assert_eq!(replay.ms, 15_000);
            assert_eq!(frames.len(), 226);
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
            assert_ne!(across["memory"][0].as_f64().unwrap(), 0.0);
            assert!(across["a"].as_f64().unwrap() < -0.05);
        }

        let mut sample = json!(sampling.finish(1).unwrap());
        let fields = sample.as_object_mut().unwrap();
        fields.remove("generation");
        let tracks = fields.remove("tracks").unwrap();
        assert_eq!(
            fields.remove("trackDeadlinesMs"),
            Some(json!([replay.deadline_ms()]))
        );
        assert_eq!(sample, tape);
        let track = tracks[0].as_array().unwrap();
        assert!(track.len() <= 451);
        assert_eq!(track[0][0], 0.0);
        for pair in track.windows(2) {
            let dt = pair[1][0].as_f64().unwrap() - pair[0][0].as_f64().unwrap();
            assert!(dt > 0.0 && dt <= 200.0);
        }
        let end = track.last().unwrap();
        assert_eq!(end.as_array().unwrap().len(), 9);
        for (index, key) in ["t", "x", "y", "a", "hp"].iter().enumerate() {
            assert_eq!(end[index].as_f64(), last[*key].as_f64());
        }
        for (jet, power) in last["jets"].as_array().unwrap().iter().enumerate() {
            let percent = (power.as_f64().unwrap() * 100.0).round();
            assert_eq!(end[5 + jet].as_f64(), Some(percent));
        }
    }

    let legacy = json!(Cave::new(PIP, "chamber").course());
    for name in ["checkpoints", "screenWidth", "timeLimitMs"] {
        assert!(legacy.get(name).is_none());
    }
}

#[test]
fn lead_events_use_the_credited_tick_even_between_poses() {
    for (net, style, screens) in [
        (timeout_pilot(), "random", 6),
        (impact_pilot(), "gentle", 3),
        (finish_pilot(), "starter", 2),
    ] {
        let route = plan(screens, false);
        let cave = Cave::scrolling(PIP, style, None, &route);
        let mut ticks = Vec::new();
        let plain = simulate(
            &net,
            &cave,
            |tick, pip, _, trial, passed| {
                let ms = (tick * 1000 + 60) / 120;
                let pose = [pip.x, pip.y, pip.a].map(f64::from);
                ticks.push((ms, pip.hp, trial.progress, passed, pose));
            },
            |_, _, _, _, _| {},
        );
        let mut events = Vec::new();
        let mut replay = trial_route(
            &net,
            PIP,
            style,
            Recording::LeadComparison(&mut events),
            None,
            &route,
        );
        let tape = replay.tape.take().unwrap();
        assert_eq!(plain, replay);

        // A later track must neither replace nor append to the first pilot's events.
        let mut sampling = Sampling::default();
        sampling.visible = 2;
        sampling.record_lead = true;
        let live = trial_route(
            &net,
            PIP,
            style,
            Recording::Live(&mut sampling),
            None,
            &route,
        );
        assert_eq!(plain, live);
        assert!(sampling.finish(1).is_none());
        trial_route(
            &timeout_pilot(),
            PIP,
            style,
            Recording::Live(&mut sampling),
            None,
            &route,
        );
        let sample = json!(sampling.finish(1).unwrap());
        assert_eq!(sample["leadEvents"], json!(events));
        let events = sample["leadEvents"].as_array().unwrap();
        let times = |kind: &str| {
            events
                .iter()
                .filter(|e| e["kind"] == kind)
                .map(|e| e["t"].as_u64().unwrap() as u32)
                .collect::<Vec<_>>()
        };
        let impacts: Vec<_> = ticks
            .iter()
            .zip(std::iter::once(100).chain(ticks.iter().map(|t| t.1)))
            .filter_map(|(tick, hp)| (tick.1 < hp).then_some(tick.0))
            .collect();
        assert_eq!(times("impact"), impacts);
        for event in events {
            if event["kind"] == "impact" {
                let tick = ticks.iter().find(|t| event["t"] == t.0).unwrap();
                assert_eq!(event["hp"], tick.1);
                assert_eq!(event["pose"], json!(tick.4));
            } else {
                assert!(event.get("hp").is_none());
                assert!(event.get("pose").is_none());
            }
        }
        let milestones: Vec<_> = (1..=10)
            .filter_map(|n| ticks.iter().find(|t| t.2 >= n as f32 / 10.0).map(|t| t.0))
            .collect();
        assert_eq!(times("progress"), milestones);
        let gates: Vec<_> = (1..screens)
            .filter_map(|n| ticks.iter().find(|t| t.3 == n).map(|t| t.0))
            .collect();
        assert_eq!(times("checkpoint"), gates);
        assert_eq!(
            events.len(),
            impacts.len() + milestones.len() + gates.len() + 1
        );
        let terminal = if plain.finished {
            "finish"
        } else if plain.hp == 0 {
            "loss"
        } else {
            "timeout"
        };
        assert_eq!(
            *events.last().unwrap(),
            json!({"t":plain.ms, "kind":terminal})
        );
        if style == "random" {
            assert_eq!(terminal, "timeout");
        } else if style == "gentle" {
            assert_eq!(terminal, "loss");
            assert_eq!(impacts.last(), Some(&plain.ms));
        } else {
            assert_eq!(gates.len(), 1);
            assert!(milestones.iter().any(|&t| tape["frames"]
                .as_array()
                .unwrap()
                .iter()
                .all(|frame| frame["t"] != t)));
        }
    }
}

#[test]
fn lead_events_capture_the_resolved_wall_pose_between_frames() {
    let cave = Cave::scrolling(PIP, "gentle", None, &plan(2, false));
    let mut pip = Pip::new(&cave);
    pip.x = cave.length() - RADIUS - 0.01;
    pip.y = cave.middle(pip.x);
    pip.dx = 0.2;
    pip.a = -0.2;
    let from = [pip.x, pip.y];
    pip.step(&cave, OFF);
    assert_eq!(pip.x, cave.length() - RADIUS);

    // Tick 871 lies between the frames at 7200 and 7267 ms.
    let mut trial = Trial::default();
    let mut passed = 0;
    trial.advance_route(&cave, 871, from, &pip, &mut passed);
    let mut events = Vec::new();
    events::Lead::new(&mut events).observe(&trial, passed, &pip);
    let pose = [pip.x, pip.y, pip.a].map(f64::from);
    assert_eq!(
        json!(events),
        json!([{
            "t": 7258, "kind": "impact", "hp": 30, "pose": pose
        }])
    );
    // Direct JSON must keep the same widened coordinates as the live poses.
    let wire = serde_json::to_string(&events).unwrap();
    assert!(wire.contains(&serde_json::to_string(&pose).unwrap()));
}

#[test]
fn lead_events_ignore_misses_and_count_each_gate_once_before_the_finish() {
    let cave = Cave::scrolling(PIP, "gentle", None, &plan(6, false));
    let mut pip = Pip::new(&cave);
    let mut trial = Trial::default();
    let mut passed = 0;
    let mut events = Vec::new();
    let mut lead = events::Lead::new(&mut events);
    let mut cross = |tick, index: usize, miss| {
        let (x, window) = cave.target(index);
        pip.x = x;
        pip.y = window.unwrap()[1] + if miss { 1.0 } else { 0.0 };
        trial.advance_route(&cave, tick, [x - 0.25, pip.y], &pip, &mut passed);
        lead.observe(&trial, passed, &pip);
    };
    cross(1, 0, true);
    cross(2, 1, false);
    cross(3, 5, false);
    for i in 0..5 {
        cross(12 * (i as u32 + 1), i, false);
        cross(12 * (i as u32 + 1) + 1, i, false);
    }
    cross(71, 5, true);
    cross(72, 5, false);
    lead.end(&trial);
    let events = json!(events);
    let events = events.as_array().unwrap();
    assert_eq!(events.len(), 5 + 10 + 1);
    let gates: Vec<_> = events
        .iter()
        .filter(|e| e["kind"] == "checkpoint")
        .map(|e| &e["t"])
        .collect();
    assert_eq!(json!(gates), json!([100, 200, 300, 400, 500]));
    assert!(events.iter().all(|e| e["t"].as_u64().unwrap() >= 100));
    assert_eq!(events[14], json!({"t":600, "kind":"progress"}));
    assert_eq!(events[15], json!({"t":600, "kind":"finish"}));
}

#[test]
fn lead_events_keep_last_tick_damage_separate_from_the_ending() {
    let cave = Cave::scrolling(PIP, "starter", None, &plan(6, false));
    for (hp, terminal) in [(1, "timeout"), (0, "loss")] {
        let mut pip = Pip::new(&cave);
        pip.x = cave.finish;
        pip.hp = hp;
        let mut trial = Trial::default();
        let mut passed = cave.gate_count();
        let mut events = Vec::new();
        let mut lead = events::Lead::new(&mut events);
        // Stress the bound with one-point drops, all five joins and
        // nine tenths. The last tick reaches the finish too late.
        for i in 1..100 - hp {
            trial.hp = 100 - i;
            trial.ms = u32::from(i) * 300;
            trial.progress = f32::from(i) / 100.0;
            lead.observe(&trial, usize::from(i / 17), &pip);
        }
        trial.advance_route(
            &cave,
            cave.timeout_ticks(),
            [pip.x - 0.25, pip.y],
            &pip,
            &mut passed,
        );
        lead.observe(&trial, passed, &pip);
        lead.end(&trial);
        assert_eq!(events.len(), usize::from(100 - hp) + 5 + 9 + 1);
        assert!(serde_json::to_vec(&events).unwrap().len() < 12 * 1024);
        let mut events = json!(events);
        let events = events.as_array_mut().unwrap();
        // Keep the original bound for everything except the impact triples.
        let pose = json!([pip.x, pip.y, pip.a].map(f64::from));
        for hit in events.iter_mut().filter(|e| e["kind"] == "impact") {
            assert_eq!(hit.as_object_mut().unwrap().remove("pose").unwrap(), pose);
        }
        assert!(serde_json::to_vec(events).unwrap().len() < 4096);
        assert_eq!(
            &events[events.len() - 2..],
            &[
                json!({"t":90000, "kind":"impact", "hp":hp}),
                json!({"t":90000, "kind":terminal}),
            ]
        );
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
    assert_eq!(cave.timeout_ticks(), 360 * TICKS_PER_SECOND);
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

#[test]
fn the_join_starts_a_full_screen_clock_even_one_tick_before_timeout() {
    let cave = Cave::scrolling(PIP, "starter", None, &plan(2, false));
    let mut pip = Pip::new(&cave);
    let mut trial = Trial::default();
    let mut passed = 0;
    pip.x = cave.target(0usize).0;
    trial.advance_route(&cave, 1799, [pip.x - 0.1, pip.y], &pip, &mut passed);
    assert_eq!(passed, 1);
    assert_eq!(trial.deadline, Some(3599));
    trial.advance_route(&cave, 1800, [pip.x - 0.1, pip.y], &pip, &mut passed);
    pip.x = cave.finish;
    trial.advance_route(&cave, 3599, [pip.x - 0.1, pip.y], &pip, &mut passed);
    assert!(!trial.finished);
    assert_eq!(trial.ms, 29992);
}

#[test]
fn returning_costs_once_per_cleared_checkpoint_without_resetting_the_clock() {
    let cave = Cave::scrolling(PIP, "gentle", None, &plan(3, false));
    let mut trial = Trial::default();
    let mut passed = 0;
    let mut step = |trial: &mut Trial, i: usize, tick, dx: f32, outside: bool, hp| {
        let (x, window) = cave.target(i);
        let y = window.unwrap()[1] + if outside { 0.125 } else { 0.0 };
        let mut pip = Pip::at([x + dx, y]);
        pip.hp = hp;
        trial.advance_route(&cave, tick, [x - dx, y], &pip, &mut passed);
    };
    step(&mut trial, 0, 1, -0.125, false, 100); // Missed on the way out.
    step(&mut trial, 0, 2, 0.125, false, 100);
    step(&mut trial, 0, 3, -0.125, false, 0); // A fatal step cannot score.
    step(&mut trial, 1, 4, 0.125, false, 100);
    assert_eq!(trial.backtracked, 0);
    let deadline = trial.deadline.unwrap();
    let progress = trial.progress;
    step(&mut trial, 1, 5, -0.125, false, 100);
    assert_eq!(trial.backtracked, 2);
    step(&mut trial, 1, 6, 0.125, false, 100);
    step(&mut trial, 1, 7, -0.125, false, 100);
    assert_eq!(trial.backtracked, 2);
    // Crossing beside the lit band still takes her back a section.
    step(&mut trial, 0, 8, -0.125, true, 100);
    assert_eq!(trial.backtracked, 3);
    assert_eq!(trial.progress, progress);
    assert_eq!(trial.deadline, Some(deadline));
    assert!(trial.checkpoint);
    assert_eq!(passed, 2);
    trial.gates = cave.gates(passed);
    let score = Score::for_trials(
        &[trial],
        Terms::from_values([0., 0., 1., 0., 0., 0., 0., 0.]),
        None,
    );
    assert_eq!(score.total, 199.8);
    assert_eq!(
        serde_json::to_value(score).unwrap()["terms"]["checkpoint"],
        200.
    );
}
