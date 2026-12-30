# Training in Darwin's Drones

These guides describe the game built from commit `099b22c7b94df1ef35c72c2a01b1512261e7a464`. They were last compared with that source on 30 December 2026. The [preprod site](../../README.md#play-in-your-browser) can serve another version, so [check which one you have open](#which-version-you-are-playing). Before a release, run the [release checks](../project-brief.md#before-the-first-release).

[Train your first bot](first-run.md) in a two-screen **Open chamber**. If you need the local game file, [build the offline game](build.md) first. New to the screen? [Find the three panels](first-run.md#find-the-three-panels).

## Which version you are playing

Look at the links at the top of the page.

| Links beside the logo | In French | What you have |
| --- | --- | --- |
| **Training**, your bot's name, **Profile** | **Entraînement**, your bot's name, **Profil** | The newer layout. Follow these guides. |
| **Training**, **Workshop**, **Profile** | **Entraînement**, **Atelier**, **Profil** | The first playable game. It has no **Brain** page, health switch, or one-bot limit. |

In the newer layout, **Choose a bot** replaces the name if this browser holds several bots and you haven't [picked one](bot-memory.md#one-bot-without-an-account).

If you have the older layout, you can keep playing. To use the screens in these guides, [build the offline game](build.md). It keeps its saves apart from the site's. Don't clear the site's data to look for an update, because that erases your bots.

### Find the exact version

If you built the game, use the commit that the [build guide](build.md#prepare-a-private-build-directory) printed. For preprod, start from the site itself.

1. Open [`/release.txt`](https://preprod.darwins-drones.starbugstone.com/release.txt). Copy the first 40 characters. They name the commit that deployed the site, which can be newer than the game.
2. In a clone of this repository, put that commit between the quotes and run this block.

	```sh
	deployed=''
	git fetch origin develop
	git show "${deployed:?Paste the commit from release.txt}:scripts/build-preprod.sh" | grep '^revision='
	```

3. Compare the result with the commits below.

| Game source | Version |
| --- | --- |
| `c91899a017e51726268e0fa40181c6942fb61261` | The newer layout, with Pip in 3D and locked rewards in **Workshop** |
| `099b22c7b94df1ef35c72c2a01b1512261e7a464` | The newer layout described here |
| `914cf3692be9328b257d3c8c479bc3e7add41040` | The first playable game, with the older layout |

If step 2 prints nothing, or a commit that isn't listed, go by the links at the top of the page.

The deployment guide at the deploying commit names the same source under [Keeping the preview fixed](../deployment.md#keeping-the-preview-fixed). The copy on another branch can name a game that isn't on the site yet. These steps also work after a rollback, because each release keeps its own marker.

## Find the newer screens

| To do this | Follow these steps | In French |
| --- | --- | --- |
| [Open the network](network-inspector.md#open-the-network) | Complete a generation, then select your bot's name at the top. **Brain** opens first. | **Cerveau** |
| [See what changed](network-inspector.md#read-a-change-between-champions) | In **Brain**, select **Compare winners**, then **Matrix**. Select a square and read **Chosen difference**. | **Comparer les vainqueurs**, **Matrice**, **Écart choisi** |
| [Hide the health display](pip-reactions.md#hide-the-health-display) | Open **Display settings** and clear **Show health bar**. | **Affichage**, **Afficher la barre de vie** |

A new bot has no earlier champion to compare until generation 2. **Brain** leaves a reading blank if the flight didn't record it.

## What generation 1 means

For a new bot, **Fresh start · 0 prior generations** means every pilot started with random weights. **Resume this level** restores the same plan, population, and random sequence at the [latest available checkpoint](bot-memory.md#which-population-starts-a-level). Training continues with the next generation.

**Next level** starts at generation 1 with a fresh training seed. The bot keeps its lifetime count and uses its trained pilots as parents. Check **Generation 1 training** on your bot's **Record** page to see [how the level began](bot-memory.md#how-experience-changes-the-next-level).

## Which flight you are watching

Training can advance while **Group** plays an [earlier recording](architecture.md#why-the-visible-count-can-change-during-training). **Show latest group** skips to the newest one.
To [hold the last frame](architecture.md#how-to-hold-a-frame), focus **Playback position** and press End.

In **Compare**, the baseline is **First champion · Gen 1** for a new bot or **Previous champion** after **Next level**. The [champion labels](architecture.md#which-champions-you-are-watching) describe the pair on screen. Select [**Load latest replay**](first-run.md#compare-while-training-continues) to switch when a newer pair arrives.

Pip's portrait reacts to events in the flight you are watching. [Read her reactions and turn on sound](pip-reactions.md).

The [replay cave](first-run.md#compare-the-test-flights) is separate from the eight test caves. Replays never affect selection.

## Plan your next run

- [Set the training budget and visible count](levels.md#set-the-training-budget).
- [Choose a training pace](architecture.md#what-sets-the-pace) and [check training speed and playback frame rate](first-run.md#check-training-speed).
- [Turn a time penalty into a reward](first-run.md#try-a-negative-reward-multiplier).
- Choose [**Fully random** for the whole cave](levels.md#let-the-game-choose-the-whole-cave) or [**Custom** for five paths per section](levels.md#design-a-cave-section-by-section).
- [Unlock longer caves for a bot](levels.md#choose-the-length). New levels span two to six screens. [Older single-room saves](bot-memory.md#which-saves-are-compatible) keep their original format on resume.
- [Check how much each checkpoint earns](levels.md#check-the-score).
- [Tell a better score from better flying](first-run.md#check-for-improvement-on-fresh-caves).
- [Resume a saved level or start the next one](bot-memory.md#which-population-starts-a-level).
- [Retry a failed save](bot-memory.md#what-to-do-if-a-save-fails) or [play without saving](bot-memory.md#play-without-saving).
- [See what one guest bot means, or start over with a new one](bot-memory.md#one-bot-without-an-account).
- [Rename a bot](bot-memory.md#rename-a-bot).
- [Check which profile and display choices the browser remembers](bot-memory.md#what-survives-a-reload).

## How training works

- [Explore the weights of your saved champion](network-inspector.md), then [read one weight](network-inspector.md#read-one-weight) or [check which champion is the reference](network-inspector.md#check-which-champion-is-the-reference)
- [How a pilot uses its neural network](neural-network.md)
- [How scores shape the next generation](evolution.md)
- [How the game runs training locally](architecture.md)
- [Render the training diagrams](build.md#render-the-training-diagrams)

## Read the results

These results come from earlier versions of the game. Each page names the revision it tested.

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
