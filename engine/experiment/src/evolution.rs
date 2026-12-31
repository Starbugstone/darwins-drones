//! Seeded draws for the arcade population and its local cave schedule.

use dd_neural::{Network, PARAM_COUNT};
use serde::Serialize;

use crate::score::Score;

pub(super) const COURSES: usize = 3;
pub(super) const VALIDATE_EVERY: usize = 10;
pub(super) const TEST_COURSES: usize = 8;
pub(super) const EXAM_COURSES: usize = 16;
/// Enough fresh caves to tell a habit from luck.
pub(super) const CHANGE_COURSES: usize = 16;

// SplitMix64. Never share draws between the course schedule and reproduction.
pub(super) struct Random(pub(super) u64);

impl Random {
    pub fn new(seed: u32) -> Self {
        Self(u64::from(seed))
    }

    pub fn next(&mut self) -> u32 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut x = self.0;
        x = (x ^ (x >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        x = (x ^ (x >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        ((x ^ (x >> 31)) >> 32) as u32
    }

    fn unit(&mut self) -> f32 {
        (self.next() >> 8) as f32 / 16_777_216.0
    }

    fn normal(&mut self) -> f32 {
        let radius = (-2.0 * (1.0 - self.unit()).ln()).sqrt();
        radius * (std::f32::consts::TAU * self.unit()).cos()
    }
}

pub(super) struct Caves {
    pub seed: u32,
    pub training: Vec<[u32; COURSES]>,
    pub validation: Vec<[u32; COURSES]>,
    pub replay: u32,
    pub test: [u32; TEST_COURSES],
    pub exam: [u32; EXAM_COURSES],
}

impl Caves {
    // Each stream has its own high nibble. A collision advances to the
    // next free local seed, so even the longest session has no repeats.
    fn stream(seed: u32, tag: u32) -> impl FnMut(usize) -> u32 {
        let mut rng = Random((u64::from(tag) << 32) | u64::from(seed));
        let mut used = std::collections::BTreeSet::new();
        move |_| {
            let mut low = rng.next() & 0x0fff_ffff;
            while !used.insert(low) {
                low = (low + 1) & 0x0fff_ffff;
            }
            (tag << 28) | low
        }
    }

    /// Caves that nothing in this level flies, to compare a bot before and after it.
    pub fn fresh(seed: u32) -> [u32; CHANGE_COURSES] {
        std::array::from_fn(Self::stream(seed, 6))
    }

    pub fn new(seed: u32, generations: usize) -> Self {
        let stream = |tag| Self::stream(seed, tag);
        let mut training = stream(1);
        let mut validation = stream(2);
        Self {
            seed,
            training: (0..generations)
                .map(|_| std::array::from_fn(&mut training))
                .collect(),
            validation: (0..generations / VALIDATE_EVERY)
                .map(|_| std::array::from_fn(&mut validation))
                .collect(),
            replay: stream(3)(0),
            test: std::array::from_fn(stream(4)),
            exam: std::array::from_fn(stream(5)),
        }
    }
}

#[derive(Clone)]
#[cfg_attr(test, derive(PartialEq))]
pub(super) struct Pilot {
    pub(super) weights: Vec<f32>,
    pub(super) sigma: f32,
}

impl Pilot {
    pub const MIN_SIGMA: f32 = 0.02;
    pub const MAX_SIGMA: f32 = 0.3;

    pub fn fresh(random: &mut Random) -> Self {
        Self {
            weights: (0..PARAM_COUNT)
                .map(|_| (random.unit() - 0.5) * 0.7)
                .collect(),
            sigma: 0.12,
        }
    }

    fn mutate(&self, random: &mut Random) -> Self {
        // Self-adaptation: descendants inherit the mutation strength that
        // survived tournament selection, with a log-normal perturbation.
        let sigma =
            (self.sigma * (0.2 * random.normal()).exp()).clamp(Self::MIN_SIGMA, Self::MAX_SIGMA);
        let mut weights = self.weights.clone();
        for weight in &mut weights {
            if random.unit() < 0.1 {
                *weight += sigma * random.normal();
            }
        }
        Self { weights, sigma }
    }

    pub fn network(&self) -> Network {
        Network::from_slice(&self.weights).expect("fixed length and finite internal weights")
    }
}

pub(super) struct Candidate {
    pub pilot: Pilot,
    pub score: Score,
}

fn quota(population: usize) -> usize {
    ((population + 10) / 20).max(1)
}

// The parents are sorted best first. Draw five distinct ranks without
// replacement by indexing the ranks still available at each draw.
fn tournament(random: &mut Random, population: usize) -> usize {
    let mut ranks = [0; 5];
    for i in 0..ranks.len() {
        let mut rank = ((u64::from(random.next()) * (population - i) as u64) >> 32) as usize;
        for &earlier in &ranks[..i] {
            if rank >= earlier {
                rank += 1;
            }
        }
        ranks[i] = rank;
        ranks[..=i].sort_unstable();
    }
    ranks[0]
}

/// How `next_pilot` makes the pilot for one slot.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) enum Origin {
    Unchanged,
    Mutated,
    Fresh,
}

impl Origin {
    pub fn of(parents: &[Pilot], population: usize, slot: usize) -> Self {
        let keep = quota(population);
        if parents.is_empty() || slot >= population - keep {
            Self::Fresh
        } else if slot < keep {
            Self::Unchanged
        } else {
            Self::Mutated
        }
    }
}

pub(super) fn next_pilot(
    parents: &[Pilot],
    population: usize,
    slot: usize,
    random: &mut Random,
) -> Pilot {
    match Origin::of(parents, population, slot) {
        Origin::Fresh => Pilot::fresh(random),
        // Only a large increase between plans can exhaust the old ranks.
        // Repeat them in order to fill the unchanged elite quota.
        Origin::Unchanged => parents[slot % parents.len()].clone(),
        Origin::Mutated => parents[tournament(random, parents.len())].mutate(random),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    #[test]
    fn schedule_is_disjoint_and_independent_of_budget() {
        for seed in [0, 1, u32::MAX] {
            let full = Caves::new(seed, 100);
            let short = Caves::new(seed, 10);
            assert_eq!(full.training[..10], short.training);
            assert_eq!(full.validation[..1], short.validation);
            assert_eq!(full.replay, short.replay);
            assert_eq!(full.test, short.test);
            assert_eq!(full.exam, short.exam);
            let mut used = BTreeSet::new();
            for (tag, seeds) in [
                (1, full.training.as_flattened()),
                (2, full.validation.as_flattened()),
                (3, std::slice::from_ref(&full.replay)),
                (4, full.test.as_slice()),
                (5, full.exam.as_slice()),
            ] {
                for &s in seeds {
                    assert_eq!(s >> 28, tag);
                    assert!(used.insert(s));
                }
            }
            assert_eq!(used.len(), 355);
        }
        assert_ne!(Caves::new(0, 1).training, Caves::new(1, 1).training);
    }

    #[test]
    fn quotas_and_five_distinct_draws() {
        assert_eq!([16, 29, 30, 256, 1024].map(quota), [1, 1, 2, 13, 51]);
        let mut rng = Random::new(0);
        for _ in 0..100 {
            assert_eq!(tournament(&mut rng, 5), 0);
            assert!(tournament(&mut rng, 16) <= 11);
        }
    }

    #[test]
    fn mutation_is_sparse_and_inherits_strength() {
        let mut rng = Random::new(42);
        let pilot = Pilot::fresh(&mut rng);
        let mut changes = 0;
        for _ in 0..12 {
            let child = pilot.mutate(&mut rng);
            assert_ne!(child.sigma, pilot.sigma);
            assert!((0.02..=0.3).contains(&child.sigma));
            changes += child
                .weights
                .iter()
                .zip(&pilot.weights)
                .filter(|(a, b)| a != b)
                .count();
        }
        let fraction = changes as f32 / (12 * PARAM_COUNT) as f32;
        assert!((0.09..=0.11).contains(&fraction));
    }
}
