# Saved bots

A guest has one bot. The browser keeps its trained population and scores, so a player can reload, resume an unfinished level or start the next one. To start over, they erase the bot first.

## Sub-features

- `save-reload` keeps the bot, its count and its scores after a reload.
- `save-next` trains the saved population in a new level.
- `save-resume` continues an unfinished level.
- `save-rename` renames the bot.
- `save-erase` erases the bot so that a new one can start.
- `save-older` asks which bot to keep when the browser holds several older saves.
- `save-failure` keeps progress in the tab when the browser cannot save, and offers a retry.
- `save-separate` keeps the web and offline saves apart.

## How to get to it (user POV)

- Open the `Bot` panel from the bot's button in the dock. Look for `Saved here`, then reload the page.
- Choose `Next level` in the dock, or `Resume this level` for an unfinished one.
- Choose `Rename` in the `Bot` panel.
- Choose `Start with a blank brain…` on the `Brain` page, in the `Bot` panel or in the notice above `Next level`. Then choose `Erase and start fresh`.
- With several older saves, the `Bot` panel opens by itself and asks `Which bot will you train?`.
- Choose `Try again`, `Retry save` or `Reload the page` when a warning offers it.
- When a save fails, choose `Open Bot` in the warning above the dock. It opens the `Bot` panel.

## Driving it with game-verify

Preconditions: the baseline.

- **Reload on the web.** Run `"$G" web "$RUN" saves`. The same bot ID, origin and score row return, and no worker starts by itself.
- **Continue on the web.** Run `"$G" web "$RUN" replay`. After a reload, `Next level` shows `Generations inherited · 2`, one unchanged pilot and a lifetime count of 3 for the same bot. The panel shows one bot, with no list and no `New bot` button.
- **Keep versions apart.** The same drive opens the offline file in the same browser profile. It has no saved bot and asks nothing about older ones.
- **Resume a level.** Run `"$G" offline "$RUN" memory`. A second tab resumes a paused level and gets the same scores as the original. The older tab then reports that another tab changed the bot, and the save stays intact.
- **Erase and start over.** The same drive opens the warning from the `Brain` page, cancels it with `Escape` and finds the save unchanged. Then it erases the bot, reuses its name and types a new one. The `desktop` drive starts from the notice. A tab still training the erased bot cannot bring it back.
- **Choose between older saves.** The same drive puts two bots in the browser, as an earlier version could. Nothing trains until one is chosen. The other stays unchanged.
- **Fail and retry.** The same drive makes one save and one read fail. The progress is still there after the retry and a reload.
- **Resume after Stop.** Run `"$G" offline "$RUN" desktop`. The stopped level keeps its plan, rewards and scores through a reload, even with a different draft on screen.
- **Proof.** Look at `after-reload.png` and `next-level.png` in `web-replay/`, then `memory-interrupted.png`, `memory-two-bots.png` and `memory-unsaved.png`.

## Gotchas

- Wait for `Saved here` before reloading. `Training complete` can appear first.
- The first save of a new level replaces the old population. Scores remain, but those pilots are gone.
- Web saves belong to one address, meaning the protocol, host and port, in one browser profile. Another page on that address shares them, and another port starts empty.
- Browsers differ on local files. Do not promise that a moved or renamed offline file keeps its saves, or that it loses them.
- A reload clears recordings and training rates, not scores.
- Choosing between older saves happens once. The others stay on the device, but a guest cannot switch to them later without erasing the current bot.
- A damaged save, or one from another version, is set aside and not erased. The `memory` journey drives a save from an older game. No drive covers a damaged one.
- Erasing, older saves, resume, several tabs and storage failures are driven only in the offline version.
