//! Compare a saved bot with the bot from before its training, in caves that neither has seen.
//! Everything follows from the save. Nothing here trains, scores or changes a bot.

use super::{read_pilots, Checkpoint, Session};
use crate::evolution::Caves;
use crate::game::{Recording, Trial};
use crate::score::{Earned, Score};
use crate::{flyer, Levels};
use serde::Serialize;

/// Seconds and HP are whole amounts, shares go from 0 to 1.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Measured {
    finished: bool,
    progress: f32,
    gates: usize,
    gate_count: usize,
    lost: u8,
    time: f64,
    near: f32,
    still: f32,
    up: f32,
    down: f32,
    left: f32,
    right: f32,
    jumpy: f32,
    middle: Option<f32>,
    detour: Option<f32>,
    high: Option<f32>,
    bobs: u32,
    impact: f32,
    speed: f32,
    launch: f32,
    glide: f32,
    turn: f32,
    clean: f32,
    fast: f32,
    missed: u32,
    back: u32,
}

impl Measured {
    fn of(trial: &Trial) -> Self {
        let habits = trial.habits;
        let [up, down, left, right] = habits.jets;
        let covered = habits.high + habits.low;
        let (gates, gate_count) = trial
            .gates
            .map_or((usize::from(trial.checkpoint), 1), |g| (g.passed, g.total));
        Self {
            finished: trial.finished,
            progress: trial.progress,
            gates,
            gate_count,
            lost: 100 - trial.hp,
            time: f64::from(trial.ms) / 1000.0,
            near: habits.near,
            still: habits.idle,
            up,
            down,
            left,
            right,
            jumpy: habits.jumpy,
            middle: habits.aside,
            detour: habits.detour,
            high: (covered > 0.0).then(|| habits.high / covered),
            bobs: habits.hops,
            impact: habits.impact,
            speed: habits.speed,
            launch: habits.launch,
            glide: habits.glide,
            turn: habits.turn,
            clean: habits.clean,
            fast: habits.fast,
            missed: habits.missed,
            back: habits.back,
        }
    }
}

#[derive(Serialize)]
struct Changes {
    /// The winner of the previous level, or the first champion of a bot in its first one.
    /// `none` after the first generation of a new bot, when both lists show the same one.
    from: &'static str,
    before: Vec<Measured>,
    after: Vec<Measured>,
    /// What each reward of this plan adds for the flights in `after`, as a mean per flight.
    earned: Earned,
}

impl Session {
    /// Return JSON with one measured flight per fresh cave, for the bot before
    /// this level and the bot as saved. Entry `i` of both lists is the same cave.
    pub fn measure_changes(bytes: &[u8]) -> Result<String, String> {
        let saved = Checkpoint::read(bytes)?;
        Self::compare_on(&saved, &saved.config)
    }

    /// Compare the same two champions on a remembered course without training either one.
    pub fn measure_memory(bytes: &[u8], plan: &str) -> Result<String, String> {
        let saved = Checkpoint::read(bytes)?;
        let config = crate::Config::parse(plan)?;
        if config.chassis != saved.config.chassis || config.route.is_none() {
            return Err("memory requires a route and the same body".into());
        }
        Self::compare_on(&saved, &config)
    }

    fn compare_on(saved: &Checkpoint<'_>, config: &crate::Config) -> Result<String, String> {
        let (from, before) = saved.earlier().unwrap_or(("none", saved.ranked));
        let mut levels = Levels::new();
        let mut play = flyer(config, &mut levels);
        let caves = Caves::fresh(saved.header.seed);
        let mut fly = |records| {
            let network = read_pilots(records).next().unwrap().network();
            caves.map(|seed| play(&network, seed, &config.style, Recording::None))
        };
        let [before, after] = [before, saved.ranked].map(&mut fly);
        let score = Score::for_trials(&after, config.weights, config.extras);
        serde_json::to_string(&Changes {
            from,
            before: before.iter().map(Measured::of).collect(),
            after: after.iter().map(Measured::of).collect(),
            earned: score.earned,
        })
        .map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::evolution::CHANGE_COURSES;
    use crate::game::{Gates, Habits};
    use serde_json::{json, Value};

    fn plan(generations: usize) -> Value {
        json!({
            "population":16, "generations":generations, "visible":0, "style":"gentle",
            "route":{"version":4,"seed":7,"screens":2}, "preset":"balanced"
        })
    }

    fn changes(run: &Session) -> Value {
        let saved = run.checkpoint().unwrap();
        serde_json::from_str(&Session::measure_changes(&saved).unwrap()).unwrap()
    }

    // Only the comparison flies here. Training gets a result from the network's first answer.
    fn train(run: &mut Session) {
        run.advance_with(16, |network, seed, _, record| {
            let mut inputs = [0.0; dd_neural::INPUTS];
            inputs[0] = (seed & 0xffff) as f32 / 65536.0;
            let [progress, ..] = network.step(&inputs, &mut dd_neural::State::default());
            Trial {
                progress,
                hp: 100,
                tape: record.then(|| json!({"frames":[]})),
                ..Default::default()
            }
        });
    }

    fn flights(run: &Session, pilot: &crate::Pilot) -> Value {
        let mut levels = Levels::new();
        let mut play = flyer(&run.config, &mut levels);
        let network = pilot.network();
        let flown = Caves::fresh(run.caves.seed)
            .map(|seed| Measured::of(&play(&network, seed, &run.config.style, Recording::None)));
        // Write and read them like the report, so the numbers round the same way.
        serde_json::from_str(&serde_json::to_string(flown.as_slice()).unwrap()).unwrap()
    }

    #[test]
    fn compares_the_saved_winner_with_the_pilot_that_the_level_started_from() {
        let mut run = Session::new(&plan(3).to_string(), 5).unwrap();
        train(&mut run);
        let first = run.parents[0].clone();
        let report = changes(&run);
        assert_eq!(report["from"], "none");
        assert_eq!(report["before"], report["after"]);
        train(&mut run);
        train(&mut run);
        assert!(run.parents[0] != first);
        let report = changes(&run);
        assert_eq!(report["from"], "first");
        assert_eq!(report["before"], flights(&run, &first));
        assert_eq!(report["after"], flights(&run, &run.parents[0]));

        let winner = run.parents[0].clone();
        let saved = run.checkpoint().unwrap();
        let mut plan = plan(11);
        plan["extras"] = json!({"near":1});
        let mut run = Session::continue_on(&saved, &plan.to_string(), 6).unwrap();
        // The save drops its first group after ten generations.
        for generation in 1..=11 {
            train(&mut run);
            if matches!(generation, 1 | 11) {
                let report = changes(&run);
                assert_eq!(report["from"], "previous");
                assert_eq!(report["before"], flights(&run, &winner));
                assert_eq!(report["after"], flights(&run, &run.parents[0]));
            }
        }
    }

    #[test]
    fn reports_each_measure_under_its_own_name() {
        let mut trial = Trial {
            finished: true,
            progress: 0.75,
            hp: 60,
            ms: 2500,
            gates: Some(Gates {
                passed: 3,
                total: 4,
            }),
            habits: Habits {
                jets: [1.5, 2.5, 3.5, 4.5],
                near: 5.5,
                idle: 6.5,
                jumpy: 7.5,
                hops: 8,
                missed: 9,
                back: 10,
                beyond: 11.0,
                aside: Some(12.5),
                centred: 13.5,
                detour: Some(14.5),
                high: 0.125,
                low: 0.375,
                pace: 15.5,
                ..Habits::default()
            },
            ..Default::default()
        };
        let expected = json!({
            "finished":true, "progress":0.75, "gates":3, "gateCount":4, "lost":40, "time":2.5,
            "near":5.5, "still":6.5, "up":1.5, "down":2.5, "left":3.5, "right":4.5, "jumpy":7.5,
            "impact":0.0, "speed":0.0, "launch":0.0, "glide":0.0, "turn":0.0, "clean":0.0, "fast":0.0,
            "middle":12.5, "detour":14.5, "high":0.25, "bobs":8, "missed":9, "back":10
        });
        assert_eq!(json!(Measured::of(&trial)), expected);

        // A flight that ends at once has nothing to measure for these three.
        trial.habits = Habits::default();
        let report = json!(Measured::of(&trial));
        for name in ["middle", "detour", "high"] {
            assert!(report[name].is_null());
        }
    }

    #[test]
    fn measures_flights_through_rooms_as_well() {
        let mut plan = plan(2);
        plan["style"] = json!("random");
        plan["route"] = json!({"version":5,"seed":7,"rooms":2});
        let mut run = Session::new(&plan.to_string(), 5).unwrap();
        train(&mut run);
        let first = run.parents[0].clone();
        train(&mut run);
        let report = changes(&run);
        assert_eq!(report["before"], flights(&run, &first));
        assert_eq!(report["after"], flights(&run, &run.parents[0]));
        for flight in report["after"].as_array().unwrap() {
            let sum: f64 = ["up", "down", "left", "right"]
                .iter()
                .map(|&jet| flight[jet].as_f64().unwrap())
                .sum();
            assert!(sum > 0.0 && flight["time"].as_f64().unwrap() > 0.0);
            assert!(flight["gateCount"].as_u64().unwrap() >= 1);
        }
    }

    #[test]
    fn reports_every_measure_of_a_flight_and_every_reward_of_the_plan() {
        let mut used = plan(1);
        used["extras"] = json!({"near":1, "up":-1});
        for (plan, rewards) in [(plan(1), 8), (used, 20)] {
            let mut run = Session::new(&plan.to_string(), 5).unwrap();
            train(&mut run);
            let report = changes(&run);
            let after = report["after"].as_array().unwrap();
            assert_eq!(after.len(), CHANGE_COURSES);
            let earned = report["earned"].as_object().unwrap();
            assert_eq!(earned.len(), rewards);
            let mean = |key: &str| {
                let sum: f64 = after.iter().map(|f| f[key].as_f64().unwrap()).sum();
                sum / CHANGE_COURSES as f64
            };
            let close = |name: &str, expected: f64| {
                let points = earned[name].as_f64().unwrap();
                assert!((points - expected).abs() < 0.01, "{name}: {points}");
            };
            close("progress", 500.0 * mean("progress"));
            close("damage", -0.5 * mean("lost"));
            close("time", -0.5 * mean("time"));
            if rewards == 20 {
                let near: f64 = after
                    .iter()
                    .map(|f| (8.0 * f["near"].as_f64().unwrap()).min(150.0))
                    .sum();
                close("near", -near / CHANGE_COURSES as f64);
            }
        }
    }

    #[test]
    fn flies_caves_that_no_other_part_of_the_level_uses() {
        for seed in [0, 5, u32::MAX] {
            let fresh = Caves::fresh(seed);
            let level = Caves::new(seed, 100);
            let mut all: Vec<u32> = level.training.iter().flatten().copied().collect();
            all.extend(level.validation.iter().flatten());
            all.extend(&level.test);
            all.extend(&level.exam);
            all.push(level.replay);
            assert!(fresh.iter().all(|cave| !all.contains(cave)));
            all.extend(fresh);
            let total = all.len();
            all.sort_unstable();
            all.dedup();
            assert_eq!(all.len(), total);
        }
    }
}
