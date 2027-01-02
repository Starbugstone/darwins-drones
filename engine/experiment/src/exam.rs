//! The final exam. Three caves decide each generation, and that leaves much to
//! luck. So after the last one, the best pilots all fly the same fresh caves,
//! and the best of them becomes the champion that the save keeps.

use serde::Serialize;

use crate::evaluation::Validation;
use crate::evolution::{Pilot, EXAM_COURSES};
use crate::game::Trial;
use crate::score::{Extras, Score, Terms};

pub(super) const CANDIDATES: usize = 16;

#[derive(Serialize)]
pub(super) struct Report {
    pilots: usize,
    caves: usize,
    flown: usize,
    /// How many of these caves the winner finished. Only the last report has it.
    #[serde(skip_serializing_if = "Option::is_none")]
    finishes: Option<usize>,
}

struct Leader {
    rank: usize,
    total: f64,
    finishes: usize,
}

/// An exam that isn't over yet. The ranking stays as training left it until
/// the end, so a save taken before that keeps the champion of the last generation.
#[derive(Default)]
pub(super) struct Exam {
    /// What the last generation reported. A new champion flies these caves too.
    pub validation: Option<Validation>,
    flown: usize,
    leader: Option<Leader>,
}

impl Exam {
    pub fn new(validation: Option<Validation>) -> Self {
        Self {
            validation,
            ..Default::default()
        }
    }

    /// The rank of the pilot who flies next, starting with the champion.
    pub fn next(&self) -> usize {
        self.flown
    }

    /// Add the next pilot's flights. The player's own rewards decide here too.
    /// A tie keeps the pilot who did better in training.
    pub fn add(&mut self, trials: &[Trial; EXAM_COURSES], weights: Terms, extras: Option<Extras>) {
        let total = Score::for_trials(trials, weights, extras).total;
        if self.leader.as_ref().is_none_or(|l| total > l.total) {
            self.leader = Some(Leader {
                rank: self.flown,
                total,
                finishes: trials.iter().filter(|t| t.finished).count(),
            });
        }
        self.flown += 1;
    }

    pub fn over(&self) -> bool {
        self.flown == CANDIDATES
    }

    pub fn report(&self) -> Report {
        let winner = self.leader.as_ref().filter(|_| self.over());
        Report {
            pilots: CANDIDATES,
            caves: EXAM_COURSES,
            flown: self.flown,
            finishes: winner.map(|l| l.finishes),
        }
    }

    /// Move the winner to the front of the ranking. Everyone she passes drops
    /// one place. Returns false if the champion of the last generation won.
    pub fn crown(&self, ranked: &mut [Pilot]) -> bool {
        let rank = self.leader.as_ref().map_or(0, |l| l.rank);
        ranked[..=rank].rotate_right(1);
        rank > 0
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::evolution::{Caves, Random};
    use crate::game::Recording;
    use crate::score::Outcomes;
    use crate::{flyer, Config, Levels, Session};
    use dd_neural::{Network, State, INPUTS};
    use serde_json::{json, Value};

    fn plan(population: usize, generations: usize, weights: Value) -> String {
        json!({
            "population":population, "generations":generations, "visible":0, "style":"chamber",
            "preset":"balanced", "weights":weights, "route":{"version":4,"seed":77,"screens":2}
        })
        .to_string()
    }

    // The result depends on the pilot and on the cave, so a wrong one of either shows.
    fn play(network: &Network, seed: u32, _: &str, record: bool) -> Trial {
        let mut inputs = [0.0; INPUTS];
        inputs[0] = (seed & 0xffff) as f32 / 65536.0;
        inputs[1] = (seed >> 28) as f32 / 8.0;
        let [progress, health] = network
            .step(&inputs, &mut State::default())
            .map(|v| (v + 1.0) * 0.5);
        Trial {
            finished: progress > 0.5,
            progress,
            hp: (health * 100.0) as u8,
            ms: 4000,
            tape: record.then(|| json!({"frames":[{"x":progress}]})),
            ..Default::default()
        }
    }

    fn step(run: &mut Session, count: u32) -> Value {
        serde_json::from_str(&run.advance_with(count, play)).unwrap()
    }

    /// Train to the end of the last generation, with the exam still ahead.
    fn train(run: &mut Session) -> Value {
        loop {
            let reply = step(run, 7);
            if reply["done"] == true {
                return reply;
            }
        }
    }

    fn examine(run: &mut Session) -> Value {
        for _ in 1..CANDIDATES {
            step(run, 7);
        }
        step(run, 7)
    }

    #[test]
    fn the_best_of_sixteen_becomes_the_champion_and_a_save_before_that_keeps_the_old_one() {
        // These rewards want something else than the usual ones, so a mix-up shows.
        let weights = json!({"health":-3, "progress":2});
        let mut run = Session::new(&plan(40, 3, weights), 13).unwrap();
        let done = train(&mut run);
        assert_eq!(done["exam"], json!({"pilots":16, "caves":16, "flown":0}));
        assert!(done.get("comparison").is_some());
        let ranked = run.parents.clone();
        let before = run.checkpoint().unwrap();

        // The same result, worked out pilot by pilot.
        let best = |weights: Terms| {
            let totals: Vec<f64> = ranked[..16]
                .iter()
                .map(|pilot| {
                    let network = pilot.network();
                    let trials = run.caves.exam.map(|seed| play(&network, seed, "", false));
                    Score::for_trials(&trials, weights, None).total
                })
                .collect();
            let best = totals.iter().copied().fold(f64::MIN, f64::max);
            totals.iter().position(|&total| total == best).unwrap()
        };
        let winner = best(run.config.weights);
        assert_ne!(winner, best(Terms::default()));
        assert!(winner > 0, "this seed must have a new champion");
        let finishes = (run.caves.exam.iter())
            .filter(|&&seed| play(&ranked[winner].network(), seed, "", false).finished)
            .count();

        for flown in 1..16 {
            let reply = step(&mut run, 1);
            assert_eq!(
                reply,
                json!({
                    "generation":3, "evaluated":0, "population":40, "done":true,
                    "exam":{"pilots":16, "caves":16, "flown":flown}
                })
            );
            assert!(run.checkpoint().unwrap() == before);
        }
        let last = step(&mut run, 1);
        assert_eq!(
            last["exam"],
            json!({"pilots":16, "caves":16, "flown":16, "finishes":finishes})
        );
        let [old, new] = [&done, &last].map(|reply| &reply["comparison"]);
        assert_eq!(old["early"], new["early"]);
        assert_eq!(old["seed"], new["seed"]);
        assert_ne!(old["latest"], new["latest"]);

        // Only the winner moves. Everyone else keeps their order.
        assert!(run.parents[0] == ranked[winner]);
        let mut rest = ranked.clone();
        rest.remove(winner);
        assert!(run.parents[1..] == rest);
        let after = run.checkpoint().unwrap();
        assert!(after != before && after.len() == before.len());

        // Neither save takes the exam again.
        for saved in [&before, &after] {
            let mut restored = Session::resume(saved).unwrap();
            assert!(step(&mut restored, 7).get("exam").is_none());
            assert!(restored.checkpoint().unwrap() == *saved);
        }
    }

    #[test]
    fn stops_hidden_pilots_and_other_steps_lead_to_the_same_champion() {
        let config = plan(16, 3, json!({}));
        let mut whole = Session::new(&config, 5).unwrap();
        train(&mut whole);
        let result = examine(&mut whole);
        let saved = whole.checkpoint().unwrap();
        for stop in [1, 2] {
            let mut run = Session::new(&config, 5).unwrap();
            while run.generation < stop {
                run.advance_with(5, play);
            }
            let mut run = Session::resume(&run.checkpoint().unwrap()).unwrap();
            while run.exam.is_none() {
                run.advance_with(16, play);
            }
            let mut last = Value::Null;
            for flown in 0..CANDIDATES {
                last = step(&mut run, [1, 16, u32::MAX][flown % 3]);
                // Asking for the counters flies nobody.
                assert!(run.advance(0) == run.advance(0));
            }
            assert_eq!(last, result);
            assert!(run.checkpoint().unwrap() == saved);
        }
    }

    #[test]
    fn the_next_level_starts_from_the_winner() {
        let config = plan(40, 3, json!({}));
        let mut run = Session::new(&config, 5).unwrap();
        train(&mut run);
        let old = run.parents[0].clone();
        examine(&mut run);
        let winner = run.parents[0].clone();
        assert!(winner != old);
        let mut next = Session::continue_on(&run.checkpoint().unwrap(), &config, 6).unwrap();
        assert!(next.prior.as_ref() == Some(&winner));
        step(&mut next, 2);
        // She flies on unchanged, and so does the champion she passed.
        assert!(next.current[0].pilot == winner);
        assert!(next.current[1].pilot == old);
    }

    #[test]
    fn the_players_rewards_decide_and_a_tie_keeps_the_better_training_rank() {
        let trial = |finished, hp| Trial {
            finished,
            progress: 1.0,
            hp,
            ..Default::default()
        };
        let fast: [Trial; EXAM_COURSES] = std::array::from_fn(|i| trial(i < 12, 10));
        let careful: [Trial; EXAM_COURSES] = std::array::from_fn(|i| trial(i < 11, 100));
        let winner = |weights: Value| {
            let weights: Terms = serde_json::from_value(weights).unwrap();
            let mut exam = Exam::default();
            for trials in [&careful, &fast, &careful, &fast] {
                exam.add(trials, weights, None);
            }
            let leader = exam.leader.unwrap();
            (leader.rank, leader.finishes)
        };
        assert_eq!(winner(json!({"finish":3, "damage":0, "health":0})), (1, 12));
        assert_eq!(winner(json!({"finish":0, "damage":3})), (0, 11));
    }

    /// Let the exam choose with and without the rewards for how she flies. A reload between
    /// its two saves finds the old champion and a complete level, and both saves go on.
    fn check_extras(
        mut course: Value,
        seed: u32,
        mut fly: impl FnMut(&Network, u32, &str, bool) -> Trial,
    ) {
        let plain = course.to_string();
        course["extras"] = json!({"jumpy":3, "up":-3, "height":2});
        let mut run = Session::new(&course.to_string(), seed).unwrap();
        while run.exam.is_none() {
            run.advance_with(16, &mut fly);
        }
        let before = run.checkpoint().unwrap();
        let ranked = run.parents.clone();
        let mut flights = Vec::new();
        for _ in 0..CANDIDATES {
            run.advance_with(1, |network, cave, style, record| {
                let trial = fly(network, cave, style, record);
                flights.push(Trial {
                    tape: None,
                    ..trial
                });
                trial
            });
        }
        let best = |extras| {
            let totals: Vec<f64> = (flights.chunks_exact(EXAM_COURSES).take(CANDIDATES))
                .map(|trials| {
                    let trials = trials.try_into().unwrap();
                    Score::for_trials::<EXAM_COURSES>(trials, run.config.weights, extras).total
                })
                .collect();
            let best = totals.iter().copied().fold(f64::MIN, f64::max);
            totals.iter().position(|&total| total == best).unwrap()
        };
        let winner = best(run.config.extras);
        assert!(winner > 0, "this seed must have a new champion");
        assert_ne!(winner, best(None));
        assert!(run.parents[0] == ranked[winner]);

        let after = run.checkpoint().unwrap();
        for (saved, champion) in [(&before, &ranked[0]), (&after, &ranked[winner])] {
            let mut again = Session::resume(saved).unwrap();
            again.advance(1);
            assert!(again.exam.is_none() && again.checkpoint().unwrap() == *saved);
            assert!(again.config.extras == run.config.extras);
            for next in [&course.to_string(), &plain] {
                let next = Session::continue_on(saved, next, 6).unwrap();
                assert!(next.prior.as_ref() == Some(champion));
            }
        }
    }

    #[test]
    fn rewards_for_how_she_flies_pick_the_winner_on_screens() {
        let course = serde_json::from_str(&plan(16, 2, json!({}))).unwrap();
        check_extras(course, 5, |network, seed, style, record| {
            let mut trial = play(network, seed, style, record);
            trial.habits.pace = 1.0;
            trial.habits.jumpy = trial.progress * 6.0;
            trial
        });
    }

    // A repeatable course where the final exam changes the winner under
    // input order 5. Keep the two room kinds fixed across both tests.
    fn room_plan(plan: &mut Value) {
        plan["style"] = json!("custom");
        plan["route"] = json!({"version":5, "seed":42, "rooms":2, "plan":[
            {"kind":"hall","difficulty":"easy","hazard":"none","mover":"none","stamp":1},
            {"kind":"passage","difficulty":"easy","hazard":"none","mover":"none","stamp":2}
        ]});
    }

    // Real flights here, because rooms have a flight loop of their own.
    #[test]
    fn rewards_for_how_she_flies_pick_the_winner_in_rooms() {
        let mut course: Value = serde_json::from_str(&plan(16, 1, json!({}))).unwrap();
        room_plan(&mut course);
        let config = Config::parse(&course.to_string()).unwrap();
        let mut levels = Levels::new();
        let mut fly = flyer(&config, &mut levels);
        check_extras(course, 8, |network, seed, style, record| {
            let record = if record {
                Recording::Comparison
            } else {
                Recording::None
            };
            fly(network, seed, style, record)
        });
    }

    #[test]
    fn every_reader_of_a_save_finds_the_winner_and_not_the_best_training_score() {
        let read = |report: Result<String, String>| -> Value {
            serde_json::from_str(&report.unwrap()).unwrap()
        };
        // The JSON reader of this test can be off in the last digit of an f64, but not of the f32.
        let found = |brain: &Value| -> Vec<f32> {
            let weights = brain["weights"].as_array().unwrap();
            weights.iter().map(|w| w.as_f64().unwrap() as f32).collect()
        };
        // Screens, then a cave made of rooms, which every pilot of the exam has to find again.
        for (generations, seed, rooms) in [(1, 4, false), (2, 2, false), (2, 2, true)] {
            let course = |generations| {
                let mut plan: Value =
                    serde_json::from_str(&plan(16, generations, json!({}))).unwrap();
                if rooms {
                    room_plan(&mut plan);
                }
                plan.to_string()
            };
            let mut run = Session::new(&course(generations), seed).unwrap();
            run.enable_lead_events();
            while run.exam.is_none() {
                run.advance(16);
            }
            let top = run.parents[0].clone();
            let mut last = Value::Null;
            while run.exam.is_some() {
                last = serde_json::from_str(&run.advance(16)).unwrap();
            }
            let winner = run.parents[0].clone();
            assert!(
                winner != top,
                "seed {seed} rooms={rooms} must have a new champion"
            );
            let mut shown = last["comparison"].take();
            // The game marks impacts on her flight. The replay of a save has no marks.
            let tape = shown["latest"]["tape"].as_object_mut().unwrap();
            let events = tape.remove("leadEvents").unwrap();
            assert!(!events.as_array().unwrap().is_empty());
            // The only generation there was has one champion, in both roles.
            assert_eq!(shown["early"] == shown["latest"], generations == 1);

            // Brain, the replay with its test results, and a resumed training.
            let saved = run.checkpoint().unwrap();
            let brain = read(Session::inspect_champion(&saved));
            assert!(found(&brain) == winner.weights);
            assert_eq!(brain["rank"], 1);
            assert_eq!(read(Session::replay_champion(&saved))["comparison"], shown);
            let restored = Session::resume(&saved).unwrap();
            assert!(restored.parents[0] == winner);
            assert!(restored.archive.champions == run.archive.champions);

            // The next level compares its champion with her too.
            let mut next = Session::continue_on(&saved, &course(1), seed + 1).unwrap();
            next.advance(16);
            let brain = read(Session::inspect_champion(&next.checkpoint().unwrap()));
            assert_eq!(brain["reference"]["kind"], "previous");
            assert!(found(&brain["reference"]) == winner.weights);
            let first = &run.archive.champions[0].1;
            assert_eq!(*first == winner, generations == 1);
            assert!(found(&brain["first"]) == first.weights);
        }
    }

    #[test]
    fn a_new_champion_flies_the_last_validation_too() {
        let mut run = Session::new(&plan(16, 10, json!({})), 9).unwrap();
        let before = train(&mut run)["validation"].take();
        let after = examine(&mut run)["validation"].take();
        assert!(after.is_object(), "this seed must have a new champion");
        assert_eq!(after["seeds"], before["seeds"]);
        assert_eq!(after["initial"], before["initial"]);
        let [old, new] = [&before, &after].map(|v| v["champions"].as_array().unwrap());
        assert_eq!(old[..1], new[..1]);
        assert_ne!(old[1], new[1]);
        assert_eq!(
            (old.len(), new.len(), &new[1]["generation"]),
            (2, 2, &json!(10))
        );
        let network = run.parents[0].network();
        let mut outcomes = Outcomes::default();
        for seed in run.caves.validation[0] {
            outcomes.add(play(&network, seed, "", false));
        }
        assert_eq!(new[1]["stats"], json!(outcomes.stats()));
        assert!(run.archive.champions.last().unwrap().1 == run.parents[0]);
    }

    /// Prints the table of "What the exam changes" in docs/training/evolution.md.
    #[test]
    #[ignore = "sixteen bots, each trained twice for forty generations"]
    fn what_the_exam_changes() {
        const SEEDS: [u32; 16] = [
            11003, 12011, 13007, 14009, 15013, 16001, 17011, 18013, 19001, 20011, 21001, 22003,
            23003, 24001, 25013, 26003,
        ];
        let bots = std::env::var("EXAM_BOTS").map_or(SEEDS.len(), |n| n.parse().unwrap());
        println!("bot\tcourse\tterrain\tnever\tthis level only\tevery level");
        for &bot in &SEEDS[..bots] {
            let mut saves = [None, None];
            for (level, (style, generations)) in
                (0..).zip([("chamber", 10), ("gentle", 10), ("random", 20)])
            {
                // Each bot and level has a terrain and 64 caves of its own, apart from every other seed.
                let mut random = Random((u64::from(bot) << 8) | level);
                let terrain = random.next().max(1);
                let unseen = [(); 8].map(|()| Caves::new(random.next(), 1).test);
                let plan = json!({
                    "population":256, "generations":generations, "visible":0, "style":style,
                    "preset":"balanced", "route":{"version":4, "seed":terrain, "screens":2}
                })
                .to_string();
                let finishes = |run: &Session| {
                    let mut levels = Levels::new();
                    let mut fly = flyer(&run.config, &mut levels);
                    let network = run.parents[0].network();
                    let mut fly = |seed| fly(&network, seed, style, Recording::None).finished;
                    unseen.as_flattened().iter().filter(|&&s| fly(s)).count()
                };
                let seed = bot + 100_000 * level as u32;
                let [(never, once), (_, every)] = [false, true].map(|examined| {
                    let save = &mut saves[usize::from(examined)];
                    let mut run = match save.as_deref() {
                        Some(bytes) => Session::continue_on(bytes, &plan, seed),
                        None => Session::new(&plan, seed),
                    }
                    .unwrap();
                    while run.exam.is_none() {
                        run.advance(256);
                    }
                    let (before, old) = (finishes(&run), run.checkpoint().unwrap());
                    while run.exam.is_some() {
                        run.advance(1);
                    }
                    *save = Some(if examined {
                        run.checkpoint().unwrap()
                    } else {
                        old
                    });
                    (before, finishes(&run))
                });
                println!("{bot}\t{style}\t{terrain}\t{never}\t{once}\t{every}");
            }
        }
    }
}
