//! A careful pilot that knows the way, for tests only. It proves that every
//! cave can be finished unhurt and in time with the jets that Pip has. It is
//! no help to a bot, which never sees the route, and the game never builds it.

use super::*;
use crate::game::rooms::guide::{guide, towards};
use crate::game::rooms::{geometry, Difficulty, HazardKind, Kind, MoverKind, RoomSpec, MAX_ROOMS};

/// Units per tick on a straight stretch, and through a bend.
const CRUISE: f32 = 0.13;
const CORNER: f32 = 0.04;
/// Slow down as if the jets could only do about half of what they can.
const BRAKING: f32 = 0.001;
/// Start the next stretch this far before the bend.
const EARLY: f32 = 1.0;

struct Autopilot {
    way: Vec<Point>,
    leg: usize,
}

impl Autopilot {
    fn new(level: &Level) -> Self {
        Self {
            way: guide(level).expect("a line through the cave"),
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
            let straight = ((geometry::dot(before, after) - 0.7) / 0.3).clamp(0.0, 1.0);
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
            let done = geometry::dot([pip.x - x, pip.y - y], along);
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

/// Fly both directions of every join, including repeated rooms. A card has
/// its own stamp, so repeating it doesn't require the same walls twice.
#[test]
fn tight_rooms_with_obstacles_can_be_joined_in_every_order() {
    for first in Kind::ALL {
        for second in Kind::ALL {
            let mut cards = [first, second].map(|kind| RoomSpec {
                kind,
                difficulty: Difficulty::Hard,
                hazard: HazardKind::Ice,
                mover: MoverKind::None,
                stamp: 1,
            });
            cards[1].stamp = 2;
            cards[1].hazard = HazardKind::Magma;
            let level = Level::preview(&cards, 42, PRACTICE).unwrap();
            check(&level, &format!("{first:?} to {second:?}"));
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
