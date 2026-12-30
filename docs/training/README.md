# Training in Darwin's Drones

[Train your first bot](first-run.md) in a two-screen **Open chamber**. If you need the local game file, [build the offline game](build.md) first.

## What generation 1 means

For a new bot, **Fresh start · 0 prior generations** means every pilot started with random weights. **Resume this level** restores the same plan, population, and random sequence at the [latest available checkpoint](bot-memory.md#which-population-starts-a-level). Training continues with the next generation.

**Next level** starts at generation 1 with a fresh training seed. The bot keeps its lifetime count and uses its trained pilots as parents. Check **Generation 1 training** to see [how the level began](bot-memory.md#how-experience-changes-the-next-level).

## Which flight you are watching

Training can advance while **Group** plays an [earlier recording](architecture.md#why-the-visible-count-can-change-during-training). **Show latest group** skips to the newest one.
To [hold the last frame](architecture.md#how-to-hold-a-frame), focus **Playback position** and press End.

In **Compare**, the baseline is **First champion · Gen 1** for a new bot or **Previous champion** after **Next level**. The [champion labels](architecture.md#which-champions-you-are-watching) describe the pair on screen. Select [**Load latest replay**](first-run.md#compare-while-training-continues) to switch when a newer pair arrives.

The [replay cave](first-run.md#compare-the-test-flights) is separate from the eight test caves. Replays never affect selection.

## Plan your next run

- [Set the training budget and visible count](levels.md#set-the-training-budget).
- [Choose a training pace](architecture.md#what-sets-the-pace) and [check training speed and playback frame rate](first-run.md#check-training-speed).
- [Turn a time penalty into a reward](first-run.md#try-a-negative-reward-multiplier).
- Choose [**Fully random** for the whole cave](levels.md#let-the-game-choose-the-whole-cave) or [**Custom** for five paths per section](levels.md#design-a-cave-section-by-section).
- [Unlock longer caves for a bot](levels.md#choose-the-length). New levels span two to six screens. [Older single-room saves](bot-memory.md#which-saves-are-compatible) keep their original format on resume.
- [Check how much each checkpoint earns](levels.md#check-the-score).
- [Resume a saved level or start the next one](bot-memory.md#which-population-starts-a-level).
- [Retry a failed save](bot-memory.md#what-to-do-if-a-save-fails).
- [Check which profile and display choices the browser remembers](bot-memory.md#what-survives-a-reload).

## How training works

- [How a pilot uses its neural network](neural-network.md)
- [How scores shape the next generation](evolution.md)
- [How the game runs training locally](architecture.md)
- [Render the training diagrams](build.md#render-the-training-diagrams)

## Read the results

To [repeat the two-screen study](../../tools/experiment/README.md#choose-the-commit), use commit `7d2aa33e7d72ae670a2aab3f523e1a14eaffd11d` and Node 24.19.0 in a separate clone. The [build guide](build.md#repeat-the-two-screen-study) explains which results you can check.

G3 and G4 identify cave generators. **Gen 1** identifies the first generation of pilots in a level.

- [See what the public rerun reproduced](results.md#what-the-public-rerun-reproduced) and [compare the six log hashes](../../tools/experiment/README.md#compare-the-six-logs).
- [See what changed when the same bot trained with graphics off](results.md#does-drawing-fewer-pilots-change-training)
- [Check training speed and replay smoothness on two and six screens](results.md#offline-player-speed)
- [Trace the first pilot's flight and see what the replay could verify](results.md#a-recorded-first-run-in-open-chamber)
- [Compare G3 single rooms and G4 scrolling caves](results.md#single-rooms-and-scrolling-caves)
- [Check first attempts and compare breeding with random search on two screens](scrolling-study.md)
- [See how a saved population performed on Wide bend](results.md#starting-wide-bend-with-a-saved-population)
- [Compare training settings and networks in single rooms](single-room-study.md)
