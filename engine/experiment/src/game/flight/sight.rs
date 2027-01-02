//! Walk just the cells a look line crosses. The longest line is 96 units,
//! so even a diagonal crosses at most 12 boundaries on either axis.

use super::geometry::{clip, Capsule, Point};
use super::{Level, Pip, CELL, MOVERS};

struct Axis {
    cell: i32,
    step: i32,
    next: f64,
    interval: f64,
}

impl Axis {
    fn new(p: f64, d: f64) -> Self {
        let cell = (p / CELL).floor() as i32;
        let step = if d < 0.0 { -1 } else { 1 };
        let boundary = f64::from(cell + i32::from(d > 0.0)) * CELL;
        let next = if d == 0.0 {
            f64::INFINITY
        } else {
            (boundary - p) / d
        };
        Self {
            cell,
            step,
            next,
            interval: CELL / d.abs(),
        }
    }

    fn advance(&mut self) {
        self.cell += self.step;
        self.next += self.interval;
    }
}

fn visible(level: &Level, movers: &[Capsule], p: Point, d: Point) -> f32 {
    let mut x = Axis::new(p.0, d.0);
    let mut y = Axis::new(p.1, d.1);
    let mut end = 1.0;
    loop {
        for &i in level.grid.cell(x.cell, y.cell) {
            let wall = &level.walls[usize::from(i)];
            end = clip(p, d, wall.a.into(), wall.b.into(), end);
        }
        if x.next.min(y.next) >= end {
            break;
        }
        // A vertex on an exact grid corner lives in the positive cell.
        // On a tie, cross the increasing axis before the decreasing one.
        if x.next < y.next || (x.next == y.next && x.step > 0) {
            x.advance();
        } else {
            y.advance();
        }
    }
    for mover in movers {
        if let Some(hit) = mover.cast(p, d) {
            end = end.min(hit.t);
        }
    }
    end as f32
}

impl Pip {
    pub(in crate::game) fn level_lines<'a>(
        &'a self,
        level: &'a Level,
        tick: u32,
        target: [f32; 2],
    ) -> impl Iterator<Item = (f32, f32, f32)> + 'a {
        let p = Point::from([self.x, self.y]);
        // Compute the pose once per fan, shared by every short and long ray.
        let mut movers = [Capsule::default(); MOVERS];
        let mut count = 0;
        for mover in &level.movers {
            let shape = super::shape(mover, mover.offset(tick).into());
            if shape.near(p, f64::from(crate::game::FAR_RANGE) + 0.001) {
                movers[count] = shape;
                count += 1;
            }
        }
        self.fan(target).map(move |(dx, dy)| {
            let t = visible(level, &movers[..count], p, [dx, dy].into());
            (dx, dy, t)
        })
    }
}
