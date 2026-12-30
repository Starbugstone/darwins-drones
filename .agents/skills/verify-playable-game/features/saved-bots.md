# Saved bots

Each named bot keeps its trained population and scores in the browser. A player can reload, resume an unfinished level, start the next one or switch bots.

## Sub-features

- `save-reload` keeps the bot, its count and its scores after a reload.
- `save-next` trains the saved population in a new level.
- `save-resume` continues an unfinished level.
- `save-many` names, renames and switches bots.
- `save-failure` keeps progress in the tab when the browser cannot save, and offers a retry.
- `save-separate` keeps the web and offline saves apart.

## How to get to it (user POV)

- Look for `Saved here` in `Bot memory`, then reload the page.
- Choose `Next level`, or `Resume this level` for an unfinished one.
- Use `Saved bot`, `+ New bot` and `Rename` in `Bot memory`.
- Choose `Retry save` or `Retry loading bots` when a warning offers it.

## Driving it with game-verify

Preconditions: the baseline.

- **Reload on the web.** Run `"$G" web "$RUN" saves`. The same bot ID, origin and score row return, and no worker starts by itself.
- **Continue on the web.** Run `"$G" web "$RUN" replay`. After a reload, `Next level` shows `Generations inherited · 2`, one unchanged pilot and a lifetime count of 3 for the same bot.
- **Keep versions apart.** The same drive opens the offline file in the same browser profile. It has no saved bot.
- **Resume a level.** Run `"$G" offline "$RUN" memory`. A second tab resumes a paused level and gets the same scores as the original. The older tab then reports `Another tab changed this bot` and leaves the save intact.
- **Fail and retry.** The same drive makes one save and one list read fail. `Storage full` and both retry buttons appear, and the progress is still there after the retry and a reload.
- **Resume after Stop.** Run `"$G" offline "$RUN" desktop`. The stopped level keeps its plan, rewards and scores through a reload, even with a different draft on screen.
- **Proof.** Look at `after-reload.png` and `next-level.png` in `web-replay/`, then `memory-interrupted.png`, `memory-two-bots.png` and `memory-unsaved.png`.

## Gotchas

- Wait for `Saved here` before reloading. `Training complete` can appear first.
- The first save of a new level replaces the old population. Scores remain, but those pilots are gone.
- Saves belong to one address or file and one browser profile. Another port, folder or file name starts empty.
- A reload clears recordings and training rates, not scores.
- Resume, several tabs and storage failures are driven only in the offline version.
