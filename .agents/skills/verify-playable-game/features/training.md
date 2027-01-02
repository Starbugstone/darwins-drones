# Training

A player picks a cave, rewards and a budget, then watches generations of pilots train on their own device.

## Sub-features

- `first-training` follows a new guest from reward cards through selection and varied copies to the comparison.
- `train-start` trains a new bot and shows its progress and scores.
- `train-pause` pauses, resumes and stops a run.
- `train-course` chooses a course, its length and, in `Custom`, each section.
- `train-rewards` offers one or two reversible goals for a level. Only the selected cards score. Advanced weights are disabled.
- `train-memories` revisits earlier levels with their own cards on the third flight.
- `train-exam` picks the champion at the end of the level. `What changed` compares the bot before and after the level in a separate set of 16 caves.
- `train-visible` changes how many pilots are shown without changing the training.

## How to get to it (user POV)

- Open the game, or choose `Training` or the logo in the header.
- With an empty guest slot, select `Cards` in the guide to change the reward. Use the lit steps to review a hint or `Skip guide` to dismiss it. The full plan has `Replay first training guide`. After two or more generations, `Test 16 new caves` opens `What changed`.
- Choose `Teach Pip to fly` below the cave. Use `Change plan` and then `Train` with a saved bot. The detailed desktop controls use `Start training` and `Next level`. Pause before choosing `Stop` on a phone.
- Open the cave or scoring cards directly. Choose `Advanced tuning` in the desktop `Plan` panel or `Full plan` on a phone to change `Pilots per generation` and `Generations`. The plan is locked while pilots train.
- Choose `Build a cave` beside Custom or on the phone’s first choice screen. Pick a numbered room and a shape. Choose its difficulty and obstacle. Try `Another example`, then `Save here` and `Use this course`.
- Open the two card slots. Drag a card into a slot or select both in turn. Use `?` for help. Read the goal below each name. Select a placed card to flip it. Check the new goal and red border in `next-goals`. The turn animates unless motion is reduced. Adjust Balance when both slots are full.
- After training, look below the cards in `Plan` or tap `Training memories` at the top of `Where next?`. Use `Add memory` to pick two earlier levels. Check the third flight changes between the two generation previews. Use `Remove` to clear each slot.
- Change `Visible pilots` beside the playback controls. On a phone it is in `Flight options`, and in `Plan` until the first flight. Look for `Pace` in the dock on a wide screen or `Training pace` in the plan on a narrower one.
- Compare the generation in the dock with the recorded flight. Check the mix of kept, varied and fresh pilots, and open `Results` for the finishes and where the points came from.

## Driving it with game-verify

Preconditions: the baseline.

- **Train on the web.** Run `"$G" web "$RUN" saves`. No worker starts before `Start training`. Then one generation reaches `Training complete`, with one score row on `Record`. `replay` opens `Plan` by keyboard, and `Escape` closes it and returns to its button.
- **Train while the host refuses.** Run `"$G" web "$RUN" requests`. After the page and its script, the server answers 429 to everything. Training, `Next level` and `Brain` still work, and each starts its own worker. Each level's save goes through a short worker too. A reload fails until the server answers again, then the saved bot returns and trains.
- **Pause, resume and stop.** Run `"$G" offline "$RUN" desktop`. `Pause training` freezes the count, `Resume` continues the same worker and `Stop` offers both `Next level` and `Resume this level`.
- **Plan a cave.** The same drive builds a `Custom` cave from five options per section and checks that the worker flies that plan. `memory` goes up to six screens.
- **Fly a vertical cave.** Run `"$G" offline "$RUN" vertical`. It picks two rooms in the full plan of a desktop, then three in the simple choice of a phone. Every recording holds the rooms of that length, and a reload keeps the course.
- **Check cards.** Run `"$G" offline "$RUN" cards`. Both desktop and touch train with Explorer and Bullseye. Check the first hint and the body warning in `guide-start`, then the test offer in `guide-test`. Compare the dots with the counts and the 16 distance tiles in each `what-changed` picture. Reloading a saved bot must leave the guide closed.
- **Change the balance.** The next level checks Armour with reversed Steady Flight at half strength and reloads both slots.
- **Keep practising.** The `cards` drive selects the first memory, reloads, adds a second and checks both reports after training. Compare `two-memories` and `memory-results` on desktop and touch.
- **Build a room course.** The same `cards` drive saves and reloads a three-room design, trains with both memories, resumes, then extends it to six rooms with nine checkpoints. Check `room-builder`, `ice-descent`, `room-six`, `room-zoom` and `room-replay` for desktop and touch. The worker must fly the selected rooms and obstacles. `parity --rooms` also compares a preview and a recorded cave with the same seed.
- **Hide the group.** `desktop` changes `Visible pilots` to 0 during training. `Group graphics off` appears and generations keep completing.
- **Proof.** Look at `desktop-training.png`, `desktop-custom.png`, `desktop-graphics-off.png` and `cards-touch-next-goals.png`. For vertical caves, look at `vertical-group.png`, `vertical-whole-cave.png` and `vertical-phone.png`.

## Gotchas

- Training results are random. Check that counts agree, not that a pilot finishes.
- The `memory` drive selects `Eco`. Try `Maximum` by hand and check that training continues with group graphics off.
- `First flight` has full-height gates. Finishes there do not show learning.
- Training stops when the tab closes.
