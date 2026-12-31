//! Fly a saved bot again on its own practice caves, to show how it learned.
//! Everything follows from the save. Nothing here trains, scores or changes a bot.

use super::{Checkpoint, Pilot, Random, Session};
use crate::evaluation::{Comparison, Games};
use crate::flyer;
use crate::game::Recording;
use crate::sample::{Sample, Sampling};
use crate::showcase::spread;
use dd_neural::INPUTS;
use serde::Serialize;

/// Enough paths to see a crowd, few enough to follow one.
const SHOWN: usize = 12;

#[derive(Serialize)]
struct Replay<'a> {
    generation: usize,
    /// The same pair of flights and test results that training reports for this generation.
    comparison: Comparison<'a>,
    /// All 31 inputs at each decision of `comparison.latest`, 30 per second from launch.
    /// From blank memory they give back every choice of that flight.
    inputs: Vec<[f64; INPUTS]>,
    /// Pilots of generation 1, by slot. Omitted after `continue_on`, because the save no longer has them.
    #[serde(skip_serializing_if = "Option::is_none")]
    first: Option<Sample>,
    /// Pilots of the saved generation on a cave they trained in, from the best score to the lowest.
    current: Sample,
}

fn group<'a>(
    games: &mut Games,
    pilots: impl Iterator<Item = &'a Pilot>,
    seed: u32,
    generation: usize,
) -> Option<Sample> {
    let mut sampling = Sampling::default();
    sampling.visible = SHOWN;
    let mut sample = None;
    for pilot in pilots {
        let style = games.style;
        (games.play)(
            &pilot.network(),
            seed,
            style,
            Recording::Live(&mut sampling),
        );
        sample = sampling.finish(generation);
    }
    sample
}

impl Session {
    /// Return JSON with the saved champion's flight and inputs, the flight of the
    /// winner it is compared with, and the paths of 12 pilots from each end of the level.
    pub fn replay_champion(bytes: &[u8]) -> Result<String, String> {
        let fresh = !Checkpoint::read(bytes)?.header.continued;
        let run = Self::resume(bytes)?;
        let population = run.parents.len();
        let shown = |slot: &usize| spread(*slot, population, SHOWN);
        let mut play = flyer(&run.config);
        let mut games = Games {
            play: &mut play,
            style: &run.config.style,
        };

        let best = &run.parents[0];
        let baseline = run
            .prior
            .as_ref()
            .or_else(|| run.archive.champions.first().map(|(_, pilot)| pilot))
            .unwrap_or(best);
        let latest = games.assess(&best.network(), &run.caves, false);
        let early = games.assess(&baseline.network(), &run.caves, false);
        let mut inputs = Vec::new();
        (games.play)(
            &best.network(),
            run.caves.replay,
            games.style,
            Recording::Inputs(&mut inputs),
        );

        let first = fresh.then(|| {
            // A new bot's first pilots follow from its seed alone, in slot order.
            let mut random = Random::new(run.caves.seed);
            let pilots: Vec<_> = (0..population)
                .map(|slot| (slot, Pilot::fresh(&mut random)))
                .filter(|(slot, _)| shown(slot))
                .collect();
            group(
                &mut games,
                pilots.iter().map(|(_, pilot)| pilot),
                run.caves.training[0][0],
                1,
            )
        });
        let current = group(
            &mut games,
            (0..population).filter(shown).map(|rank| &run.parents[rank]),
            run.caves.training[run.generation - 1][0],
            run.generation,
        );
        serde_json::to_string(&Replay {
            generation: run.generation,
            comparison: Comparison::new(run.caves.replay, &early, &latest),
            inputs: inputs
                .into_iter()
                .map(|values| values.map(f64::from))
                .collect(),
            first: first.flatten(),
            current: current.ok_or("no pilots to show")?,
        })
        .map_err(|error| error.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use dd_neural::{Network, State};
    use serde_json::{json, Value};

    fn plan(generations: usize, scrolling: bool) -> String {
        let mut plan = json!({
            "population":16, "generations":generations, "visible":SHOWN, "style":"chamber", "preset":"balanced"
        });
        if scrolling {
            plan["route"] = json!({"version":4,"seed":77,"screens":2});
        }
        plan.to_string()
    }

    /// The replies that end each generation, with the group that flew in it.
    fn train(run: &mut Session, generations: usize) -> Vec<Value> {
        (0..generations)
            .map(|_| serde_json::from_str(&run.advance(16)).unwrap())
            .collect()
    }

    fn replay(run: &Session) -> Value {
        let saved = run.checkpoint().unwrap();
        let report = Session::replay_champion(&saved).unwrap();
        assert!(Session::replay_champion(&saved).unwrap() == report);
        serde_json::from_str(&report).unwrap()
    }

    // Blank memory and the reported inputs must give back every choice on the tape.
    fn check_inputs(run: &Session, report: &Value) {
        let network: Network = run.parents[0].network();
        let latest = &report["comparison"]["latest"];
        let frames = latest["tape"]["frames"].as_array().unwrap();
        let decisions: Vec<[f64; INPUTS]> =
            serde_json::from_value(report["inputs"].clone()).unwrap();
        // One decision every 4 ticks, and the last tick decides nothing.
        let ticks = (latest["ms"].as_f64().unwrap() * 0.12).round() as usize;
        assert_eq!(decisions.len(), ticks.div_ceil(4));
        let mut state = State::default();
        let choices: Vec<_> = decisions
            .iter()
            .map(|inputs| network.step(&inputs.map(|v| v as f32), &mut state))
            .collect();
        // Frames come before every other decision. The last one comes after them all.
        for (i, frame) in frames.iter().enumerate().skip(1) {
            let made = (2 * i).min(choices.len());
            let shown: [f64; 4] = serde_json::from_value(frame["choices"].clone()).unwrap();
            assert_eq!(shown.map(|v| v as f32), choices[made - 1], "frame {i}");
        }
    }

    #[test]
    fn repeats_what_training_showed_for_a_new_bot() {
        for scrolling in [false, true] {
            let mut run = Session::new(&plan(3, scrolling), 5).unwrap();
            let mut replies = Vec::new();
            for _ in 0..3 {
                replies.extend(train(&mut run, 1));
                let report = replay(&run);
                let last = replies.last().unwrap();
                assert_eq!(report["generation"], last["generation"]);
                assert_eq!(report["comparison"], last["comparison"]);
                check_inputs(&run, &report);
                assert_eq!(report["first"]["generation"], 1);
                assert_eq!(report["current"]["generation"], last["generation"]);
                for group in ["first", "current"] {
                    assert_eq!(report[group]["tracks"].as_array().unwrap().len(), SHOWN);
                }
                if scrolling {
                    // Training spreads its group over the slots in the same way.
                    assert_eq!(report["first"]["tracks"], replies[0]["sample"]["tracks"]);
                }
                assert_eq!(report["current"]["roof"], last["sample"]["roof"]);
            }
        }
    }

    #[test]
    fn a_later_level_flies_against_the_previous_champion() {
        let mut before = Session::new(&plan(2, true), 5).unwrap();
        train(&mut before, 2);
        let mut run =
            Session::continue_on(&before.checkpoint().unwrap(), &plan(1, true), 6).unwrap();
        let last = train(&mut run, 1).pop().unwrap();
        let report = replay(&run);
        assert_eq!(report["comparison"], last["comparison"]);
        assert!(report.get("first").is_none());
        check_inputs(&run, &report);
    }

    #[test]
    fn a_damaged_save_is_refused() {
        let mut run = Session::new(&plan(1, true), 5).unwrap();
        train(&mut run, 1);
        let mut saved = run.checkpoint().unwrap();
        let middle = saved.len() / 2;
        saved[middle] ^= 1;
        assert!(Session::replay_champion(&saved).is_err());
    }
}
