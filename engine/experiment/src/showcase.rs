//! Choose which pilots a scrolling plan shows live, and say where each came from.
//! This only observes: it never draws from the reproduction stream or reads a score.

use serde::Serialize;

use crate::evolution::{Pilot, Random};
use crate::sample::Sample;

/// Whether `slot` is one of `visible` slots spaced evenly from the first to
/// the last. Slots run unchanged, mutated, fresh, so two show both ends and
/// three or more show every origin. One shows only slot zero.
pub(super) fn spread(slot: usize, population: usize, visible: usize) -> bool {
    if visible < 2 {
        return slot < visible;
    }
    // Pick i sits at floor(i * last / gaps). Test the only i that can land here.
    let (last, gaps) = (population - 1, visible - 1);
    (slot * gaps).div_ceil(last) * last / gaps == slot
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) enum Origin {
    Unchanged,
    Mutated,
    Fresh,
}

impl Origin {
    /// Classify a pilot by the stream positions around its `next_pilot` call,
    /// so the elite and fresh quotas stay defined in one place. The stream
    /// advances by a fixed step per draw. A kept pilot takes no draws, and a
    /// mutated one always takes more than a fresh one.
    pub fn of(before: u64, after: u64) -> Self {
        if before == after {
            return Self::Unchanged;
        }
        let mut replay = Random(before);
        Pilot::fresh(&mut replay);
        if replay.0 == after {
            Self::Fresh
        } else {
            Self::Mutated
        }
    }
}

#[derive(Serialize)]
pub(super) struct Shown {
    pub slot: usize,
    pub origin: Origin,
}

/// `pilots[i]` describes `tracks[i]`. Single-room plans omit the field.
#[derive(Serialize)]
pub(super) struct Live {
    #[serde(flatten)]
    pub sample: Sample,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub pilots: Vec<Shown>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::evolution::{next_pilot, COURSES};
    use crate::game::Trial;
    use crate::Session;
    use dd_neural::Network;
    use serde_json::{json, Value};

    const POPULATION: usize = 16;

    fn plan(generations: usize, visible: usize, scrolling: bool) -> String {
        let mut plan = json!({
            "population":POPULATION, "generations":generations, "visible":visible,
            "style":"starter", "preset":"balanced"
        });
        if scrolling {
            plan["route"] = json!({"version":4,"seed":42,"screens":2});
        }
        plan.to_string()
    }

    // Record the slot as x. Later slots score higher, so ranks never match slots.
    fn flights() -> impl FnMut(&Network, u32, &str, bool) -> Trial {
        let mut flown = 0;
        move |_, seed, _, record| {
            let slot = flown / COURSES % POPULATION;
            if seed >> 28 == 1 {
                flown += 1;
            }
            Trial {
                progress: slot as f32 / POPULATION as f32,
                hp: 100,
                tape: record.then(|| {
                    json!({
                        "length":22, "height":8, "gate":11, "finish":20, "roof":[], "floor":[],
                        "frames":[{"t":5,"x":slot,"y":1,"a":0,"hp":100}]
                    })
                }),
                ..Default::default()
            }
        }
    }

    fn advance(
        run: &mut Session,
        count: u32,
        play: &mut impl FnMut(&Network, u32, &str, bool) -> Trial,
    ) -> Value {
        serde_json::from_str(&run.advance_with(count, play)).unwrap()
    }

    fn check(sample: &Value, slots: &[usize], origin: impl Fn(usize) -> &'static str) {
        let tracks = sample["tracks"].as_array().unwrap();
        assert_eq!(tracks.len(), slots.len());
        for (track, &slot) in tracks.iter().zip(slots) {
            assert_eq!(track[0][1], slot as f64);
        }
        let pilots: Vec<_> = slots
            .iter()
            .map(|&slot| json!({"slot":slot,"origin":origin(slot)}))
            .collect();
        assert_eq!(sample["pilots"], json!(pilots));
    }

    fn bred(slot: usize) -> &'static str {
        match slot {
            0 => "unchanged",
            15 => "fresh",
            _ => "mutated",
        }
    }

    #[test]
    fn spread_is_exact_even_and_reaches_both_ends() {
        for population in [16, 17, 30, 256, 1024] {
            for visible in 0..=population {
                let slots: Vec<_> = (0..population)
                    .filter(|&slot| spread(slot, population, visible))
                    .collect();
                assert_eq!(slots.len(), visible);
                if visible > 0 {
                    assert_eq!(slots[0], 0);
                }
                if visible > 1 {
                    assert_eq!(slots[visible - 1], population - 1);
                    let even = (population - 1) / (visible - 1);
                    assert!(slots
                        .windows(2)
                        .all(|pair| (even..=even + 1).contains(&(pair[1] - pair[0]))));
                }
            }
        }
        let default: Vec<_> = (0..256).filter(|&slot| spread(slot, 256, 12)).collect();
        assert_eq!(
            default,
            [0, 23, 46, 69, 92, 115, 139, 162, 185, 208, 231, 255]
        );
    }

    #[test]
    fn origins_match_the_pilots_that_reproduction_made() {
        fn brood(
            parents: &[Pilot],
            population: usize,
            random: &mut Random,
        ) -> Vec<(Pilot, Origin)> {
            (0..population)
                .map(|slot| {
                    let before = random.0;
                    let pilot = next_pilot(parents, population, slot, random);
                    (pilot, Origin::of(before, random.0))
                })
                .collect()
        }

        for (population, quota) in [(16, 1), (30, 2), (256, 13)] {
            let mut random = Random::new(3);
            let (parents, first): (Vec<_>, Vec<_>) =
                brood(&[], population, &mut random).into_iter().unzip();
            assert_eq!(first, vec![Origin::Fresh; population]);
            let (pilots, next): (Vec<_>, Vec<_>) =
                brood(&parents, population, &mut random).into_iter().unzip();
            let expected = [
                vec![Origin::Unchanged; quota],
                vec![Origin::Mutated; population - 2 * quota],
                vec![Origin::Fresh; quota],
            ]
            .concat();
            assert_eq!(next, expected);
            for (pilot, origin) in pilots.iter().zip(next) {
                assert_eq!(parents.contains(pilot), origin == Origin::Unchanged);
            }
        }
    }

    #[test]
    fn scrolling_samples_mix_origins_without_changing_training() {
        for (visible, slots) in [
            (1, vec![0]),
            (2, vec![0, 15]),
            (5, vec![0, 3, 7, 11, 15]),
            (16, (0..16).collect()),
        ] {
            let mut hidden = Session::new(&plan(3, 0, true), 7).unwrap();
            let mut shown = Session::new(&plan(3, visible, true), 7).unwrap();
            let (mut left, mut right) = (flights(), flights());
            for round in 1..=3 {
                let expected = advance(&mut hidden, 16, &mut left);
                assert!(expected.get("sample").is_none());
                let replies = [1, 4, 11].map(|count| advance(&mut shown, count, &mut right));
                // The whole set arrives once, with the last pilot it needs.
                let ready = if visible == 1 { 0 } else { 2 };
                for (i, reply) in replies.iter().enumerate() {
                    assert_eq!(reply.get("sample").is_some(), i == ready);
                }
                let sample = &replies[ready]["sample"];
                assert_eq!(sample["generation"], round);
                check(sample, &slots, |slot| {
                    if round == 1 {
                        "fresh"
                    } else {
                        bred(slot)
                    }
                });

                assert_eq!(replies[2]["summary"], expected["summary"]);
                assert!(shown.parents == hidden.parents);
                // The save header stores the requested visibility.
                shown.set_visible(0);
                assert!(shown.checkpoint().unwrap() == hidden.checkpoint().unwrap());
                shown.set_visible(visible as u32);
            }
        }
    }

    #[test]
    fn runtime_edits_latch_and_a_continued_plan_starts_with_its_kept_winner() {
        let mut run = Session::new(&plan(3, 5, true), 7).unwrap();
        let mut play = flights();
        advance(&mut run, 1, &mut play);
        run.set_visible(0);
        let first = advance(&mut run, 15, &mut play);
        check(&first["sample"], &[0, 3, 7, 11, 15], |_| "fresh");
        advance(&mut run, 1, &mut play);
        run.set_visible(3);
        assert!(advance(&mut run, 15, &mut play).get("sample").is_none());
        let last = advance(&mut run, 16, &mut play);
        check(&last["sample"], &[0, 7, 15], bred);

        let save = run.checkpoint().unwrap();
        let mut next = Session::continue_on(&save, &plan(1, 1, true), 8).unwrap();
        let reply = advance(&mut next, 1, &mut flights());
        check(&reply["sample"], &[0], bred);
    }

    #[test]
    fn single_room_samples_keep_the_first_slots_without_provenance() {
        let mut run = Session::new(&plan(2, 5, false), 7).unwrap();
        let mut play = flights();
        for _ in 1..=2 {
            let ready = advance(&mut run, 5, &mut play);
            let sample = &ready["sample"];
            assert!(sample.get("pilots").is_none());
            let tracks = sample["tracks"].as_array().unwrap();
            assert_eq!(tracks.len(), 5);
            for (slot, track) in tracks.iter().enumerate() {
                assert_eq!(track[0][1], slot as f64);
            }
            assert!(advance(&mut run, 11, &mut play).get("sample").is_none());
        }
    }
}
