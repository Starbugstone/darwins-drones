# Workshop and profile

Workshop changes how Pip looks. Profile holds a guest nickname that can be remembered in this browser, and says what an account will add. Neither changes how a bot flies.

## Sub-features

- `look-edit` edits and applies a look.
- `look-use` puts the look on the bot.
- `account-preview` says that accounts are not open yet and what they will add.
- `profile-edit` sets a nickname.
- `profile-remember` keeps or forgets the profile in this browser.

## How to get to it (user POV)

- Choose the bot's name in the header, then the `Workshop` tab, or open `#/workshop`.
- Choose `Profile` in the header, or open `#/profile`.
- Choose `Put this look on` in `Workshop`, or `Use workshop look` in the `Bot` panel.
- After a saved generation, follow the link to the future account in `Results`, the `Bot` panel or the dock.

## Driving it with game-verify

Preconditions: the baseline.

- **Edit a look and nickname.** Run `"$G" offline "$RUN" desktop`. It saves the look `Nova` with the `Lagoon` palette and the nickname `Orion`, and both headings update.
- **Use the look.** The same drive returns to `Training` and chooses `Use workshop look` in the `Bot` panel. The portrait changes. The bot keeps its name, ID, scores and open recording.
- **Read about accounts.** The same drive follows the invitation to `Profile`. There is no form to fill in.
- **Use the look from Workshop.** No drive chooses `Put this look on`. Try it by hand if you change it.
- **Remember and forget a profile.** No game drive does this. The [offline preview checks](../../../../preview-checks/README.md) cover the same editors on their standalone pages. Try it by hand in the game if you change it.
- **Proof.** Check `finished: true` and the `look` text in `offline-desktop/journey/report.json`. The drive takes no Workshop or Profile screenshot, so open both by hand after a visual change.

## Gotchas

- The editors live in `workshop-preview/` and `profile-preview/`. A change there reaches the game, so test both.
- The pages in those folders are previews. A pass there does not show that the game uses the result.
- On the web, `requests` only opens both pages and checks that their fonts and pictures load. The editor pictures are inside the page and its script, so the build stops if one becomes a separate file.
