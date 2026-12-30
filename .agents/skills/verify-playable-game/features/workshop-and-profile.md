# Workshop and profile

Workshop changes how Pip looks. Profile holds a guest nickname that can be remembered in this browser. Neither changes how a bot flies.

## Sub-features

- `look-edit` edits and applies a look.
- `look-use` copies the look to the selected bot.
- `profile-edit` sets a nickname.
- `profile-remember` keeps or forgets the profile in this browser.

## How to get to it (user POV)

- Choose `Workshop` or `Profile` in the header, or open `#/workshop` or `#/profile`.
- Choose the portrait under `Training plan` to open Workshop.
- Choose `Use workshop look` in `Training`.

## Driving it with game-verify

Preconditions: the baseline.

- **Edit a look and nickname.** Run `"$G" offline "$RUN" desktop`. It saves the look `Nova` with the `Lagoon` palette and the nickname `Orion`, and both headings update.
- **Use the look.** The same drive returns to `Training` and chooses `Use workshop look`. The portrait changes. The bot keeps its name, ID, scores and open recording.
- **Remember and forget a profile.** No game drive does this. The [offline preview checks](../../../../preview-checks/README.md) cover the same editors on their standalone pages. Try it by hand in the game if you change it.
- **Proof.** Check `finished: true` and the `look` text in `offline-desktop/journey/report.json`. The drive takes no Workshop or Profile screenshot, so open both by hand after a visual change.

## Gotchas

- The editors live in `workshop-preview/` and `profile-preview/`. A change there reaches the game, so test both.
- The pages in those folders are previews. A pass there does not show that the game uses the result.
- The web version is not driven here. Its editor pictures load as separate files.
