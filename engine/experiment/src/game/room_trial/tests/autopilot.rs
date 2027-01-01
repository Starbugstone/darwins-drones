//! A careful pilot that knows the way, for tests only. It proves that every
//! cave can be finished unhurt and in time with the jets that Pip has. It is
//! no help to a bot, which never sees the route, and the game never builds it.

use super::*;
use crate::game::rooms::{Difficulty, HazardKind, Kind, MoverKind, RoomSpec, MAX_ROOMS};

/// Units per tick on a straight stretch, and through a bend.
const CRUISE: f32 = 0.13;
const CORNER: f32 = 0.04;
/// Slow down as if the jets could only do about half of what they can.
const BRAKING: f32 = 0.001;
/// Start the next stretch this far before the bend.
const EARLY: f32 = 1.0;

/// Direction and distance from one point to another.
fn towards(a: Point, b: Point) -> (Point, f32) {
    let d = [b[0] - a[0], b[1] - a[1]];
    let len = d[0].hypot(d[1]);
    (d.map(|v| v / len.max(1e-6)), len)
}

fn dot(a: Point, b: Point) -> f32 {
    a[0] * b[0] + a[1] * b[1]
}

struct Autopilot {
    way: Vec<Point>,
    leg: usize,
}

fn nearest(p: Point, a: Point, b: Point) -> Point {
    let d = [b[0] - a[0], b[1] - a[1]];
    let t = (dot([p[0] - a[0], p[1] - a[1]], d) / dot(d, d)).clamp(0.0, 1.0);
    [a[0] + d[0] * t, a[1] + d[1] * t]
}

fn cross(a: Point, b: Point, c: Point, d: Point) -> bool {
    let side = |a: Point, b: Point, p: Point| {
        (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0.0
    };
    side(a, b, c) != side(a, b, d) && side(c, d, a) != side(c, d, b)
}

/// The middle of the way through. A spike can reach across it, so pass each
/// one halfway between its tip and whatever stands closest across from it.
fn way(level: &Level) -> Vec<Point> {
    let route: Vec<_> = level.route.iter().map(|p| ([p.x, p.y], p.s)).collect();
    let mut way = route.clone();
    for hazard in &level.hazards {
        let [base, tip, other] = hazard.shape;
        let foot = [(base[0] + other[0]) * 0.5, (base[1] + other[1]) * 0.5];
        let (out, _) = towards(foot, tip);
        // The gap that the way goes through. It crosses this one an odd number
        // of times, and one that only hides a pocket behind the spike twice.
        let crossings = |a: Point, b: Point| {
            let legs = route.windows(2);
            legs.filter(|ends| cross(a, b, ends[0].0, ends[1].0))
                .count()
        };
        let through = crossings(foot, tip);
        let used = |p: &Point| {
            dot([p[0] - tip[0], p[1] - tip[1]], out) > 0.1
                && (through + crossings(tip, *p)) % 2 == 1
        };
        let across = level
            .walls
            .iter()
            .map(|wall| nearest(tip, wall.a, wall.b))
            .filter(used)
            .min_by(|a, b| towards(tip, *a).1.total_cmp(&towards(tip, *b).1))
            .unwrap();
        let (open, gap) = towards(tip, across);
        let clear = (gap * 0.5).min(3.0);
        let pass = [tip[0] + open[0] * clear, tip[1] + open[1] * clear];

        // The closest point of the way, in this room.
        let [west, east] = level.rooms[hazard.room].x;
        let (at, along, s) = route
            .windows(2)
            .filter(|ends| ends[0].0[0] >= west - 0.1 && ends[1].0[0] <= east + 0.1)
            .map(|ends| {
                let at = nearest(pass, ends[0].0, ends[1].0);
                let along = towards(ends[0].0, ends[1].0).0;
                (at, along, ends[0].1 + towards(ends[0].0, at).1.max(0.0))
            })
            .min_by(|a, b| towards(pass, a.0).1.total_cmp(&towards(pass, b.0).1))
            .unwrap();
        if through == 0 && towards(nearest(at, foot, tip), at).1 >= clear {
            continue;
        }
        let mut past = [-open[1], open[0]];
        if dot(past, along) < 0.0 {
            past = past.map(|v| -v);
        }
        let aside = |t: f32| [pass[0] + past[0] * t, pass[1] + past[1] * t];
        let mut detour = vec![(aside(-2.5), s - 2.5), (aside(2.5), s + 2.5)];
        for far in [s - 14.0, s + 14.0] {
            let bend = |&(_, at): &(Point, f32)| (far.min(s)..far.max(s)).contains(&at);
            if !way.iter().any(bend) {
                let i = route.iter().rposition(|p| p.1 < far).unwrap();
                let (from, to) = (route[i], route[i + 1]);
                let (along, _) = towards(from.0, to.0);
                let t = far - from.1;
                detour.push(([from.0[0] + along[0] * t, from.0[1] + along[1] * t], far));
            }
        }
        // Skip a bend next to the spike, and one that passing it already cut.
        way.retain(|&([x, y], at)| {
            let onward = dot([x - pass[0], y - pass[1]], past) * (at - s) > 0.0;
            (at - s).abs() > if onward { 3.5 } else { 10.0 }
        });
        way.extend(detour);
        way.sort_by(|a, b| a.1.total_cmp(&b.1));
    }
    way.into_iter().map(|p| p.0).collect()
}

impl Autopilot {
    fn new(level: &Level) -> Self {
        Self {
            way: way(level),
            leg: 1,
        }
    }

    /// Fast enough to be on time, slow enough for the sharpest bend ahead.
    fn speed(&self, to_bend: f32) -> f32 {
        let mut speed = CRUISE;
        let mut far = to_bend;
        for bend in self.way[self.leg - 1..].windows(3) {
            let (before, _) = towards(bend[0], bend[1]);
            let (after, len) = towards(bend[1], bend[2]);
            let straight = ((dot(before, after) - 0.7) / 0.3).clamp(0.0, 1.0);
            let through = CORNER + (CRUISE - CORNER) * straight * straight;
            let left = (far - 1.5).max(0.0);
            speed = speed.min((through * through + 2.0 * BRAKING * left).sqrt());
            far += len;
        }
        speed
    }

    fn choices(&mut self, pip: &Pip) -> Jets {
        let (along, done, len) = loop {
            let (along, len) = towards(self.way[self.leg - 1], self.way[self.leg]);
            let [x, y] = self.way[self.leg - 1];
            let done = dot([pip.x - x, pip.y - y], along);
            if done <= len - EARLY || self.leg + 1 == self.way.len() {
                break (along, done, len);
            }
            self.leg += 1;
        };
        let speed = self.speed(len - done);
        let from = self.way[self.leg - 1];
        let push = |axis: usize, now: f32, at: f32| {
            let off = at - from[axis] - along[axis] * done;
            20.0 * (along[axis] * speed - 0.04 * off - now)
        };
        let (right, up) = (push(0, pip.dx, pip.x), push(1, pip.dy, pip.y));
        // A jet starts past one half and reaches full power at one.
        [up, -up, -right, right].map(|power| 0.5 + 0.5 * power.clamp(0.0, 1.0))
    }
}

/// Fly there. The result is the trial and the share of the time it took.
fn guided(level: &Level) -> (Trial, f32) {
    let mut pilot = Autopilot::new(level);
    let mut pip = Pip::at(level.start);
    let mut movers = [false; OFFICIAL_ROOMS];
    let mut trial = Trial::default();
    let mut leg = Leg::at(level, 0);
    let mut watch = Watch::default();
    let mut choices = Jets::default();
    let mut tick = 0;
    while tick < level.time_ticks && !trial.finished && pip.hp > 0 {
        if tick % DECISION_TICKS == 0 {
            let along = leg.project(level, [pip.x, pip.y]);
            watch.look(level, &pip, leg.passed, along, &[]);
            choices = pilot.choices(&pip);
        }
        let from = [pip.x, pip.y];
        pip.step_level(level, tick, choices, &mut movers);
        tick += 1;
        let opening = leg.passed;
        leg.advance(level, &mut trial, tick, from, &pip, false);
        if leg.passed != opening || trial.finished {
            watch.pass(level, from, &pip, opening);
        }
    }
    trial.hp = pip.hp;
    let along = leg.project(level, [pip.x, pip.y]);
    trial.habits = watch.end(level, &pip, leg.passed, along, &trial);
    (trial, tick as f32 / level.time_ticks as f32)
}

/// Unhurt, and with a tenth of the time to spare.
fn check(level: &Level, name: &str) {
    let (trial, share) = guided(level);
    assert!(trial.finished, "{name}: stopped at {}", trial.progress);
    assert_eq!(trial.hp, 100, "{name}");
    assert!(share < 0.9, "{name}: took {share} of the time");
    // She followed the whole way, close to the middle and without a detour.
    let habits = trial.habits;
    assert_eq!((habits.missed, habits.back), (0, 0), "{name}");
    let covered = habits.high + habits.low;
    assert!((0.9..1.01).contains(&covered), "{name}: covered {covered}");
    let [aside, detour] = [habits.aside, habits.detour].map(Option::unwrap);
    assert!(aside < 1.0, "{name}: {aside} aside");
    assert!(detour < 0.1, "{name}: a detour of {detour}");
}

#[test]
fn every_kind_of_room_can_be_finished_unhurt_and_in_time() {
    for kind in Kind::ALL {
        for difficulty in [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard] {
            for hazard in [
                HazardKind::None,
                HazardKind::Ice,
                HazardKind::Thorns,
                HazardKind::Magma,
            ] {
                for stamp in 1..=8 {
                    let room = RoomSpec {
                        kind,
                        difficulty,
                        hazard,
                        mover: MoverKind::None,
                        stamp,
                    };
                    let level = Level::preview(&[room], 42, PRACTICE + stamp).unwrap();
                    check(&level, &format!("{room:?}"));
                }
            }
        }
    }
}

/// Through every gate, with the walls that the file gives. She still needs the way from the generator.
#[test]
fn a_challenge_cave_from_a_file_can_be_finished_unhurt_and_in_time() {
    for seed in 1..=6 {
        let level = Level::twelve_rooms(seed, false);
        let again = Level {
            route: level.route.clone(),
            ..Level::read(&level.write()).unwrap()
        };
        check(&again, &format!("twelve rooms, seed {seed}"));
    }
}

#[test]
fn every_drawn_cave_can_be_finished_unhurt_and_in_time() {
    for rooms in 2..=MAX_ROOMS {
        for seed in 1..=12 {
            let plan = json!({"version":5,"seed":seed,"rooms":rooms});
            let plan = PlanRoute::read_rooms(plan).unwrap();
            let level = Level::build("random", &plan, PRACTICE + seed);
            check(&level, &format!("{rooms} rooms, seed {seed}"));
        }
    }
}
