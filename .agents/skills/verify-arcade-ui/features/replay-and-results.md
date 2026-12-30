# Replay and results

Replay presents one prewritten run as four timed cards, then opens Results. It is a slideshow of fixed numbers. No race is simulated. The game's recorded flights are a [different feature](../../verify-playable-game/features/recorded-flights.md).

## Sub-features

- `replay-play` shows Split 1, Split 2, Split 3 and Finish, then opens Results.
- `replay-pause` waits after `Pause`, and while Settings is open.
- `replay-skip` opens Results at once.
- `replay-still` shows a table instead when motion is reduced.
- `results-read` shows rank, time, gain and the split table.

## How to get to it (user POV)

- Choose `Watch replay` or `Results` on the home screen.
- Open `/#replay` or `/#results`.
- Choose `Replay` on Results.

## Driving it with arcade-verify

Preconditions: the baseline.

- **Let it play.** Run `"$V" probe "$RUN" replay`. The cards advance in order and Results opens with its heading focused. The table ends with Finish at `01:08.420`.
- **Pause it.** The same probe chooses `Pause`, and `Split 1` stays. After `Resume`, `Split 2` appears. It also stays while Settings is open.
- **Change motion while watching.** The same probe switches the device's reduced motion on and off at 320 pixels. `Skip to result` keeps focus both ways. If the focused `Pause` or `Resume` goes away, focus moves to the heading, which is on screen. Results does not open, and the replay returns to the same card, still paused if it was.
- **Leave and return.** The same probe chooses `Replay`, `Skip to result` and `Arcade home`.
- **Use the keyboard and reduced motion.** Run `"$V" smoke "$RUN" solo`. Tab reaches `Watch replay` and Enter opens it. The narrow pass uses reduced motion, so it shows a table and no `Pause`.
- **Read it in French.** The same smoke run opens `Résultats`. Times use a decimal comma, such as `01:08,420`; check this in `solo-*-fr-results.png`.
- **Proof.** Look at `probe-replay/paused.png`, `probe-replay/results-after-autoplay.png` and `smoke-solo/solo-narrow-replay.png`.

## Gotchas

- Each card lasts 3.5 seconds. The probe advances the browser's clock instead of waiting, so time it by hand if you change the pace.
- Both screens must show `Mock data`.
- Split 1 is slower than the previous best on purpose.
- Particles and confetti are decorative. Compare them by eye.
