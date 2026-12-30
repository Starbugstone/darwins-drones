# Arcade UI feature map

This map covers the mock screens in `arcade/`. For the playable game, use [its own map](../../verify-playable-game/features/README.md).

Read this index first, then the file for the feature you changed.

## Baseline

- Launch a run and set `V`, `RUN` and `EVIDENCE` as [the skill](../SKILL.md#launch) describes. `"$V" doctor "$RUN"` must pass.
- Every drive starts in a new browser context: English, no saved settings, no demo profile. No seed data is needed.
- `composed` is the full arcade. `solo` adds `?solo` to the address, which hides Studio, Standings and Profile even when they exist.

## Features

| Feature | Smoke | Probe |
| --- | --- | --- |
| [Menus and settings](menus-and-settings.md) | `solo`, `composed` | `shell` |
| [Studio tile gallery](tile-gallery.md) | `composed`, `tiles` | `studio` |
| [Demo profiles and standings](profiles-and-standings.md) | `composed`, `club` | `profile` |
| [Replay and results](replay-and-results.md) | `solo`, `composed` | `replay` |
| [Keyboard, contrast and mobile](accessibility.md) | `solo`, `composed` | `a11y` |

A change to `arcade/app.js`, `arcade/index.html` or `arcade/style.css` can affect every feature, so run everything.

## Checks without a browser

These cover structure, wording in both languages and state changes. They do not replace a browser run. Run each only if its files exist. The `node --test` files need Node 22.7 or newer, because they import the arcade's `.js` files as ES modules:

```sh
node --test arcade-tests/tiles.test.mjs arcade-tests/club.test.mjs
local-arcade/check.sh
```

## Keeping the map current

Each file has the same four sections: sub-features, how a player gets there, how to drive it, and gotchas. When a screen gains an entry point or a label changes, update its file and the matching probe in the same change.
