use super::super::fixtures::{finish_pilot, recount};
use super::super::{trial_route, PlanRoute, Recording, Route};
use super::*;
use serde_json::json;

const FAR: [f32; 16] = [1.0; 16];
const NONE: Jets = [0.0; 4];

fn plan(screens: usize) -> Route {
    let route = json!({"version":4, "seed":7, "screens":screens});
    let route: PlanRoute = serde_json::from_value(route).unwrap();
    route.as_screens().unwrap().clone()
}

fn cave() -> Cave {
    Cave::scrolling(42, "gentle", None, &plan(2))
}

fn close(a: f32, b: f32) {
    assert!((a - b).abs() < 0.001, "{a} is not {b}");
}

/// Follow a hand-made path with one look per point, and score it as the game does.
fn follow(cave: &Cave, points: &[[f32; 2]]) -> (Habits, usize) {
    let mut watch = Watch::default();
    let mut pip = Pip::new(cave);
    let mut trial = Trial::default();
    let mut passed = 0;
    [pip.x, pip.y] = points[0];
    watch.look(cave, &pip, passed, pip.x, &FAR);
    for (i, &[x, y]) in points.iter().enumerate().skip(1) {
        let from = [pip.x, pip.y];
        [pip.x, pip.y] = [x, y];
        let opening = passed;
        trial.advance_route(cave, i as u32, from, &pip, &mut passed);
        if passed != opening || trial.finished {
            watch.pass(cave, from, &pip, opening);
        }
        if trial.finished {
            break;
        }
        watch.look(cave, &pip, passed, pip.x, &FAR);
    }
    let habits = watch.end(cave, &pip, passed, pip.x, &trial);
    (habits, passed)
}

#[test]
fn adds_up_seconds_near_a_wall_without_moving_and_per_jet() {
    let cave = cave();
    let mut watch = Watch::default();
    let mut pip = Pip::new(&cave);
    pip.jets = [1.0, 0.5, 0.0, 0.25];
    let mut touching = FAR;
    touching[12] = 2.2 / 20.0;
    let mut clear = FAR;
    clear[12] = 2.3 / 20.0;
    for i in 0..61 {
        // She rests for a second and then drifts just fast enough for another.
        if i > 30 {
            pip.x += 0.041;
        }
        let near = if i < 15 { &touching } else { &clear };
        watch.look(&cave, &pip, 0, pip.x, near);
    }
    let habits = watch.end(&cave, &pip, 0, pip.x, &Trial::default());
    close(habits.idle, 1.0);
    close(habits.near, 0.5);
    for (seconds, power) in habits.jets.into_iter().zip(pip.jets) {
        close(seconds, power * 61.0 / 30.0);
    }
}

#[test]
fn counts_a_change_of_power_only_beyond_the_choice_that_starts_a_jet() {
    let mut watch = Watch::default();
    watch.choose(NONE, [0.5, 0.2, 0.0, 0.4]);
    assert_eq!(watch.seen.jumpy, 0.0);
    watch.choose(NONE, [1.0, 0.75, 0.0, 0.0]);
    close(watch.seen.jumpy, 1.5);
    watch.choose([1.0, 0.75, 0.0, 0.0], [1.0, 0.75, 0.0, 0.0]);
    close(watch.seen.jumpy, 1.5);
    watch.choose([1.0, 0.75, 0.0, 0.0], NONE);
    close(watch.seen.jumpy, 3.0);
}

#[test]
fn a_hop_rises_and_falls_by_a_whole_unit() {
    let cave = cave();
    for (swing, hops) in [(0.9, 0), (1.1, 6), (4.0, 6)] {
        let mut points = Vec::new();
        for _ in 0..6 {
            points.extend([
                [12.0, 20.0],
                [12.0, 20.0 + swing / 2.0],
                [12.0, 20.0 + swing],
            ]);
        }
        points.push([12.0, 20.0]);
        assert_eq!(follow(&cave, &points).0.hops, hops, "{swing}");
    }
    // A climb and a dive alone are no hop. A climb with a dive after it is one.
    assert_eq!(follow(&cave, &[[12.0, 10.0], [12.0, 20.0]]).0.hops, 0);
    assert_eq!(follow(&cave, &[[12.0, 20.0], [12.0, 10.0]]).0.hops, 0);
    assert_eq!(
        follow(&cave, &[[12.0, 10.0], [12.0, 20.0], [12.0, 12.0]])
            .0
            .hops,
        1
    );
}

#[test]
fn measures_the_middle_of_each_opening_she_crosses() {
    let cave = cave();
    let [[low, high], [last_low, last_high]] =
        [cave.gate_window, cave.finish_window].map(Option::unwrap);
    let (half, middle) = ((high - low) * 0.5, (high + low) * 0.5);
    let before = |y| [[cave.gate - 0.5, y], [cave.gate + 0.5, y]];

    let (missed_all, _) = follow(&cave, &[[12.0, middle], [30.0, middle]]);
    assert_eq!((missed_all.aside, missed_all.centred), (None, 0.0));
    let (centred, passed) = follow(&cave, &before(middle));
    assert_eq!(passed, 1);
    close(centred.aside.unwrap(), 0.0);
    // The other opening is the finish, so one perfect gate is half of it all.
    close(centred.centred, 0.5);
    let (halfway, _) = follow(&cave, &before(middle + half * 0.5));
    close(halfway.aside.unwrap(), half * 0.5 / 2.5);
    close(halfway.centred, 0.25);

    let mut both = before(middle).to_vec();
    let end = (last_low + last_high) * 0.5;
    both.extend([[cave.finish - 0.5, end], [cave.finish + 0.5, end]]);
    let (perfect, _) = follow(&cave, &both);
    close(perfect.centred, 1.0);
    close(perfect.aside.unwrap(), 0.0);
}

#[test]
fn follows_a_missed_opening_until_she_comes_back() {
    let cave = cave();
    let [low, high] = cave.gate_window.unwrap();
    let (middle, above, gate) = ((low + high) * 0.5, high + 0.5, cave.gate);
    let mut points = vec![
        [gate - 1.0, above],
        [gate + 1.0, above],
        [gate + 9.0, above],
    ];
    let (lost, passed) = follow(&cave, &points);
    assert_eq!((passed, lost.missed, lost.back), (0, 1, 0));
    close(lost.beyond, 9.0);
    // Beyond the opening nothing counts as covered.
    let way = cave.finish - cave.start;
    close((lost.high + lost.low) * way, 0.0);

    // However often she flies past the same gate, it's one gate.
    for _ in 0..5 {
        points.extend([[gate - 1.0, above], [gate + 1.0, above]]);
    }
    let (circling, passed) = follow(&cave, &points);
    assert_eq!((passed, circling.missed, circling.back), (0, 1, 0));

    points.push([gate - 1.0, middle]);
    let (returned, passed) = follow(&cave, &points);
    assert_eq!(
        (passed, returned.missed, returned.back, returned.beyond),
        (0, 0, 0, 0.0)
    );
    points.extend([[gate + 1.0, middle], [gate + 5.0, middle]]);
    let (repaired, passed) = follow(&cave, &points);
    assert_eq!(
        (passed, repaired.missed, repaired.back, repaired.beyond),
        (1, 0, 1, 0.0)
    );
    close(repaired.aside.unwrap(), 0.0);
}

#[test]
fn counts_every_opening_behind_her_that_she_never_passed() {
    let cave = Cave::scrolling(42, "gentle", None, &plan(6));
    let openings = cave.gate_count() + 1;
    let at = |opening: usize, beyond: f32| {
        let (x, window) = cave.target(opening);
        let [low, high] = window.unwrap();
        [x + beyond, (low + high) * 0.5]
    };
    // Above the first gate, and on past the next ones without it.
    let [_, high] = cave.target(0usize).1.unwrap();
    let mut points = vec![[cave.start, high + 0.5]];
    for missed in 1..openings {
        points.push([cave.target(missed - 1).0 + 1.0, high + 0.5]);
        let (lost, passed) = follow(&cave, &points);
        assert_eq!((passed, lost.missed, lost.back), (0, missed as u32, 0));
    }
    // Back to the start, and then through all of them.
    let mut home = points.clone();
    home.push([cave.start, high + 0.5]);
    assert_eq!(follow(&cave, &home).0.missed, 0);
    for i in 0..openings - 1 {
        home.extend([at(i, -1.0), at(i, 1.0)]);
        let (found, passed) = follow(&cave, &home);
        assert_eq!((passed, found.missed), (i + 1, 0));
        assert_eq!(found.back, i as u32 + 1);
    }
}

#[test]
fn compares_her_way_with_the_way_she_got_ahead() {
    let cave = cave();
    let [low, high] = cave.gate_window.unwrap();
    let middle = (low + high) * 0.5;
    let start = cave.start;
    let (straight, _) = follow(&cave, &[[start, middle], [start + 25.0, middle]]);
    close(straight.detour.unwrap(), 0.0);
    // Ten units back and ten forth again are 20 more than the 25 ahead.
    let detour = [
        [start, middle],
        [start + 15.0, middle],
        [start + 5.0, middle],
        [start + 25.0, middle],
    ];
    close(follow(&cave, &detour).0.detour.unwrap(), 0.8);
    // Right after the start the comparison uses a fixed length instead.
    let early = [[start, middle], [start + 4.0, middle], [start, middle]];
    close(follow(&cave, &early).0.detour.unwrap(), 4.0 / 20.0);
    assert_eq!(
        follow(&cave, &[[start, middle], [start - 1.0, middle]])
            .0
            .detour,
        None
    );
}

#[test]
fn only_new_ground_counts_as_the_upper_or_lower_half() {
    let cave = cave();
    let at = |x: f32, up: f32| [x, cave.middle(x) + up];
    let points = [
        at(12.0, 1.0),
        at(20.0, 1.0),
        // Turning back and waiting up there earns nothing.
        at(14.0, 2.0),
        at(20.0, 2.0),
        at(20.0, 2.0),
        at(24.0, -1.0),
    ];
    let (habits, _) = follow(&cave, &points);
    let way = cave.finish - cave.start;
    close(habits.high * way, 8.0);
    close(habits.low * way, 4.0);
}

#[test]
fn spreads_habits_over_the_flight_time_of_longer_courses() {
    for (screens, pace) in [(2, 1.0), (3, 2.0 / 3.0), (4, 0.5), (6, 1.0 / 3.0)] {
        let cave = Cave::scrolling(42, "gentle", None, &plan(screens));
        close(follow(&cave, &[[12.0, 20.0], [13.0, 20.0]]).0.pace, pace);
    }
}

#[test]
fn a_real_flight_counts_what_the_pilot_saw_and_chose() {
    let route = plan(2);
    let network = finish_pilot();
    for seed in [2, 10] {
        recount(|record| trial_route(&network, seed, "gentle", record, None, &route));
    }
}

#[test]
fn a_real_flight_agrees_with_its_own_recording() {
    let network = finish_pilot();
    let route = plan(2);
    let plain = trial_route(&network, 9, "starter", Recording::None, None, &route);
    let mut shown = trial_route(&network, 9, "starter", Recording::Comparison, None, &route);
    let tape = shown.tape.take().unwrap();
    assert_eq!(plain, shown);

    let frames = tape["frames"].as_array().unwrap();
    let value = |v: &serde_json::Value| v.as_f64().unwrap() as f32;
    let seconds = plain.ms as f32 / 1000.0;
    for jet in 0..4 {
        let mean = frames.iter().map(|f| value(&f["jets"][jet])).sum::<f32>() / frames.len() as f32;
        let used = plain.habits.jets[jet];
        assert!(
            (used - mean * seconds).abs() < 0.1,
            "jet {jet}: {used} and {mean}"
        );
    }
    let path: f32 = frames
        .windows(2)
        .map(|f| {
            let [dx, dy] = ["x", "y"].map(|k| value(&f[1][k]) - value(&f[0][k]));
            (dx * dx + dy * dy).sqrt()
        })
        .sum();
    let ahead = plain.progress * value(&tape["finish"]) - plain.progress * value(&frames[0]["x"]);
    let detour = (path - ahead).max(0.0) / ahead.max(20.0);
    let measured = plain.habits.detour.unwrap();
    assert!((measured - detour).abs() < 0.05, "{measured} and {detour}");
}
