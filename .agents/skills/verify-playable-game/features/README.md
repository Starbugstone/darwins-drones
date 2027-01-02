# Playable game feature map

Read this index first, then the file for the feature you changed.

## Baseline

- Launch a run and set `G`, `RUN` and `EVIDENCE` as [the skill](../SKILL.md#launch) describes. `"$G" doctor "$RUN"` must pass.
- Every drive starts in a new browser profile: no bots, no saved settings, `Open chamber` with two screens, 256 pilots and 12 visible, and sound on. The browser holds the sound back until the first gesture. No seed data is needed.
- The web drives use English on a 1280-pixel desktop. The offline drives are `desktop` (English), `mobile` (French, touch, reduced motion), `fallback` (English with WebGL turned off, so 2D graphics), `memory` (English, older saves and several tabs), `vertical` (English, vertical caves on a desktop and a phone) and `cards` (English desktop and French touch).

## Finding your way

| Page | Address | What is there |
| --- | --- | --- |
| Training | `#/` | The cave, the playback controls and the dock, with the `Plan`, `Results` and `Bot` panels |
| Brain | `#/bot` | The network of the saved champion |
| Record | `#/bot/record` | Generation scores for the current level, test caves and recorded readings |
| How Pip learns | `#/learn` | An interactive lesson using a sample or the saved champion |
| Workshop | `#/workshop` | Flight body, stats, outfits and reactions |
| Profile | `#/profile` | The guest nickname and account information |

Choose **Garage** or the bot’s name to open the Workshop. **Inspect** opens Record, with Brain beside it. **Learn** opens the guide. The logo leads back to Train. On phones use **Menu** for these destinations and Profile. On desktop open **Advanced tuning** inside Plan to change the training budget.

On a desktop the panels are closed at first. The bot, `Plan` and `Results` buttons in the dock open them, and `Escape` or the open panel's own button closes them. On a phone the panels open over the cave and close with Back, Escape, the cross or a tap outside. Start with `Change` for the course and cards, or open `Menu` for `Your bot`. A closed panel stays in the page, so open it before you fill a field, and never take its hidden text as proof that a player can see it.

## Features

| Feature | Web | Offline |
| --- | --- | --- |
| [Training](training.md) | `saves`, `replay`, `requests` | `desktop`, `mobile`, `fallback`, `memory`, `vertical`, `cards` |
| [Recorded flights](recorded-flights.md) | `replay` | `desktop`, `mobile`, `fallback`, `memory`, `vertical` |
| [Record, Brain and How Pip learns](network-and-record.md) | `replay`. `saves` reads one score on Record. `requests` opens Brain | `desktop`, `mobile`, `fallback`, `memory`, `vertical` |
| [Saved bots](saved-bots.md) | `saves`, `replay`, `requests` | `desktop`, `mobile`, `fallback`, `memory`, `vertical` |
| [Display, sound, language and credits](display-and-credits.md) | `saves` for credits and fonts, `replay` for cave motion | `desktop`, `mobile`, `fallback` |
| [Workshop and profile](workshop-and-profile.md) | `requests` opens both, no more | `desktop`, `mobile`, `fallback`, `memory` |

A change to `App.vue`, `Training.vue`, `shell/`, `session.ts` or `training.worker.ts` can affect every feature, so run everything. For an engine change, add [parity](../../../../frontend/verification/parity/README.md) three times: `--routes` for the scrolling courses that new bots fly, `--rooms` for vertical caves, and `--recovery` for one-room saves. None covers another.

## Keeping the map current

Each file has the same four sections: sub-features, how a player gets there, how to drive it, and gotchas. When a screen gains an entry point or a label changes, update its file and the check that drives it in the same change.
