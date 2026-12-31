//! A wall is a segment. A mover adds a radius to that segment. Sweeping
//! Pip's centre adds his radius to either shape, including both round ends.
//! Widen the game coordinates while intersecting, especially at distant
//! corners where subtracting two nearly equal projections loses precision.

use std::ops::{Add, Mul, Sub};

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(super) struct Point(pub f64, pub f64);

impl From<[f32; 2]> for Point {
    fn from([x, y]: [f32; 2]) -> Self {
        Self(x.into(), y.into())
    }
}

impl Add for Point {
    type Output = Self;
    fn add(self, rhs: Self) -> Self {
        Self(self.0 + rhs.0, self.1 + rhs.1)
    }
}

impl Sub for Point {
    type Output = Self;
    fn sub(self, rhs: Self) -> Self {
        Self(self.0 - rhs.0, self.1 - rhs.1)
    }
}

impl Mul<f64> for Point {
    type Output = Self;
    fn mul(self, rhs: f64) -> Self {
        Self(self.0 * rhs, self.1 * rhs)
    }
}

impl Point {
    pub fn dot(self, other: Self) -> f64 {
        self.0 * other.0 + self.1 * other.1
    }

    fn cross(self, other: Self) -> f64 {
        self.0 * other.1 - self.1 * other.0
    }

    pub fn squared(self) -> f64 {
        self.dot(self)
    }

    pub fn rounded(self) -> Self {
        Self::from([self.0 as f32, self.1 as f32])
    }
}

/// Clip the visible fraction of a look line to this wall, including
/// shared endpoints. The ray can meet either side of an island.
pub(super) fn clip(p: Point, d: Point, a: Point, b: Point, end: f64) -> f64 {
    let axis = b - a;
    let q = a - p;
    let det = d.cross(axis);
    if det == 0.0 {
        if q.cross(d) == 0.0 && d.squared() > 0.0 {
            let t = q.dot(d).min((b - p).dot(d)) / d.squared();
            if t >= 0.0 {
                return t.min(end);
            }
        }
        return end;
    }
    let t = q.cross(axis) / det;
    if (0.0..end).contains(&t) && (0.0..=1.0).contains(&(q.cross(d) / det)) {
        t
    } else {
        end
    }
}

#[derive(Clone, Copy, Debug)]
pub(super) struct Hit {
    pub t: f64,
    pub normal: Point,
}

#[derive(Clone, Copy, Default)]
pub(super) struct Capsule {
    pub a: Point,
    pub b: Point,
    pub r: f64,
}

impl Capsule {
    pub fn near(self, p: Point, reach: f64) -> bool {
        let r = self.r + reach;
        p.0 >= self.a.0.min(self.b.0) - r
            && p.0 <= self.a.0.max(self.b.0) + r
            && p.1 >= self.a.1.min(self.b.1) - r
            && p.1 <= self.a.1.max(self.b.1) + r
    }

    pub fn separation(self, p: Point) -> Point {
        let axis = self.b - self.a;
        let q = p - self.a;
        let t = if axis.squared() > 0.0 {
            (q.dot(axis) / axis.squared()).clamp(0.0, 1.0)
        } else {
            0.0
        };
        q - axis * t
    }

    /// First entry of p + t*d. Both look lines and Pip start outside.
    /// A zero-length axis is the round drifter.
    pub fn cast(self, p: Point, d: Point) -> Option<Hit> {
        let axis = self.b - self.a;
        let len2 = axis.squared();
        if len2 == 0.0 {
            return self.cap(p - self.a, d);
        }
        let q = p - self.a;
        let side = axis.cross(q);
        let rate = axis.cross(d);
        if side * rate < 0.0 {
            let len = len2.sqrt();
            let t = ((self.r * len * side.signum() - side) / rate).max(0.0);
            if t > 1.0 {
                return None;
            }
            if (0.0..=len2).contains(&(q + d * t).dot(axis)) {
                let normal = Point(-axis.1, axis.0) * (side.signum() / len);
                return Some(Hit { t, normal });
            }
        }
        // Missing the straight section leaves just the end circles. A
        // grazing path can enter and leave one within the very same tick.
        let a = self.cap(q, d);
        let b = self.cap(p - self.b, d);
        match (a, b) {
            (Some(x), Some(y)) if y.t < x.t => b,
            _ => a.or(b),
        }
    }

    fn cap(self, q: Point, d: Point) -> Option<Hit> {
        let toward = -q.dot(d);
        if toward <= 0.0 {
            return None;
        }
        let speed2 = d.squared();
        let across = q.cross(d);
        let disc = self.r * self.r * speed2 - across * across;
        if disc < 0.0 {
            return None;
        }
        let t = ((toward - disc.sqrt()) / speed2).max(0.0);
        if t > 1.0 {
            return None;
        }
        let offset = q + d * t;
        let normal = offset * (1.0 / offset.squared().sqrt());
        Some(Hit { t, normal })
    }
}
