use super::super::{tests::every_room, Difficulty};
use super::*;

/// Exercise both ends of each dimension, including a narrow hook with
/// the shutter extended as close as possible to the reserved corner.
#[test]
fn each_room_reserves_a_clear_wall_for_each_kind_of_spike() {
    let high = 1.0 - f32::EPSILON;
    for spec in every_room().filter(|s| s.hazard != HazardKind::None) {
        for form in [0.0, high] {
            for stretch in [0.0, high] {
                for shutter in [0.0, high] {
                    let mut draw = 0;
                    let mut vary = |max| {
                        draw += 1;
                        let fraction = match (spec.kind, draw) {
                            (Kind::HookUp | Kind::HookDown, 6) => shutter,
                            (Kind::HookUp | Kind::HookDown, 7) => high - shutter,
                            _ => stretch,
                        };
                        max * fraction
                    };
                    let draft = Draft::outline(&spec, &mut |max| max * form, &mut vary);
                    let (side, i, shape @ [a, tip, b]) = draft.reserved_spike(&spec);
                    let wall = &draft.chain(side)[i..=i + 1];
                    for p in [a, b] {
                        assert!(to_segment(p, wall[0], wall[1]) < 0.001);
                    }
                    let base = offset(a, sub(b, a), 0.5);
                    let depth = length(sub(tip, base));
                    assert!((depth - 2.0).abs() < 0.001);
                    assert!(draft.room_at(base, side) >= spec.difficulty.of(SPARE) + 2.0);
                    assert!(draft.clear_of_doors(shape));
                    match spec.hazard {
                        HazardKind::Ice => assert!(tip[1] < base[1]),
                        HazardKind::Magma => assert!(tip[1] > base[1]),
                        HazardKind::Thorns => (),
                        _ => unreachable!(),
                    }
                }
            }
        }
    }
}

#[test]
fn hooks_keep_valid_draws_and_relocate_spikes_at_either_door_without_extra_draws() {
    for (hazard, position, moves) in [
        (HazardKind::Ice, 0.0, true),
        (HazardKind::Magma, 1.0 - f32::EPSILON, true),
        (HazardKind::Ice, 0.25, false),
    ] {
        let spec = RoomSpec {
            kind: Kind::HookUp,
            difficulty: Difficulty::Medium,
            hazard,
            mover: MoverKind::None,
            stamp: 1,
        };
        let mut draft = hook(&spec, &mut |_| 0.0);
        let (_, _, first) = draft.place_hazard(&spec, &mut |_| position).unwrap();
        assert_eq!(!draft.clear_of_doors(first), moves);
        let mut draws = 0;
        draft.decorate(&spec, &mut |max| {
            draws += 1;
            max * position
        });
        // Two draws for the spike, five to break up the original long walls.
        assert_eq!(draws, 7);
        let shape = draft.hazard.unwrap();
        assert_eq!(shape != first, moves);
        assert!(draft.clear_of_doors(shape));
        let walls = draft.floor.windows(3).chain(draft.roof.windows(3));
        assert_eq!(walls.filter(|&w| w == shape).count(), 1);
    }
}
