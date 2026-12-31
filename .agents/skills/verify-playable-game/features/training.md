# Training

A player picks a cave, rewards and a budget, then watches generations of pilots train on their own device.

## Sub-features

- `train-start` trains a new bot and shows its progress and scores.
- `train-pause` pauses, resumes and stops a run.
- `train-course` chooses a course, its length and, in `Custom`, each section.
- `train-rewards` tunes rewards, including negative values.
- `train-visible` changes how many pilots are shown without changing the training.

## How to get to it (user POV)

- Open the game, or choose `Training` or the logo in the header.
- Choose `Start training` in the dock below the cave. On a phone it reads `Teach Pip to fly`, with the bot's name. With a saved bot the button reads `Next level`.
- Open `Plan` to change the course, rewards, `Pilots per generation` and `Generations`. It is locked while pilots train.
- Change `Visible pilots` beside the playback controls. On a phone it is in `Flight options`, and in `Plan` until the first flight. `Training pace` is in the dock on a wide screen and in `Plan` on a narrower one.
- Watch the generation count in the dock, and open `Results` for the finishes and where the points came from.

## Driving it with game-verify

Preconditions: the baseline.

- **Train on the web.** Run `"$G" web "$RUN" saves`. No worker starts before `Start training`. Then one generation reaches `Training complete`, with one score row on `Record`. `replay` opens `Plan` by keyboard, and `Escape` closes it and returns to its button.
- **Train while the host refuses.** Run `"$G" web "$RUN" requests`. After the page and its script, the server answers 429 to everything. Training, `Next level` and `Brain` still work, and each starts its own worker. Each level's save goes through a short worker too. A reload fails until the server answers again, then the saved bot returns and trains.
- **Pause, resume and stop.** Run `"$G" offline "$RUN" desktop`. `Pause training` freezes the count, `Resume` continues the same worker and `Stop` offers both `Next level` and `Resume this level`.
- **Plan a cave.** The same drive builds a `Custom` cave from five options per section and checks that the worker flies that plan. `memory` goes up to six screens.
- **Fly a vertical cave.** Run `"$G" offline "$RUN" vertical`. It picks two rooms in the full plan of a desktop, then three in the simple choice of a phone. Every recording holds the rooms of that length, and a reload keeps the course.
- **Tune rewards.** The same drive types and pastes `-0.5` and `-0,5` and blocks invalid values. `mobile` does it in French.
- **Hide the group.** The same drive changes `Visible pilots` to 0 during training. `Group graphics off` appears and generations keep completing.
- **Proof.** Look at `desktop-training.png`, `desktop-custom.png`, `desktop-graphics-off.png` and `mobile-pasted-reward.png`. For vertical caves, look at `vertical-group.png`, `vertical-whole-cave.png` and `vertical-phone.png`.

## Gotchas

- Training results are random. Check that counts agree, not that a pilot finishes.
- `Training pace` is not changed by any drive. Try `Eco` and `Maximum` by hand if you change it.
- `First flight` has full-height gates. Finishes there do not show learning.
- Training stops when the tab closes.
