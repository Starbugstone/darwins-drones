//! Local crystal caves. The knots are also the edges drawn on the tape.
//! Each span is straight. Only the two ends of the room are vertical.

use super::{hazards::Hazard, route::Scroll, sections::MAX_SECTIONS, TIMEOUT_TICKS};

const SPAN: f32 = 8.0;
const SPANS: usize = 12;
pub(super) const LENGTH: f32 = SPAN * SPANS as f32;
pub(super) const HEIGHT: f32 = 44.0;
pub(super) const RADIUS: f32 = 1.25;

// The original rooms keep 12 spans. The finer grid leaves enough points
// for short bends and for courses with five sections.
pub(super) const SECTION_SPANS: usize = SPANS * 2;
pub(super) type Window = Option<[f32; 2]>;

#[derive(Debug, PartialEq)]
pub(super) struct Cave {
    pub spans: usize,
    pub start: f32,
    pub gate: f32,
    pub finish: f32,
    pub gate_window: Window,
    pub finish_window: Window,
    pub scroll: Option<Scroll>,
    pub floor: Vec<f32>,
    pub roof: Vec<f32>,
    pub hazards: Vec<Option<Hazard>>,
}

pub(super) fn draws(mut seed: u32) -> impl FnMut(f32) -> f32 {
    move |range| {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed >> 8) as f32 * (range / 16_777_216.0)
    }
}

impl Cave {
    pub fn length(&self) -> f32 {
        self.scroll.as_ref().map_or(LENGTH, Scroll::length)
    }

    pub fn timeout_ticks(&self) -> u32 {
        self.scroll
            .as_ref()
            .map_or(TIMEOUT_TICKS, Scroll::timeout_ticks)
    }

    pub(super) fn spacing(&self) -> f32 {
        self.length() / self.spans as f32
    }

    fn span(&self, x: f32) -> usize {
        ((x / self.spacing()) as usize).min(self.spans - 1)
    }

    fn height(&self, wall: &[f32], x: f32) -> f32 {
        let i = self.span(x);
        wall[i] + (wall[i + 1] - wall[i]) * (x / self.spacing() - i as f32)
    }

    pub fn outline(&self, wall: &[f32]) -> Vec<[f32; 2]> {
        wall[..=self.spans]
            .iter()
            .enumerate()
            .map(|(i, &y)| [i as f32 * self.spacing(), y])
            .collect()
    }

    pub fn new(seed: u32, style: &str) -> Self {
        // Preserve the v1 sequence and knot positions for existing rooms.
        let mut draw = draws(seed);
        let start = 5.0 + draw(6.0);
        let gate = 44.0 + draw(14.0);
        let finish = 86.0 + draw(5.0);
        if matches!(style, "starter" | "breeze") {
            // Shorten the route about the finish. This keeps the same exit
            // margin and relative checkpoint position as the full-length room.
            let ledge = 3.0 + draw(3.0);
            let (fraction, gap, rise) = if style == "starter" {
                (1.0 / 3.0, 30.0 + draw(2.0), 1.6 + draw(0.8))
            } else {
                (2.0 / 3.0, 25.5 + draw(2.0), 3.3 + draw(1.3))
            };
            let cave = Self::intro(
                finish - (finish - start) * fraction,
                finish - (finish - gate) * fraction,
                finish,
                ledge,
                gap,
                rise,
            );
            return if style == "starter" {
                cave
            } else {
                cave.with_windows(0.84, [0.5; 2])
            };
        }
        let base = 17.0 + draw(3.0);
        let (half_width, rise) = match style {
            "chamber" => (13.0, 1.0 + draw(3.0)),
            "gentle" => (9.0, 7.0 + draw(4.0)),
            _ => unreachable!("expected a classic room"),
        };

        // A flat ledge through x=16, then a single broad arch. Even the
        // narrow style has half-gap >= 7.5. Across *any* two spans the
        // centre varies by <= 11, leaving >= 4 clear for Pip's 2.5 diameter.
        let mut floor = vec![base - half_width; SECTION_SPANS + 1];
        let mut roof = vec![base + half_width; SECTION_SPANS + 1];
        for i in 3..=SPANS {
            let x = i as f32 * SPAN;
            let run = if x < gate { gate - 16.0 } else { LENGTH - gate };
            let offset = (x - gate) / run;
            let arch = 1.0 - offset * offset;
            let centre = base + rise * arch;
            let half_gap = half_width - 1.5 * arch;
            floor[i] = centre - half_gap - draw(1.75);
            roof[i] = centre + half_gap + draw(1.75);
        }
        let cave = Self {
            spans: SPANS,
            start,
            gate,
            finish,
            gate_window: None,
            finish_window: None,
            floor,
            roof,
            hazards: vec![None; MAX_SECTIONS],
            scroll: None,
        };
        if style == "chamber" {
            // Draw only after the walls. Each window spans about four sprite
            // diameters, with disjoint high and low variants at either marker.
            cave.with_windows(0.44, [0.26 + draw(0.48), 0.26 + draw(0.48)])
        } else {
            cave.with_windows(0.72, [0.5; 2])
        }
    }

    fn intro(start: f32, gate: f32, finish: f32, ledge: f32, gap: f32, rise: f32) -> Self {
        let mut floor = vec![ledge; SECTION_SPANS + 1];
        let mut roof = vec![ledge + gap; SECTION_SPANS + 1];
        let spacing = LENGTH / SECTION_SPANS as f32;
        // Pip starts at floor[0] even when the ledge is far into the room.
        // Keep it level for at least a full sprite width beyond the start.
        let takeoff = ((start + 2.0 * RADIUS) / spacing).ceil() * spacing;
        for i in 0..=SECTION_SPANS {
            let x = i as f32 * spacing;
            let t = if x < gate {
                (x - takeoff) / (gate - takeoff)
            } else {
                (finish - x) / (finish - gate)
            }
            .max(0.0);
            // One rounded crest, with extra headroom through the bend.
            let lift = rise * t * t * (3.0 - 2.0 * t);
            floor[i] += lift;
            roof[i] += 1.5 * lift;
        }
        Self {
            spans: SECTION_SPANS,
            start,
            gate,
            finish,
            gate_window: None,
            finish_window: None,
            floor,
            roof,
            hazards: vec![None; MAX_SECTIONS],
            scroll: None,
        }
    }

    pub fn middle(&self, x: f32) -> f32 {
        (self.height(&self.floor, x) + self.height(&self.roof, x)) * 0.5
    }

    // At a given x the centre must clear every facet within one radius.
    // The tightest point is the tangent to the facet, or its nearest end
    // if the tangent lies beyond the segment. Mirror the roof for the same
    // calculation. This includes spikes just to either side of the curtain.
    fn centre_limit(&self, wall: &[f32], x: f32, sign: f32) -> f32 {
        let step = self.spacing();
        let mut limit = f32::NEG_INFINITY;
        for i in self.span(x - RADIUS)..=self.span(x + RADIUS) {
            let local = x - i as f32 * step;
            let rise = sign * (wall[i + 1] - wall[i]);
            let tangent = local + RADIUS * rise / (step * step + rise * rise).sqrt();
            let u = tangent.clamp(0.0, step);
            let dx = u - local;
            let y = sign * wall[i] + rise * (u / step);
            limit = limit.max(y + (RADIUS * RADIUS - dx * dx).max(0.0).sqrt());
        }
        sign * limit
    }

    pub(super) fn with_windows(mut self, fraction: f32, centres: [f32; 2]) -> Self {
        let gate = self.window(self.gate, fraction, centres[0]);
        self.finish_window = Some(self.window(self.finish, fraction, centres[1]));
        self.gate_window = Some(gate);
        self
    }

    pub(super) fn window(&self, x: f32, fraction: f32, centre: f32) -> [f32; 2] {
        let low = self.centre_limit(&self.floor, x, 1.0);
        let high = self.centre_limit(&self.roof, x, -1.0);
        let span = high - low;
        let mid = low + span * centre;
        let half = span * fraction * 0.5;
        debug_assert!(low < mid - half && mid + half < high);
        [mid - half, mid + half]
    }

    pub fn gate_count(&self) -> usize {
        self.scroll
            .as_ref()
            .map_or(1, |s| s.extra_windows.len() + 1)
    }

    pub fn target(&self, passed: impl Into<usize>) -> (f32, Window) {
        let passed = passed.into();
        if passed == 0 {
            return (self.gate, self.gate_window);
        }
        if let Some(scroll) = &self.scroll {
            if let Some(&window) = scroll.extra_windows.get(passed - 1) {
                return ((passed + 1) as f32 * self.gate, window);
            }
        }
        (self.finish, self.finish_window)
    }

    /// Fraction of a look line visible before it meets the outline.
    pub fn visible(&self, x: f32, y: f32, dx: f32, dy: f32) -> f32 {
        let mut end = if dx > 0.0 {
            ((self.length() - x) / dx).min(1.0)
        } else if dx < 0.0 {
            (-x / dx).min(1.0)
        } else {
            1.0
        };
        let spacing = self.spacing();
        let last = x + dx * end;
        // Walk from Pip outwards, including when she flies left. After a
        // hit only the neighbouring span can share its rounded endpoint.
        let first = self.span(x);
        let limit = self.span(last);
        let mut hit = false;
        for offset in 0..=first.abs_diff(limit) {
            let i = if dx < 0.0 {
                first - offset
            } else {
                first + offset
            };
            let local = x - i as f32 * spacing;
            let previous = end;
            for wall in [&self.floor, &self.roof] {
                let slope = (wall[i + 1] - wall[i]) / spacing;
                let t = (wall[i] + local * slope - y) / (dy - dx * slope);
                // Parallel lines give infinity or NaN, both outside this range.
                if (0.0..end).contains(&t)
                    && (-0.00001..=spacing + 0.00001).contains(&(local + t * dx))
                {
                    end = t;
                }
            }
            if hit {
                break;
            }
            hit = end < previous;
        }
        end
    }

    /// Nearest point on any facet under Pip's round sprite. A single contact
    /// survives sliding over a joint, even when both facets touch the bubble.
    pub fn touch(&self, wall: &[f32], x: f32, y: f32) -> Option<[f32; 3]> {
        let spacing = self.spacing();
        let mut best = RADIUS * RADIUS;
        let mut hit = None;
        for i in self.span(x - RADIUS)..=self.span(x + RADIUS) {
            let dy = wall[i + 1] - wall[i];
            let u = x - i as f32 * spacing;
            let v = y - wall[i];
            let t = ((u * spacing + v * dy) / (spacing * spacing + dy * dy)).clamp(0.0, 1.0);
            let (dx, dy) = (u - t * spacing, v - t * dy);
            let d2 = dx * dx + dy * dy;
            if d2 <= best {
                best = d2;
                // A step is shorter than the radius, so the centre stays inside.
                let d = d2.sqrt();
                hit = Some([dx / d, dy / d, RADIUS - d]);
            }
        }
        hit
    }
}

#[cfg(test)]
mod tests {
    use super::super::sections::valid_course;
    use super::*;

    #[test]
    fn short_routes_keep_the_full_rooms_exit_and_checkpoint_fraction() {
        for (style, fraction) in [("starter", 1.0 / 3.0), ("breeze", 2.0 / 3.0)] {
            assert!(valid_course(style, None));
            assert!(!valid_course(style, Some(&[])));
            for seed in [0, 1, u32::MAX, u32::from_be_bytes(*b"Pip!")] {
                let full = Cave::new(seed, "chamber");
                let cave = Cave::new(seed, style);
                assert_eq!(cave.finish, full.finish);
                assert!((5.0..=10.0).contains(&(LENGTH - cave.finish)));
                assert!(cave.start < cave.gate && cave.gate < cave.finish);
                for (short_x, full_x) in [(cave.start, full.start), (cave.gate, full.gate)] {
                    let expected = fraction * (full.finish - full_x);
                    assert!((cave.finish - short_x - expected).abs() < 0.0001);
                }
            }
        }
    }

    #[test]
    fn introductions_have_a_level_launch_one_broad_crest_and_no_obstacles() {
        for (style, opening) in [("starter", 30.0), ("breeze", 25.5)] {
            for seed in 0..64 {
                let cave = Cave::new(seed, style);
                assert!(cave.hazards.iter().all(Option::is_none));
                for x in [cave.start - RADIUS, cave.start, cave.start + 2.0 * RADIUS] {
                    assert_eq!(cave.height(&cave.floor, x), cave.floor[0]);
                }
                for (&bottom, &top) in cave.floor.iter().zip(&cave.roof) {
                    assert!(bottom >= 0.0 && top <= HEIGHT && top - bottom >= opening - 0.0001);
                }
                let crest = cave
                    .floor
                    .iter()
                    .enumerate()
                    .max_by(|a, b| a.1.total_cmp(b.1))
                    .unwrap()
                    .0;
                assert!((crest as f32 * cave.spacing() - cave.gate).abs() <= cave.spacing());
                assert!(cave.floor[crest] > cave.floor[0] + 1.0);
                assert!(cave.roof[0] - cave.floor[crest] > 20.0);
                for wall in [&cave.floor, &cave.roof] {
                    assert!(wall[..=crest].windows(2).all(|p| p[0] <= p[1]));
                    assert!(wall[crest..].windows(2).all(|p| p[0] >= p[1]));
                }
            }
        }
    }

    #[test]
    fn introductory_layouts_repeat_by_seed_and_vary_the_actual_bend() {
        for style in ["starter", "breeze"] {
            let seed = u32::from_be_bytes(*b"MOON");
            let a = Cave::new(seed, style);
            let b = Cave::new(seed + 1, style);
            assert_eq!(a, Cave::new(seed, style));
            assert_ne!(a.start, b.start);
            assert_ne!(a.gate, b.gate);
            assert_ne!(a.finish, b.finish);
            assert_ne!(
                a.middle(a.gate) - a.middle(a.start),
                b.middle(b.gate) - b.middle(b.start)
            );
            assert_ne!(a.roof[0] - a.floor[0], b.roof[0] - b.floor[0]);
        }
    }
}
