# Record and Brain

`Record` lists generation scores for the current level. `Brain` opens the saved champion’s network. The [final exam](../../../../docs/training/evolution.md#the-final-exam) can replace the training leader without advancing the generation.

## Sub-features

- `record-scores` lists the scores of each generation and the test caves.
- `record-readings` shows the four jets, HP and memory at the paused moment of a comparison.
- `learn` explains each stage of training with the player’s saved bot. Expect Sample Pip before the first save, while no readable bot is selected or for vertical caves.
- `brain-weights` shows each of the 6,688 learned numbers.
- `brain-compare` shows what changed since the first or previous champion.
- `brain-memory` replays the 32 memory values during the recorded comparison flight.

## How to get to it (user POV)

- Open `Results` and choose `Open the full record`, or the `Record` tab on the bot's page.
- Expand `Results by generation` or `Replay memory` on Record.
- Choose the bot's name in the header and then `Brain`, or `Brain` in the `Bot` panel. On a phone `Brain` is also below the cave.
- From `Brain`, choose `How Pip learns` or visit `#/learn` directly.
- On `Brain`, choose `Learned weights`, `Compare winners` or `Short-term memory`.
- Choose a square under `Every weight`, or move between them with the `Column` and `Row` buttons, the arrow keys, `Home`, `End`, `Page Up` and `Page Down`.
- On a phone, choose `Inputs` or `Memory` above the map in `Short-term memory`.
- Choose `Back to training`. A paused comparison is still at the same moment.

## Driving it with game-verify

Preconditions: the baseline. Each drive trains its own bot first.

- **Read the network on the web.** Run `"$G" web "$RUN" replay`. Opening `Brain` starts a new worker with this build's engine inside, which stops once it has read the save. The bot ID, generation and lifetime count match the saved bot. One weight chosen by keyboard equals the number the worker sent, and in `Compare winners` the current and earlier values and their difference are right.
- **Follow a memory value.** The same drive pauses the comparison at half a second. `Record` and `Brain` show the same value for memory unit 4, from the same cave.
- **Reload.** The same drive finds the same weight after a reload. `Short-term memory` is unavailable, because the recording is gone.
- **Check more weights and moments.** Run `"$G" offline "$RUN" desktop`, or `mobile` for French and touch. They check three weights in different parts of the network, reach a bias with the `Column` and `Row` buttons and play the recorded memory. Before the first save, `Brain` says `No champion saved yet`.
- **Follow the lesson.** In `desktop` and `mobile`, open the `how-pip-learns` pictures. After reload the lesson uses the first brain if the save still holds it. Otherwise it can show the champion of the last level. The final exam count must match Results. Reduced motion hides `Fly both again`.
- **Proof.** Look at `record.png`, `brain.png`, `brain-weight.png` and `brain-memory.png` in `web-replay/`.

## Gotchas

- `Compare winners` is unavailable in the first generation of a new bot. A continued level compares with the winner it inherited.
- The saved champion may be absent from the group on screen. Brain starts its own timeline at zero. Check the champions and time before comparing readings with an older flight pinned in Record.
- `Brain` reads the save and not the pilots in training. When a newer generation is saved, it offers `View the newer champion`. No web drive covers this.
- `Record` rounds memory to two decimals. `Brain` keeps the recorded number.
- `Record` starts no worker. Go there first if you need to check that nothing else started one.
