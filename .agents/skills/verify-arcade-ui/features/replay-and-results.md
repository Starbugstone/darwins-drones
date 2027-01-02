# Replay and results

Replay presents one prewritten run as four timed cards, then opens Results. It is a slideshow of fixed numbers. No race is simulated. The game's recorded flights are a [different feature](../../verify-playable-game/features/recorded-flights.md).

## Sub-features

- `replay-play` shows Split 1, Split 2, Split 3 and Finish, then opens Results.
- `replay-pause` waits after `Pause`, and while Settings is open.
- `replay-skip` opens Results at once.
- `replay-still` shows a table instead when motion is reduced.
- `results-read` shows rank, time, gain and the split table.

## How to get to it (user POV)

- Choose `Watch replay` or `Run result` on the home screen. `Personal best` and `Time saved` compare the run with the same pilot’s previous best.
- Open `/#replay` or `/#results`.
- Choose `Replay` on the result screen. With reduced motion, both this link and `Watch replay` on home read `Split times`. The table has a `View result` link.

## Driving it with arcade-verify

Preconditions: the baseline.

- **Let it play.** Run `"$V" probe "$RUN" replay`. The cards advance in order and Results opens with its heading focused. The table ends with Finish at `01:08.420`.
- **Pause it.** The same probe chooses `Pause`, and `Split 1` stays. After `Resume`, `Split 2` appears. It also stays while Settings is open.
- **Change motion while watching.** The same probe switches the device's reduced motion on and off at 320 pixels. The result link keeps focus as its label changes between `Skip to result` and `View result`. If the focused `Pause` or `Resume` goes away, focus moves to the heading, which is on screen. Results does not open, and the replay returns to the same card, still paused if it was.
- **Leave and return.** The same probe chooses `Replay`, `Skip to result` and `Arcade home`.
- **Use the keyboard and reduced motion.** Run `"$V" smoke "$RUN" solo`. Tab reaches `Watch replay` and Enter opens it. On the narrow pass, Tab reaches `Split times` and Enter opens a four-row table without a `Pause` button.
- **Read it in French.** The same smoke run opens `Résultat`. The narrow pass follows `Temps de passage`, then `Voir le résultat`. Check the decimal comma in `01:08,420` in `solo-*-fr-results.png`.
- **Proof.** Look at `probe-replay/paused.png`, `probe-replay/results-after-autoplay.png` and `smoke-solo/solo-narrow-replay.png`.

## Gotchas

- Each card lasts 3.5 seconds. The probe advances the browser's clock instead of waiting, so time it by hand if you change the pace.
- Both screens must show `Mock data`.
- Split 1 is slower than the previous best on purpose.
- Particles and confetti are decorative. Compare them by eye.
