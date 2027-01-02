# Recorded flights

The game plays back flights that the worker recorded: a group from training, or two champions in a cave neither trained on.

## Sub-features

- `flight-group` plays pilots from a generation.
- `flight-compare` plays the first or previous champion beside the latest one.
- `flight-controls` plays, pauses, seeks and changes speed.
- `flight-camera` follows a pilot or shows the full course, with trails and sensors.
- `flight-reaction` shows how the selected pilot, or the latest champion, feels about the flight.
- `flight-pin` keeps the comparison you opened while training makes newer ones.
- Pip’s portrait follows the selected pilot in Group and the solid-line champion in Compare. It shows the reaction and remaining HP.
- Flight audio includes Pip’s voice, impacts, gates, cave ambience and the engine in Follow.

## How to get to it (user POV)

- Watch the group in `Training` once the scene reads `Recorded flight · Gen`.
- Under the portrait, use `Watch next pilot` to cycle through active pilots and `Watch leader` to jump to the leader. Both keep the same time. `Switch pilots automatically` in `Display settings` starts off. Turning it on reveals the pin. Reduced motion keeps switching manual.
- Under the portrait, turn on `Sensors` (off by default). Check the white arrow follows the selected pilot, including after switching. Only this pilot should have a thin contact outline and cyan and gold rays. Pink follows travel. Green aims at the next gate. Check the key in Flight options on phones. Turn off `Sensors` and check that the outline disappears while the arrow and jets stay in place.
- Choose `Compare flights` after a run, or `Compare` as soon as it is available.
- Use the play button, `Playback position` and `Playback speed` below the cave. Tap a checkpoint, finish, impact or zero HP mark to seek to it. Arrow keys move up to 100 ms and stop at intervening marks.
- Choose `Follow`, `Whole cave` or `Animated effects` on the cave. In a comparison, choose `Trails` or `Sensors` below it.
- On a phone the cave has only `Whole cave`. The rest is in `Flight options`, beside the timeline. It holds `Group`, `Compare`, the cameras, the speed and the visible pilots too.
- Look at the portrait in the corner of the cave for the reaction and HP. [Display settings](display-and-credits.md) can hide HP.
- Choose `Load latest replay` when a newer comparison arrives.
- Sound is on from the first gesture. Choose `Sound` on the flight panel to turn it off. Open `Sound settings` beside it for the five volume sliders. On a phone use the header for sound and `Menu` for volumes.

## Driving it with game-verify

Preconditions: the baseline. Each drive trains its own bot first.

- **Play on the web.** Run `"$G" web "$RUN" replay`. It pauses, chooses `Show latest group` if a newer one is waiting, and checks that the same recording stays open to the end. For the group and then the comparison, `Play flight` moves the position and changes the cave, `Pause playback` holds both still, and at 2× speed it reaches the end and offers `Replay flight`. The compared pictures leave out the portrait. With `Animated effects` off, only the flight is left to change the picture, and it still does.
- **Switch pilots.** The web replay checks that the first pilot stays selected, switches to the next pilot, enables automatic switching and tests the pin. It checks the leader’s number, HP, time and duration against the worker. Inspect `watch-leader` and `following-leader`.
- **Name the champions.** The same drive opens `Results` and checks `Same unseen cave`, `First champion · Gen 1` and `Latest champion · Gen 2`.
- **Check readings and cameras.** Run `"$G" offline "$RUN" desktop`. Commands and HP match the worker's recording at three times, and `Follow`, `Whole cave`, `Trails` and `Sensors` each change the scene.
- **Check the reaction.** The same drive compares the portrait at launch and at the end with the recorded ending and HP.
- **Keep the open comparison.** The same drive seeks to 55% and lets training continue. The pair and position stay until `Load latest replay` is chosen.
- **Watch with reduced motion.** Run `"$G" offline "$RUN" mobile`. Playback waits for `Lire le vol`. The touch check taps a timeline mark and checks the time, highlighted word and spoken value. Some flights have no marks.
- **Check Pip and sound.** The desktop, mobile and fallback drives revisit both endings, compare HP around recorded impacts when present, and identify collision and ending sounds during group playback. Inspect `group-ending`, `compare-ending` and `sound-settings` in the journey screenshots. The `sound` report lists the cues heard and the number of different portrait frames at the natural ending.
- **Proof.** Compare `comparison-start.png` with `comparison-playing.png` in `web-replay/`, then look at `desktop-pinned.png` and `desktop-compare-sensors.png`.

## Gotchas

- Recordings are not saved. After a reload, `Compare` is unavailable until the bot trains again. That is correct.
- In generation 1 of a new bot both champions are the same pilot. A continued level compares with the champion it inherited, so its first generation can show two different pilots.
- With group graphics off, a new comparison may arrive only when the level ends.
- Moving the position slider pauses playback. With automatic switching enabled, Group can change pilots after a three-second stall or after the crash reaction. Compare always ends with the solid-line champion.
- Seeking to the last frame shows the final expression. Play through the ending to see the motion. If the last tick includes a hit, Pip gasps before reacting to the outcome.
- Training signs follow the selected reward settings. Compare is unscored. Older single-room saves can only show a drop in HP once a pose records it.
- Sound is on unless the player turned it off, here or in the Workshop. That choice and the volume sliders are kept when local storage is available. The flight must be visible and playing to hear it.
- When a group flight ends by itself, a newer waiting group replaces it after the last reaction. Pause and choose `Show latest group` before comparing frames or lengths.
- The portrait and the scenery move during playback too. A changed screenshot does not show that the pilots moved.
- The scenery follows the playback clock, so a paused cave is completely still. That is correct.
- `arcade/` and `replay-preview/` have a scripted replay with fixed numbers. Passing there proves nothing here.
