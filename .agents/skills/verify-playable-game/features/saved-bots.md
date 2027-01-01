# Saved bots

A guest has one active bot. The browser keeps its trained population and scores, so a player can reload, resume an unfinished level or start the next one. To start over, they erase the bot first.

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
- Choose `Change plan` then `Train` (`Next level` in the detailed desktop view), or `Resume this level` for an unfinished one.
- On a phone open `Menu` and choose `Your bot`.
- Choose `Rename` in the `Bot` panel.
- Choose `Start with a blank brain…` on the `Brain` page, in the `Bot` panel or in the notice above `Next level`. Then choose `Erase and start fresh`.
- One eligible older bot opens automatically. With several eligible older saves, the `Bot` panel opens by itself and asks `Which bot will you train?`.
- Choose `Try again`, `Retry save` or `Reload the page` when a warning offers it.
- If the game cannot check for existing bots, retry or confirm `Play without saving`. When the browser refuses storage outright, play starts in the tab automatically. Closing or reloading loses that temporary bot.
- When a save fails, choose `Open Bot` in the warning above the dock. It opens the `Bot` panel.

## Driving it with game-verify

Preconditions: the baseline.

- **Reload on the web.** Run `"$G" web "$RUN" saves`. The same bot ID, origin and score row return, and no worker starts by itself.
- **Continue on the web.** Run `"$G" web "$RUN" replay`. After a reload, `Next level` shows `Generations inherited · 2`, one unchanged pilot and a lifetime count of 3 for the same bot. The panel shows one bot, with no list and no `New bot` button.
- **Keep versions apart.** The same drive opens the offline file in the same browser profile. It has no saved bot and asks nothing about older ones.
- **Resume a level.** Run `"$G" offline "$RUN" memory`. A second tab resumes a paused level and gets the same scores as the original. The older tab then reports that another tab changed the bot, and the save stays intact.
- **Erase and start over.** The same drive opens the warning from the `Brain` page, cancels it with `Escape` and finds the save unchanged. Then it erases the bot, reuses its name and types a new one. The `desktop` drive starts from the notice. A tab still training the erased bot cannot bring it back.
- **Choose between older saves.** The `memory` drive puts two bots in the browser, as an earlier version could. Nothing trains until one is chosen. The other stays unchanged.
- **Fail and retry.** Use `memory` to check a refused write, a retry and recovery after reload. It also checks a failed read, full storage and play without saving.
- **Resume after Stop.** Run `"$G" offline "$RUN" desktop`. The stopped level keeps its plan, rewards and scores through a reload, even with a different draft on screen.
- **Proof.** Look at `after-reload.png` and `next-level.png` in `web-replay/`, then `memory-interrupted.png`, `memory-two-bots.png` and `memory-unsaved.png`.

## Gotchas

- Wait for `Saved here` before reloading. `Training complete` can appear first.
- The first save of a new level replaces the old population and starts a new score history. The lifetime generation count carries over.
- Web saves belong to one address, meaning the protocol, host and port, in one browser profile. Another page on that address shares them, and another port starts empty.
- Browsers differ on local files. Do not promise that a moved or renamed offline file keeps its saves, or that it loses them.
- A reload clears recordings and training rates, not scores.
- Choosing between older saves happens once. The others stay on the device, but a guest cannot switch to them later without erasing the current bot.
- The `memory` journey checks a retired brain. Its save stays inactive and a fresh bot takes its name, look and plan. For an unreadable bot that offers `Keep inactive and start over…`, check the confirmation by hand.
- `web requests` also restores the same bot in a second tab. Use `offline memory` for conflicting writes, erasing, older saves and storage failures.
