//! Practice fixtures for motion v2 and generator v3. Tags are local seeds.
mod geometry;
mod scrolling;

use super::fixtures::{finish_pilot, impact_pilot, timeout_pilot, BOOM, PIP};
use super::*;
use dd_neural::PARAM_COUNT;

fn close(a: f32, b: f32) {
    assert!((a - b).abs() < 0.0001, "{a} vs {b}");
}

fn check_clearance(cave: &Cave) {
    for (floor, roof) in cave.floor[..=cave.spans]
        .windows(3)
        .zip(cave.roof[..=cave.spans].windows(3))
    {
        let bottom = floor.iter().copied().fold(0.0, f32::max);
        let top = roof.iter().copied().fold(HEIGHT, f32::min);
        assert!(floor.iter().all(|&y| y >= 0.0) && roof.iter().all(|&y| y <= HEIGHT));
        assert!(top - bottom > 2.0 * RADIUS);
    }
}

#[test]
fn ledge_arch_and_both_openings_fit_the_sprite() {
    for style in ["chamber", "gentle"] {
        for seed in [PIP, 0, 1, u32::MAX] {
            let cave = Cave::new(seed, style);
            assert!(RADIUS < cave.start && cave.start + RADIUS < 16.0);
            assert_eq!(cave.floor[..3], [cave.floor[0]; 3]);
            assert!(16.0 < cave.gate && cave.gate < cave.finish && cave.finish < LENGTH - RADIUS);
            assert!(cave.middle(cave.gate) > cave.middle(cave.start));
            check_clearance(&cave);
        }
    }
    let gentle = Cave::new(PIP, "gentle");
    assert_ne!(gentle.roof, Cave::new(PIP + 1, "gentle").roof);
    assert_ne!(gentle.gate, Cave::new(PIP + 1, "gentle").gate);
    assert!(gentle.floor[0] > Cave::new(PIP, "chamber").floor[0]);
}

#[test]
fn windows_fit_the_sprite_inside_the_final_outline_including_hazards() {
    let parts = [
        with_hazard("chimney", "hard", "ice"),
        with_hazard("drop", "hard", "magma"),
        with_hazard("slalom", "hard", "thorns"),
        with_hazard("arch", "hard", "ice"),
        with_hazard("dip", "hard", "magma"),
    ];
    for seed in (0..256_u32).map(|i| i.wrapping_mul(0x9e37_79b9)) {
        for (cave, minimum) in [
            (Cave::new(seed, "breeze"), 18.0),
            (Cave::new(seed, "chamber"), 8.5),
            (Cave::new(seed, "gentle"), 8.0),
            (Cave::planned(seed, None), 0.0),
            (Cave::planned(seed, Some(&parts)), 0.0),
        ] {
            for (x, window) in [
                (cave.gate, cave.gate_window),
                (cave.finish, cave.finish_window),
            ] {
                let [low, high] = window.unwrap();
                assert!(high - low > minimum, "seed {seed}, x {x}");
                let mid = cave.middle(x);
                let floor = mid - HEIGHT * cave.visible(x, mid, 0.0, -HEIGHT);
                let roof = mid + HEIGHT * cave.visible(x, mid, 0.0, HEIGHT);
                assert!(floor + RADIUS < low && high < roof - RADIUS);
                for y in [low, high] {
                    for wall in [&cave.floor, &cave.roof] {
                        assert!(
                            cave.touch(wall, x, y).is_none(),
                            "seed {seed}, x {x}, y {y}"
                        );
                    }
                }
            }
        }
    }
}

#[test]
fn chamber_has_room_to_lift_and_separate_high_and_low_draws_for_each_marker() {
    let fixture = Cave::new(PIP, "chamber");
    let [low, high] = fixture.gate_window.unwrap();
    close(low, 11.10322);
    close(high, 20.70868);
    let [low, high] = fixture.finish_window.unwrap();
    close(low, 9.74400);
    close(high, 20.33974);

    let mut rising = false;
    let mut falling = false;
    let mut highest_low = [0.0_f32; 2];
    let mut lowest_high = [HEIGHT; 2];
    for seed in 0..256 {
        let cave = Cave::new(seed, "chamber");
        assert_eq!(cave, Cave::new(seed, "chamber"));
        assert!(cave.gate - cave.start > 30.0);
        let [gate, finish] = [cave.gate_window.unwrap(), cave.finish_window.unwrap()];
        assert!(gate[0] > cave.floor[0] + RADIUS);
        let shift = ((finish[0] + finish[1]) - (gate[0] + gate[1])) * 0.5;
        rising |= shift > 4.0 * RADIUS;
        falling |= shift < -4.0 * RADIUS;
        for (i, [low, high]) in [gate, finish].into_iter().enumerate() {
            highest_low[i] = highest_low[i].max(low);
            lowest_high[i] = lowest_high[i].min(high);
        }
    }
    assert!(rising && falling);
    for i in 0..2 {
        assert!(highest_low[i] > lowest_high[i]);
    }
}

#[test]
fn published_windows_are_the_inclusive_crossings_and_the_only_active_target() {
    let cave = Cave::new(PIP, "chamber");
    let course = json!(cave.course());
    for (checkpoint, marker, key) in [
        (false, "gate", "gateWindow"),
        (true, "finish", "finishWindow"),
    ] {
        let (x, window) = cave.target(checkpoint);
        let [low, high] = window.unwrap();
        assert_eq!(course[marker], x);
        assert_eq!(course[key], json!([low, high]));
        let mut pip = Pip::new(&cave);
        pip.x = x - 0.25;
        pip.y = low;
        let values = pip.inputs(&cave, checkpoint, [0.0; 2]);
        assert_eq!(values.len(), 32);
        close(values[27], 0.25 / 60.0);
        close(values[28], ((low + high) * 0.5 - pip.y) / 22.0);
        for (y, pass) in [
            (f32::from_bits(low.to_bits() - 1), false),
            (low, true),
            (high, true),
            (f32::from_bits(high.to_bits() + 1), false),
        ] {
            let mut run = Trial {
                checkpoint,
                ..Default::default()
            };
            pip.x = x;
            pip.y = y;
            run.advance(&cave, 1, [x - 0.25, y], &pip);
            assert_eq!(run.checkpoint, checkpoint || pass);
            assert_eq!(run.finished, checkpoint && pass);
            assert_eq!(run.finished, run.progress == 1.0);
        }
    }
}

#[test]
fn starter_keeps_full_height_crossings_and_horizontal_progress_on_contact() {
    let cave = Cave::new(PIP, "starter");
    assert_eq!((cave.gate_window, cave.finish_window), (None, None));
    let mut pip = Pip::new(&cave);
    let mut run = Trial::default();
    assert_eq!(
        pip.inputs(&cave, false, [0.0; 2])[28],
        (cave.middle(cave.gate) - pip.y) / 22.0
    );
    pip.touching[2] = true;
    for x in [cave.start + 1.0, cave.gate, cave.finish] {
        let mid = cave.middle(x);
        let y = mid - HEIGHT * cave.visible(x, mid, 0.0, -HEIGHT) + RADIUS;
        move_to(&mut run, &cave, &mut pip, x, y);
        assert_eq!(run.progress, (x - cave.start) / (cave.finish - cave.start));
    }
    assert!(run.checkpoint && run.finished);
}

#[test]
fn curtains_neither_stop_motion_nor_block_look_lines() {
    let cave = Cave::new(PIP, "chamber");
    let mut bare = Cave::new(PIP, "chamber");
    bare.gate_window = None;
    bare.finish_window = None;
    let mut pip = Pip::new(&cave);
    pip.x = cave.gate - 0.1;
    pip.y = cave.gate_window.unwrap()[1] + 0.5;
    pip.dx = 0.25;
    let mut control = Pip { ..pip };
    assert!(pip.lines(&cave).eq(control.lines(&bare)));
    let from = [pip.x, pip.y];
    pip.step(&cave, [0.0; 2]);
    control.step(&bare, [0.0; 2]);
    assert!(pip.x > cave.gate);
    assert_eq!((pip.x, pip.y, pip.hp), (control.x, control.y, control.hp));
    let mut run = Trial::default();
    run.advance(&cave, 1, from, &pip);
    assert!(!run.checkpoint);
}

#[test]
fn look_lines_rotate_and_stop_at_the_drawn_edges() {
    let cave = Cave::new(PIP, "gentle");
    let mut pip = Pip::new(&cave);
    let initial = pip.inputs(&cave, false, [0.0; 2]);
    assert!(initial[..22].iter().all(|v| (0.0..=1.0).contains(v)));
    close(initial[8], pip.x / 20.0);
    close(initial[12], RADIUS / 20.0);
    assert_eq!(initial[22..27], [0.0, 0.0, 0.0, 1.0, 0.0]);
    close(initial[27], (cave.gate - pip.x) / 60.0);
    let [low, high] = cave.gate_window.unwrap();
    close(initial[28], ((low + high) * 0.5 - pip.y) / 22.0);
    assert_eq!(initial[29..], [0.0, 0.0, 1.0]);

    pip.a = -TAU / 4.0;
    pip.x = cave.gate;
    pip.y = cave.middle(pip.x);
    pip.hp = 42;
    let rotated = pip.inputs(&cave, true, [0.1, 0.9]);
    let floor = cave.outline(&cave.floor);
    let span = floor
        .windows(2)
        .find(|pair| pair[0][0] <= pip.x && pip.x <= pair[1][0])
        .unwrap();
    let [x0, y0] = span[0];
    let [x1, y1] = span[1];
    close(
        pip.y - rotated[0] * 20.0,
        y0 + (y1 - y0) * (pip.x - x0) / (x1 - x0),
    );
    close(rotated[27], (cave.finish - pip.x) / 60.0);
    assert_eq!(rotated[29..31], [0.1, 0.9]);
    close(rotated[31], 0.42);
}

#[test]
fn glows_turn_with_the_sprite_and_the_first_look_line() {
    let cave = Cave::new(PIP, "chamber");
    for quarter in -1..=2 {
        let mut pip = Pip::new(&cave);
        pip.y = cave.middle(pip.x);
        pip.a = quarter as f32 * TAU / 4.0;
        let (x, y, _) = pip.lines(&cave).next().unwrap();
        let mut dark = Pip { ..pip };
        dark.step(&cave, [0.0; 2]);
        pip.glow = [1.0; 2];
        pip.step(&cave, [1.0; 2]);
        let (dx, dy) = (pip.dx - dark.dx, pip.dy - dark.dy);
        // Equal glows always push perpendicular to the facing. A full
        // brightness upside-down push adds to the fall.
        close(dx * x + dy * y, 0.0);
        assert!(x * dy - y * dx > 0.0);
        assert_eq!((pip.a, pip.turn), (dark.a, 0.0));
    }
}

#[test]
fn changing_glows_turns_first_then_moves_sideways_and_coasts() {
    let cave = Cave::new(PIP, "chamber");
    for sign in [-1.0, 1.0] {
        let mut pip = Pip::new(&cave);
        pip.y = cave.middle(pip.x);
        let glows = if sign < 0.0 { [1.0, 0.0] } else { [0.0, 1.0] };
        pip.step(&cave, glows);
        assert_eq!(pip.dx, 0.0);
        assert!(pip.turn * sign > 0.0);
        for _ in 1..40 {
            pip.step(&cave, glows);
        }
        assert!(pip.dx * sign < 0.0 && pip.a * sign > 0.0);
        // Isolate drag from glow fade. Both turn and drift should decay.
        pip.glow = [0.0; 2];
        let (dx, turn, a) = (pip.dx, pip.turn, pip.a);
        pip.step(&cave, [0.0; 2]);
        assert!(0.0 < pip.turn / turn && pip.turn / turn < 1.0);
        assert!(0.0 < pip.dx / dx && pip.dx / dx < 1.0);
        assert!((pip.a - a) * sign > 0.0);
    }
}

#[test]
fn ledge_supports_rest_and_weak_shoves_until_the_glows_brighten() {
    let cave = Cave::new(PIP, "chamber");
    let mut pip = Pip::new(&cave);
    let at_rest = (pip.x, pip.y);
    for _ in 0..TIMEOUT_TICKS {
        pip.step(&cave, [0.0; 2]);
        assert_eq!((pip.x, pip.y), at_rest);
        assert_eq!((pip.dx, pip.dy, pip.turn), (0.0, 0.0, 0.0));
    }
    pip.a = -0.2;
    for _ in 0..TICKS_PER_SECOND {
        pip.step(&cave, [0.2; 2]);
        close(pip.x, at_rest.0);
        close(pip.y, at_rest.1);
        assert_eq!((pip.dx, pip.dy), (0.0, 0.0));
    }
    pip.step(&cave, [1.0; 2]);
    assert!(0.2 < pip.glow[0] && pip.glow[0] < 1.0);
    close(pip.y, at_rest.1);
    for _ in 0..20 {
        pip.step(&cave, [1.0; 2]);
    }
    assert!(pip.x > at_rest.0 && pip.y > at_rest.1);
    let glow = pip.glow[0];
    pip.step(&cave, [0.0; 2]);
    assert!(0.0 < pip.glow[0] && pip.glow[0] < glow);
    assert_eq!((pip.a, pip.hp), (-0.2, 100));
}

#[test]
fn impacts_at_both_ends_leave_the_entire_bubble_inside() {
    let cave = Cave::new(PIP, "chamber");
    for (x, dx) in [(RADIUS + 0.01, -0.4), (LENGTH - RADIUS - 0.01, 0.4)] {
        let mut pip = Pip::new(&cave);
        pip.x = x;
        pip.dx = dx;
        pip.dy = -0.3;
        let slope = if dx < 0.0 {
            0.0
        } else {
            (cave.floor[cave.spans] - cave.floor[cave.spans - 1]) / cave.spacing()
        };
        let ground = cave.middle(x) - HEIGHT * cave.visible(x, cave.middle(x), 0.0, -HEIGHT);
        pip.y = ground + RADIUS * (1.0 + slope * slope).sqrt() + 0.01;
        assert!(cave.touch(&cave.floor, pip.x, pip.y).is_none());
        pip.step(&cave, [0.0; 2]);
        assert_eq!(pip.hp, 0);
        assert!((RADIUS..=LENGTH - RADIUS).contains(&pip.x));
        assert!(pip.dx * dx <= 0.0);
        if let Some([_, _, depth]) = cave.touch(&cave.floor, pip.x, pip.y) {
            close(depth, 0.0);
        }
    }
}

#[test]
fn a_steep_notch_supports_the_bubble_on_both_faces() {
    let mut cave = Cave::new(PIP, "chamber");
    cave.floor[3..=5].copy_from_slice(&[22.0, 6.0, 22.0]);
    let mut pip = Pip::new(&cave);
    pip.x = 32.0;
    pip.y = 6.0 + RADIUS * 5.0_f32.sqrt();
    let resting_y = pip.y;
    for _ in 0..TICKS_PER_SECOND {
        pip.step(&cave, [0.0; 2]);
        close(pip.x, 32.0);
        close(pip.y, resting_y);
        close(pip.dx, 0.0);
        close(pip.dy, 0.0);
    }
    assert_eq!(pip.hp, 100);
}

#[test]
fn full_glows_keep_steps_finite_and_the_bubble_clear_of_steep_hazards() {
    let parts = [
        with_hazard("chimney", "hard", "ice"),
        with_hazard("drop", "hard", "magma"),
        with_hazard("slalom", "hard", "thorns"),
        with_hazard("arch", "hard", "ice"),
        with_hazard("dip", "hard", "magma"),
    ];
    let cave = Cave::planned(PIP, Some(&parts));
    for hazard in cave.hazards.iter().flatten() {
        for quarter in -1..=2 {
            let mut pip = Pip::new(&cave);
            pip.x = hazard.tip;
            pip.y = cave.middle(pip.x);
            pip.a = quarter as f32 * TAU / 4.0;
            for _ in 0..TICKS_PER_SECOND {
                let (x, y) = (pip.x, pip.y);
                pip.step(&cave, [1.0; 2]);
                assert!((RADIUS..=LENGTH - RADIUS).contains(&pip.x));
                assert!((pip.x - x).hypot(pip.y - y) < RADIUS);
                assert!(pip.dx.hypot(pip.dy) < RADIUS);
                assert!(pip.a.is_finite() && pip.turn.is_finite());
                for wall in [&cave.floor, &cave.roof] {
                    if let Some([_, _, depth]) = cave.touch(wall, pip.x, pip.y) {
                        close(depth, 0.0);
                    }
                }
                if pip.hp == 0 {
                    break;
                }
            }
        }
    }
}

#[test]
fn gentle_landings_and_glancing_scrapes_cost_less_than_hard_impacts() {
    let cave = Cave::new(PIP, "gentle");
    for (dx, dy, lost) in [
        (0.0, -0.02, 0),
        (0.25, -0.02, 0),
        (0.0, -0.2, 52),
        (0.25, -0.2, 52),
    ] {
        let mut pip = Pip::new(&cave);
        pip.y += 0.01;
        pip.dx = dx;
        pip.dy = dy;
        let mut airborne = Pip {
            y: cave.middle(pip.x),
            ..pip
        };
        airborne.step(&cave, [0.0; 2]);
        pip.step(&cave, [0.0; 2]);
        close(pip.y, cave.floor[0] + RADIUS);
        eprintln!(
            "landing {:.4} units/tick, {} HP lost",
            -airborne.dy,
            100 - pip.hp
        );
        assert_eq!(100 - pip.hp, lost);
        if lost > 0 {
            assert!(pip.dy > 0.0 && pip.dy < -airborne.dy);
        } else {
            assert_eq!(pip.dy, 0.0);
        }
        if dx > 0.0 {
            assert!(pip.dx > 0.0 && pip.dx < airborne.dx);
        }
    }
}

#[test]
fn both_faces_of_a_crystal_notch_are_solid() {
    let mut cave = Cave::new(PIP, "gentle");
    cave.floor[3..=5].copy_from_slice(&[11.5, 10.0, 11.5]);
    let mut pip = Pip::new(&cave);
    pip.x = 32.0;
    pip.y = 11.305;
    pip.dy = -0.16;
    pip.step(&cave, [0.0; 2]);
    let clearance = (pip.y - 10.0 - (pip.x - 32.0).abs() * 1.5 / 8.0)
        / (1.0_f32 + (1.5_f32 / 8.0).powi(2)).sqrt();
    close(clearance, RADIUS);
    // The v2 fall and drag give 0.1617 into the slope for a single 38 HP hit.
    assert_eq!(pip.hp, 62);
}

#[test]
fn repeated_contact_charges_once_until_separation() {
    let cave = Cave::new(PIP, "gentle");
    let mut pip = Pip::new(&cave);
    let hit = Some([1.0, 0.0, 0.0]);
    for _ in 0..TICKS_PER_SECOND {
        pip.dx = -0.2;
        pip.bump(0, hit);
        assert_eq!(pip.hp, 49);
    }
    pip.bump(0, None);
    pip.dx = -0.2;
    pip.bump(0, hit);
    assert_eq!(pip.hp, 0);
}

#[test]
fn one_hp_keeps_full_handling_including_backwards_motion_and_unbounded_turns() {
    let cave = Cave::new(PIP, "gentle");
    let mut full = Pip::new(&cave);
    full.x = cave.gate;
    full.y = cave.middle(full.x);
    full.a = TAU - 0.1;
    full.glow = [0.35, 0.85];
    let mut low = Pip { hp: 1, ..full };
    for tick in 1..=80 {
        for pip in [&mut full, &mut low] {
            pip.step(&cave, [0.35, 0.85]);
        }
        assert_eq!((full.x, full.y, full.a), (low.x, low.y, low.a));
        assert_eq!((full.hp, low.hp), (100, 1));
        if tick == 24 {
            // The initially rightward push takes time to reverse.
            assert!(low.x > cave.gate);
        }
    }
    assert!(low.x < cave.gate && low.y > cave.middle(cave.gate) && low.a > TAU);
}

fn move_to(run: &mut Trial, cave: &Cave, pip: &mut Pip, x: f32, y: f32) {
    let from = [pip.x, pip.y];
    let best = run.progress;
    pip.x = x;
    pip.y = y;
    run.advance(cave, 1, from, pip);
    assert!(run.progress >= best);
    assert_eq!(run.progress == 1.0, run.finished);
}

#[test]
fn misses_need_a_rightward_retry_in_order_and_each_pass_counts_once() {
    let cave = Cave::new(PIP, "chamber");
    let mut pip = Pip::new(&cave);
    let mut run = Trial::default();
    let (gate, finish) = (cave.gate, cave.finish);
    let [lo, hi] = cave.gate_window.unwrap();
    let [bottom, top] = cave.finish_window.unwrap();
    let mut go = |run: &mut Trial, x, y| move_to(run, &cave, &mut pip, x, y);

    go(&mut run, gate - 0.25, hi + 0.5);
    let missed = run.progress;
    go(&mut run, gate + 0.25, hi - 0.25); // Inside only at the end of the tick.
    go(&mut run, finish, top);
    assert!(!run.checkpoint && !run.finished);
    assert_eq!(run.progress, missed);

    go(&mut run, gate - 0.25, lo + 0.25); // Flying back through the gate.
    assert!(!run.checkpoint);
    go(&mut run, gate + 0.25, lo - 0.25); // Exactly on its lower edge midway.
    assert!(run.checkpoint && !run.finished);
    let best = run.progress;
    go(&mut run, gate - 0.25, hi);
    go(&mut run, gate, hi);
    assert_eq!(run.progress, best);

    go(&mut run, finish - 0.25, bottom - 0.25);
    let missed = run.progress;
    go(&mut run, finish + 0.25, bottom);
    go(&mut run, finish, top);
    assert!(!run.finished);
    assert_eq!(run.progress, missed);
    go(&mut run, finish - 0.25, top - 0.25);
    go(&mut run, finish + 0.25, top + 0.25);
    assert!(run.finished);
}

#[test]
fn progress_measures_approach_to_the_window_and_ignores_wall_slides() {
    let cave = Cave::new(PIP, "chamber");
    let mut pip = Pip::new(&cave);
    let mut run = Trial::default();
    let [_, high] = cave.gate_window.unwrap();
    let length = cave.finish - cave.start;
    // Three units before the gate and four too high is five units away.
    move_to(&mut run, &cave, &mut pip, cave.gate - 3.0, high + 4.0);
    close(run.progress, (cave.gate - cave.start - 5.0) / length);
    move_to(&mut run, &cave, &mut pip, cave.gate - 3.0, high);
    close(run.progress, (cave.gate - cave.start - 3.0) / length);
    let best = run.progress;
    for _ in 0..TICKS_PER_SECOND {
        move_to(&mut run, &cave, &mut pip, cave.gate - 3.0, high);
    }
    assert_eq!(run.progress, best);

    for edge in [2, 3] {
        let mut run = Trial::default();
        let mut pip = Pip::new(&cave);
        pip.touching[edge] = true;
        for x in [cave.gate, cave.finish] {
            let mid = cave.middle(x);
            let ray = if edge == 2 { -HEIGHT } else { HEIGHT };
            let y = mid + ray * cave.visible(x, mid, 0.0, ray) - ray.signum() * RADIUS;
            move_to(&mut run, &cave, &mut pip, x - 0.1, y);
            move_to(&mut run, &cave, &mut pip, x, y);
        }
        assert!(!run.checkpoint && !run.finished);
        assert_eq!(run.progress, 0.0);
    }
}

#[test]
fn crossing_only_counts_alive_before_timeout() {
    let cave = Cave::new(PIP, "chamber");
    let mut pip = Pip::new(&cave);
    pip.x = cave.finish;
    pip.y = cave.finish_window.unwrap()[0];
    for (tick, hp, success) in [
        (TIMEOUT_TICKS - 1, 0, false),
        (TIMEOUT_TICKS, 1, false),
        (TIMEOUT_TICKS - 1, 1, true),
    ] {
        pip.hp = hp;
        let mut attempt = Trial {
            checkpoint: true,
            ..Default::default()
        };
        attempt.advance(&cave, tick, [cave.finish - 0.1, pip.y], &pip);
        assert_eq!(attempt.finished, success);
        assert_eq!(attempt.progress == 1.0, success);
    }
}

#[test]
fn balanced_glows_do_not_get_free_progress_or_extra_time() {
    let result = trial(&timeout_pilot(), PIP, "gentle", true);
    assert!(!result.finished && !result.checkpoint);
    assert_eq!(
        (result.progress, result.hp, result.ms, result.spin),
        (0.0, 100, 10_000, 0.0)
    );
    let tape = result.tape.unwrap();
    let frames = tape["frames"].as_array().unwrap();
    assert_eq!(frames.len(), 151);
    assert_eq!(frames[150]["t"], result.ms);
    // Two decisions per displayed interval, with the initial state at t=0.
    for (i, factor) in [0.0, 0.75, 0.9375].into_iter().enumerate() {
        close(
            frames[i]["memory"][0].as_f64().unwrap() as f32,
            factor * 1.0_f32.tanh(),
        );
    }
}

#[test]
fn tape_includes_the_back_wall_hit_and_ends_on_the_later_lethal_impact() {
    let result = trial(&impact_pilot(), BOOM, "chamber", true);
    assert_eq!(result.hp, 0);
    assert!(!result.finished && !result.checkpoint && result.ms < 10_000);
    let tape = result.tape.unwrap();
    let (last, before) = tape["frames"].as_array().unwrap().split_last().unwrap();
    // Turning into the wall takes time. Pip survives the first hit and
    // somersaults away before taking lethal damage elsewhere in the room.
    assert!(before.iter().all(|f| f["hp"].as_u64().unwrap() > 0));
    assert!(before
        .iter()
        .any(|f| f["x"] == RADIUS && f["hp"].as_u64().unwrap() < 100));
    assert_eq!(last["hp"], 0);
    assert_eq!(last["t"], result.ms);
    assert!(last["a"].as_f64().unwrap() as f32 > TAU);
    assert!(last["x"].as_f64().unwrap() as f32 > RADIUS);
}

#[test]
fn a_network_can_finish_and_recording_is_observational() {
    let net = finish_pilot();
    for style in ["chamber", "gentle"] {
        let plain = trial(&net, PIP, style, false);
        let mut replay = trial_planned(&net, PIP, style, true, None);
        eprintln!(
            "{style} {:.3} progress, {} HP, {} ms, {:.3} turns",
            plain.progress, plain.hp, plain.ms, plain.spin
        );
        assert!(plain.finished && plain.checkpoint && plain.hp > 0);
        assert_eq!(plain.progress, 1.0);
        assert!(plain.tape.is_none());
        let tape = replay.tape.take().unwrap();
        assert_eq!(plain, replay);
        let cave = Cave::new(PIP, style);
        assert!(tape.get("hazards").is_none());
        assert_eq!(tape["roof"], json!(cave.outline(&cave.roof)));
        assert_eq!(tape["floor"], json!(cave.outline(&cave.floor)));
        let frames = tape["frames"].as_array().unwrap();
        assert_eq!(frames[0]["t"], 0);
        assert_eq!(frames[0]["x"], cave.start);
        assert_eq!(frames[0]["y"], cave.floor[0] + RADIUS);
        assert_eq!(frames[0]["a"], 0.0);
        assert_eq!(frames[0]["hp"], 100);
        assert_eq!(
            frames[0]["memory"],
            serde_json::to_value([0.0; 16]).unwrap()
        );
        assert!(frames[1]["memory"][0].as_f64().unwrap() > 0.0);
        for pair in frames.windows(2) {
            assert!(pair[0]["t"].as_u64() < pair[1]["t"].as_u64());
        }
        for (i, frame) in frames.iter().enumerate() {
            if i + 1 < frames.len() {
                assert_eq!(frame["t"], ((i * 1000 + 7) / 15) as u64);
            }
            assert_eq!(frame["memory"].as_array().unwrap().len(), 16);
            let rays = frame["rays"].as_array().unwrap();
            assert_eq!(rays.len(), 22);
            for point in rays {
                assert!((0.0..=LENGTH as f64).contains(&point[0].as_f64().unwrap()));
                assert!((0.0..=HEIGHT as f64).contains(&point[1].as_f64().unwrap()));
            }
        }
        let last = frames.last().unwrap();
        assert_eq!(last["t"], plain.ms);
        assert_eq!(last["hp"], plain.hp);
        assert!(last["x"].as_f64().unwrap() >= tape["finish"].as_f64().unwrap());
    }
}

#[test]
fn practice_fixtures_match_normal_replays_and_capture_terminal_events() {
    let report: Value = serde_json::from_str(&crate::practice_fixtures()).unwrap();
    assert_eq!(report["version"], 1);
    let fixtures = report["fixtures"].as_array().unwrap();
    assert_eq!(fixtures.len(), 3);
    let cases = [
        ("finish", PIP, "chamber", finish_pilot()),
        ("impact", BOOM, "chamber", impact_pilot()),
        ("timeout", PIP, "gentle", timeout_pilot()),
    ];
    for (fixture, (id, seed, style, network)) in fixtures.iter().zip(cases) {
        assert_eq!(fixture["id"], id);
        assert_eq!(fixture["seed"], seed);
        assert_eq!(fixture["style"], style);
        let rows = fixture["rows"].as_array().unwrap();
        let (last, earlier) = rows.split_last().unwrap();
        for (i, row) in rows.iter().enumerate() {
            assert_eq!(row["tick"], i + 1);
            assert!(row.get("memory").is_none() && row.get("rays").is_none());
            if i % DECISION_TICKS as usize != 0 {
                assert_eq!(row["choices"], rows[i - 1]["choices"]);
            }
        }
        assert!(earlier
            .iter()
            .all(|r| r["finished"] == false && r["hp"].as_u64().unwrap() > 0));

        let replay = trial(&network, seed, style, Recording::Comparison);
        assert_eq!(last["tick"], (replay.ms * TICKS_PER_SECOND + 500) / 1000);
        assert_eq!(last["hp"], replay.hp);
        assert_eq!(last["checkpoint"], replay.checkpoint);
        assert_eq!(last["finished"], replay.finished);
        assert_eq!(last["progress"].as_f64().unwrap() as f32, replay.progress);
        assert_eq!(last["spin"].as_f64().unwrap() as f32, replay.spin);
        let tape = replay.tape.unwrap();
        let choices = |r: &Value| serde_json::from_value::<[f32; 2]>(r["choices"].clone()).unwrap();
        assert_eq!(choices(&tape["frames"][0]), [0.0; 2]);
        for frame in tape["frames"].as_array().unwrap().iter().skip(1) {
            let ms = frame["t"].as_u64().unwrap();
            let tick = (ms * u64::from(TICKS_PER_SECOND) + 500) / 1000;
            let row = &rows[tick as usize - 1];
            assert_eq!(row["hp"], frame["hp"]);
            assert_eq!(choices(frame), choices(row), "{id} tick {tick}");
            for key in ["x", "y", "a"] {
                assert_eq!(
                    row[key].as_f64().unwrap() as f32,
                    frame[key].as_f64().unwrap() as f32
                );
            }
        }

        let score = &fixture["score"];
        assert_eq!(score.as_object().unwrap().len(), 2);
        assert_eq!(score["terms"].as_object().unwrap().len(), 8);
        match id {
            "finish" => {
                assert_eq!(last["tick"], 549);
                assert_eq!(last["finished"], true);
                assert!(rows.iter().all(|r| r["hp"] == 100));
                let gate = earlier
                    .iter()
                    .position(|r| r["checkpoint"] == true)
                    .unwrap();
                let x = tape["gate"].as_f64().unwrap();
                assert!(rows[gate - 1]["x"].as_f64().unwrap() < x);
                assert!(x <= rows[gate]["x"].as_f64().unwrap());
                assert!(rows[gate..].iter().all(|r| r["checkpoint"] == true));
                assert_eq!(score["terms"]["health"], 50.0);
                assert_eq!(score["terms"]["checkpoint"], 200.0);
            }
            "impact" => {
                assert!(earlier
                    .iter()
                    .any(|r| r["touching"][0] == true && r["hp"].as_u64().unwrap() < 100));
                assert_eq!(last["hp"], 0);
                assert!(last["touching"].as_array().unwrap().contains(&json!(true)));
                assert!(rows.len() < TIMEOUT_TICKS as usize);
                assert_eq!(score["terms"]["damage"], -50.0);
                assert_eq!(score["terms"]["loss"], -60.0);
            }
            "timeout" => {
                assert_eq!(last["tick"], 1200);
                assert_eq!(last["hp"], 100);
                assert_eq!(last["finished"], false);
                assert_eq!(score["total"], -5.0);
            }
            _ => unreachable!(),
        }
    }
}

fn part(shape: &str, difficulty: &str) -> CourseSection {
    CourseSection {
        shape: shape.into(),
        difficulty: difficulty.into(),
        hazard: None,
    }
}

fn with_hazard(shape: &str, difficulty: &str, hazard: &str) -> CourseSection {
    CourseSection {
        hazard: Some(hazard.into()),
        ..part(shape, difficulty)
    }
}

#[test]
fn only_custom_accepts_a_nonempty_list_of_at_most_five_known_sections() {
    let parts = vec![part("random", "random"); 6];
    for style in ["chamber", "gentle", "random"] {
        assert!(valid_course(style, None));
        assert!(!valid_course(style, Some(&[])));
        assert!(!valid_course(style, Some(&parts[..1])));
    }
    assert!(!valid_course("unknown", None));
    assert!(!valid_course("custom", None));
    for n in 0..=6 {
        assert_eq!(
            valid_course("custom", Some(&parts[..n])),
            (1..=5).contains(&n)
        );
    }
    for bad in [
        part("loop", "easy"),
        part("arch", "extreme"),
        with_hazard("arch", "easy", "unknown"),
    ] {
        assert!(!valid_course("custom", Some(&[bad])));
    }
    let entry = json!({"shape":"arch","difficulty":"easy"});
    let parsed = serde_json::from_value::<CourseSection>(entry.clone()).unwrap();
    assert_eq!(json!(parsed), entry);
    let disabled = with_hazard("arch", "easy", "none");
    assert_eq!(
        Cave::planned(PIP, Some(&[parsed])),
        Cave::planned(PIP, Some(&[disabled]))
    );
    let null = json!({"shape":"arch","difficulty":"easy","hazard":null});
    assert!(serde_json::from_value::<CourseSection>(null).is_err());
    let extra = json!({"shape":"arch","difficulty":"easy","extra":3});
    assert!(serde_json::from_value::<CourseSection>(extra).is_err());
}

#[test]
fn original_rooms_keep_their_thirteen_knots_and_v1_landmarks() {
    for (style, floor, roof) in [
        ("chamber", 8.57097, 32.78619),
        ("gentle", 18.85318, 35.068_4),
    ] {
        let cave = Cave::new(PIP, style);
        let bottom = cave.outline(&cave.floor);
        assert_eq!(bottom.len(), 13);
        assert_eq!(bottom[7][0], 56.0);
        close(bottom[7][1], floor);
        close(cave.roof[7], roof);
        close(cave.start, 6.68016);
        close(cave.gate, 54.46903);
        close(cave.finish, 87.36639);
    }
}

fn check_shape(cave: &Cave, shape: &str, x: f32, length: f32) {
    let delta = |t: f32| cave.middle(x + length * t) - cave.middle(x);
    match shape {
        "straight" => close(delta(0.5), 0.0),
        "rise" => {
            assert!(delta(0.5) > 0.0 && delta(1.0) > delta(0.5));
            return;
        }
        "dip" => assert!(delta(0.5) < -4.5),
        "arch" => assert!(delta(0.5) > 4.5),
        "slalom" => assert!(delta(0.25) > 2.0 && delta(0.75) < -2.0),
        _ => unreachable!(),
    }
    close(delta(1.0), 0.0);
}

#[test]
fn custom_order_and_shapes_survive_both_single_and_five_part_rooms() {
    let mut parts = ["straight", "rise", "dip", "arch", "slalom"].map(|shape| part(shape, "hard"));
    for section in &parts {
        let single = std::slice::from_ref(section);
        let cave = Cave::planned(PIP, Some(single));
        check_shape(&cave, &section.shape, 12.0, 80.0);
        check_clearance(&cave);
        assert_ne!(cave.floor, Cave::planned(PIP + 1, Some(single)).floor);
    }
    for _ in 0..2 {
        let cave = Cave::planned(PIP, Some(&parts));
        assert_eq!(cave, Cave::planned(PIP, Some(&parts)));
        check_clearance(&cave);
        for (i, section) in parts.iter().enumerate() {
            check_shape(&cave, &section.shape, 12.0 + 16.0 * i as f32, 16.0);
        }
        parts.reverse();
    }
}

#[test]
fn difficulty_adjusts_width_locally_and_repeated_rises_never_flatten_out() {
    let parts = ["easy", "medium", "hard", "easy", "hard"].map(|d| part("rise", d));
    let cave = Cave::planned(PIP, Some(&parts));
    check_clearance(&cave);
    for (i, minimum) in [19.0, 14.0, 9.5, 19.0, 9.5].into_iter().enumerate() {
        let mid = 5 + 4 * i;
        let gap = cave.roof[mid] - cave.floor[mid];
        assert!((minimum..=minimum + 1.0).contains(&gap));
        check_shape(&cave, "rise", 12.0 + 16.0 * i as f32, 16.0);
    }
}

#[test]
fn random_rolls_each_field_and_matches_the_same_seed_with_choices_pinned() {
    let seed = u32::from_be_bytes(*b"BELL");
    let resolved = [
        with_hazard("arch", "easy", "magma"),
        with_hazard("straight", "medium", "magma"),
        with_hazard("chimney", "hard", "thorns"),
    ];
    let partial = [
        with_hazard("random", "easy", "random"),
        with_hazard("straight", "random", "magma"),
        with_hazard("random", "random", "random"),
    ];
    let bell = Cave::planned(seed, None);
    assert_eq!(bell, Cave::planned(seed, None));
    assert_eq!(bell, Cave::planned(seed, Some(&resolved)));
    assert_eq!(bell, Cave::planned(seed, Some(&partial)));
    let next = u32::from_be_bytes(*b"CAVE");
    let five = [
        part("rise", "hard"),
        with_hazard("chimney", "easy", "thorns"),
        with_hazard("chimney", "medium", "magma"),
        with_hazard("chimney", "hard", "ice"),
        with_hazard("chimney", "medium", "magma"),
    ];
    assert_eq!(Cave::planned(next, None), Cave::planned(next, Some(&five)));
    assert_ne!(bell, Cave::planned(next, None));
}

#[test]
fn planned_tapes_draw_the_same_walls_used_by_the_game() {
    let net = Network::from_slice(&[0.0; PARAM_COUNT]).unwrap();
    let parts = [part("slalom", "medium"), part("rise", "random")];
    for (style, sections) in [("random", None), ("custom", Some(parts.as_slice()))] {
        let cave = Cave::planned(PIP, sections);
        let mut replay = trial_planned(&net, PIP, style, true, sections);
        let tape = replay.tape.take().unwrap();
        assert_eq!(replay, trial_planned(&net, PIP, style, false, sections));
        if sections.is_some() {
            assert!(tape.get("hazards").is_none());
        } else {
            let markers = tape["hazards"].as_array().unwrap();
            assert_eq!(markers.len(), 1);
            assert_eq!(markers[0]["kind"], "thorns");
            let side = markers[0]["side"].as_str().unwrap();
            assert_eq!(side, "roof");
            for (key, x, y) in [
                ("start", 72.0, 30.86844),
                ("tip", 76.0, 27.024),
                ("end", 80.0, 36.17957),
            ] {
                assert_eq!(markers[0][key], x);
                let index = (x / cave.spacing()) as usize;
                assert_eq!(tape[side][index][0], x);
                close(tape[side][index][1].as_f64().unwrap() as f32, y);
            }
        }
        assert_eq!(tape["roof"], json!(cave.outline(&cave.roof)));
        assert_eq!(tape["floor"], json!(cave.outline(&cave.floor)));
        let x = 20.0;
        let y = cave.middle(x);
        let top = tape["roof"][5][1].as_f64().unwrap() as f32;
        close(y + HEIGHT * cave.visible(x, y, 0.0, HEIGHT), top);
        assert!(cave.touch(&cave.roof, x, top - 0.5).is_some());
    }
}

#[test]
fn shafts_have_level_shelves_and_keep_every_step_after_joining() {
    for (shape, direction) in [("chimney", 1.0), ("drop", -1.0)] {
        let sections = vec![part(shape, "easy"); 5];
        let single = Cave::planned(PIP, Some(&sections[..1]));
        close(single.middle(12.0), single.middle(36.0));
        close(single.middle(68.0), single.middle(92.0));
        assert!(direction * (single.middle(92.0) - single.middle(12.0)) > 19.0);
        let joined = Cave::planned(PIP, Some(&sections));
        check_clearance(&joined);
        for i in 0..5 {
            let start = 12.0 + 16.0 * i as f32;
            assert!(direction * (joined.middle(start + 16.0) - joined.middle(start)) > 4.0);
        }
    }
}

fn check_obstacles(cave: &Cave) {
    check_clearance(cave);
    for marker in cave.hazards.iter().flatten() {
        let (wall, sign) = match (marker.kind, marker.side) {
            ("ice" | "thorns", "roof") => (&cave.roof, -1.0),
            ("magma" | "thorns", "floor") => (&cave.floor, 1.0),
            _ => panic!("unexpected obstacle {marker:?}"),
        };
        let tip = (marker.tip / cave.spacing()) as usize;
        assert_eq!(marker.start, (tip - 1) as f32 * cave.spacing());
        assert_eq!(marker.end, (tip + 1) as f32 * cave.spacing());
        assert!(sign * wall[tip] > sign * wall[tip - 1]);
        assert!(sign * wall[tip] > sign * wall[tip + 1]);
        let y = cave.middle(marker.tip);
        let distance = HEIGHT * cave.visible(marker.tip, y, 0.0, -sign * HEIGHT);
        close(y - sign * distance, wall[tip]);
        assert!(cave
            .touch(wall, marker.tip, wall[tip] + sign * 0.5)
            .is_some());
    }
}

#[test]
fn authored_obstacles_narrow_only_the_marked_wall_from_the_unadorned_outline() {
    for shape in [
        "straight", "rise", "dip", "arch", "slalom", "chimney", "drop",
    ] {
        let plain = Cave::planned(PIP, Some(&[part(shape, "hard")]));
        for kind in ["ice", "magma", "thorns"] {
            let plan = [with_hazard(shape, "hard", kind)];
            assert!(valid_course("custom", Some(&plan)));
            let cave = Cave::planned(PIP, Some(&plan));
            check_obstacles(&cave);
            let marker = cave.hazards[0].unwrap();
            assert_eq!(marker.kind, kind);
            for i in 0..=cave.spans {
                let raised = cave.floor[i] - plain.floor[i];
                let lowered = plain.roof[i] - cave.roof[i];
                if i as f32 * cave.spacing() == marker.tip {
                    if marker.side == "roof" {
                        assert!(lowered > 1.0 && raised == 0.0);
                    } else {
                        assert!(raised > 1.0 && lowered == 0.0);
                    }
                } else {
                    assert_eq!((raised, lowered), (0.0, 0.0));
                }
            }
        }
    }
}

#[test]
fn five_adjacent_hard_obstacles_stay_in_their_sections_with_room_at_the_joins() {
    let parts = [
        with_hazard("chimney", "hard", "ice"),
        with_hazard("drop", "hard", "magma"),
        with_hazard("slalom", "hard", "thorns"),
        with_hazard("arch", "hard", "ice"),
        with_hazard("dip", "hard", "magma"),
    ];
    for seed in [PIP, 0, 1, u32::MAX] {
        let cave = Cave::planned(seed, Some(&parts));
        check_obstacles(&cave);
        for (i, marker) in cave.hazards.iter().enumerate() {
            let marker = marker.unwrap();
            let start = 12.0 + i as f32 * 16.0;
            assert!(marker.start >= start && marker.end <= start + 16.0);
        }
    }
}

#[test]
fn whole_random_always_includes_a_large_height_change_and_solid_scenery() {
    for seed in 0..64 {
        let cave = Cave::planned(seed, None);
        let mut low = HEIGHT;
        let mut high: f32 = 0.0;
        for i in 0..=cave.spans {
            let mid = cave.middle(i as f32 * cave.spacing());
            low = low.min(mid);
            high = high.max(mid);
        }
        assert!(high - low >= 12.0, "seed {seed}");
        assert!(cave.hazards.iter().any(Option::is_some));
        check_obstacles(&cave);
    }
}
