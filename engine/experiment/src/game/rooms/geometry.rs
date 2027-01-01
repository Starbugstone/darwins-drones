//! Distances between the straight pieces of a room.

use super::Point;

pub(super) fn sub(a: Point, b: Point) -> Point {
    [a[0] - b[0], a[1] - b[1]]
}

/// `a` moved by `t` times `d`.
pub(super) fn offset(a: Point, d: Point, t: f32) -> Point {
    [a[0] + d[0] * t, a[1] + d[1] * t]
}

pub(in crate::game) fn dot(a: Point, b: Point) -> f32 {
    a[0] * b[0] + a[1] * b[1]
}

pub(super) fn cross(a: Point, b: Point) -> f32 {
    a[0] * b[1] - a[1] * b[0]
}

pub(super) fn length(d: Point) -> f32 {
    dot(d, d).sqrt()
}

/// Unit normal on the left of a wall from `a` to `b`.
pub(super) fn left(a: Point, b: Point) -> Point {
    let d = sub(b, a);
    let len = length(d);
    [-d[1] / len, d[0] / len]
}

/// A single point is a segment with equal ends.
pub(super) fn to_segment(p: Point, a: Point, b: Point) -> f32 {
    let d = sub(b, a);
    let len2 = dot(d, d);
    let t = if len2 > 0.0 {
        (dot(sub(p, a), d) / len2).clamp(0.0, 1.0)
    } else {
        0.0
    };
    length(sub(p, offset(a, d, t)))
}

pub(super) fn crosses(a: Point, b: Point, c: Point, d: Point) -> bool {
    let side = |a, b, p| cross(sub(b, a), sub(p, a));
    side(a, b, c) * side(a, b, d) < 0.0 && side(c, d, a) * side(c, d, b) < 0.0
}

/// Shortest distance between two segments.
pub(super) fn between(a: Point, b: Point, c: Point, d: Point) -> f32 {
    if crosses(a, b, c, d) {
        return 0.0;
    }
    to_segment(a, c, d)
        .min(to_segment(b, c, d))
        .min(to_segment(c, a, b))
        .min(to_segment(d, a, b))
}
