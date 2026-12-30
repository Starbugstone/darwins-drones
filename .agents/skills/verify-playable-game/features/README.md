# Playable game feature map

Read this index first, then the file for the feature you changed.

## Baseline

- Launch a run and set `G`, `RUN` and `EVIDENCE` as [the skill](../SKILL.md#launch) describes. `"$G" doctor "$RUN"` must pass.
- Every drive starts in a new browser profile: no bots, no saved settings, `Open chamber` with two screens, 256 pilots and 12 visible. No seed data is needed.
- The web drives use English on a 1280-pixel desktop. The offline drives are `desktop` (English), `mobile` (French, touch, reduced motion), `fallback` (English with WebGL turned off, so 2D graphics) and `memory` (English, several bots and tabs).

## Features

| Feature | Web | Offline |
| --- | --- | --- |
| [Training](training.md) | `saves`, `replay` | `desktop`, `mobile`, `fallback`, `memory` |
| [Recorded flights](recorded-flights.md) | `replay` | `desktop`, `mobile`, `fallback`, `memory` |
| [Saved bots](saved-bots.md) | `saves`, `replay` | `desktop`, `mobile`, `fallback`, `memory` |
| [Display, language and credits](display-and-credits.md) | `saves` for credits and fonts | `desktop`, `mobile`, `fallback` |
| [Workshop and profile](workshop-and-profile.md) | Not driven | `desktop`, `mobile`, `fallback` |

A change to `App.vue`, `Training.vue`, `session.ts` or `training.worker.ts` can affect every feature, so run everything. For an engine change, add [parity](../../../../frontend/verification/parity/README.md) twice: `--routes` for the scrolling courses that new bots fly, and `--recovery` for one-room saves. Neither covers the other.

## Keeping the map current

Each file has the same four sections: sub-features, how a player gets there, how to drive it, and gotchas. When a screen gains an entry point or a label changes, update its file and the check that drives it in the same change.
