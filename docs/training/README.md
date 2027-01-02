# Training in Darwin's Drones

These guides describe the game in the same commit of this repository. The [preprod site](../../README.md#play-in-your-browser) can serve another version, so [check which one you have open](#which-version-you-are-playing). Before a release, run the [release checks](../project-brief.md#before-the-first-release).

Training prepares your bot for the [monthly challenge](../monthly-championship.md), one secret cave a month where bots compete for the fastest finish. The challenge isn't open yet.

[Train your first bot](first-run.md) in a two-screen **Open chamber**. If you need the local game file, [build the offline game](build.md) first. New to the screen? [Find the three panels](first-run.md#find-the-three-panels), or [find everything on a phone](first-run.md#find-everything-on-a-phone).

## Which version you are playing

Look at the links at the top of the page. A phone shows only your bot's name there. The other links are in **Menu**.

| Links beside the logo | In French | What you have |
| --- | --- | --- |
| **Train**, **Garage**, **Inspect**, **Learn** | **Entraîner**, **Garage**, **Inspecter**, **Apprendre** | The current layout. Follow these guides. |
| **Training**, your bot's name, **Profile** | **Entraînement**, your bot's name, **Profil** | The earlier layout with a separate bot page. |
| **Training**, **Workshop**, **Profile** | **Entraînement**, **Atelier**, **Profil** | The first playable game. It has no **Brain** page, health switch, or one-bot limit. |

In the newer layout, **Choose a bot** replaces the name if this browser holds several bots and you haven't [picked one](bot-memory.md#one-bot-without-an-account).

If you have the older layout, you can keep playing. To use the screens in these guides, [build the offline game](build.md). It keeps its saves apart from the site's. Don't clear the site's data to look for an update, because that erases your bots.

### Find the exact version

If you built the game, use the commit that the [build guide](build.md#prepare-a-private-build-directory) printed. For preprod, start from the site itself.

1. Open [`/release.txt`](https://preprod.darwins-drones.starbugstone.com/release.txt). Copy the first 40 characters. They name the commit that the game was built from.
2. In a clone of this repository, check out the version of the guides that you are reading. Put the commit from step 1 between the quotes and run this block. It compares the game on the site with the game that these guides describe.

	```sh
	deployed=''
	git fetch origin develop
	git log --oneline --left-right "${deployed:?Paste the commit from release.txt}...HEAD" -- \
		engine frontend/src arcade workshop-preview profile-preview
	```

	Each line is a change to the game. With `>`, the guides describe it but the site doesn't have it yet. With `<`, the site has it but these guides don't describe it. If no lines appear, both have the same game.

These steps also work after a rollback, because each release keeps its own marker. Preprod served a [pinned version](../deployment.md#how-a-game-reaches-preprod) until 30 December 2026. If the marker starts with `a334312a` or an older commit, its `scripts/build-preprod.sh` names the game's source after `revision=`. Use that commit in step 2.

## Find the newer screens

| To do this | Follow these steps | In French |
| --- | --- | --- |
| [Learn how her brain works](how-pip-learns.md) | In **Brain**, select **How Pip learns** beside the title. It works before you train a bot. | **Comment Pip apprend** |
| [Open the network](network-inspector.md#open-the-network) | Complete a generation, then select your bot's name at the top and choose **Brain**. | **Cerveau** |
| [See what changed](network-inspector.md#read-a-change-between-champions) | In **Brain**, select **Compare winners**, then **Matrix**. Select a square and read **Chosen difference**. | **Comparer les vainqueurs**, **Matrice**, **Écart choisi** |
| [See which jets are on](pip-reactions.md#read-the-four-jets) | Watch the puffs around Pip in the replay. For the power as a number, open **Replay memory** on **Record**. | **Mémoire en rediffusion** |
| [Read the timeline](pip-reactions.md#read-the-marks-on-the-timeline) | Look at the marks along **Playback position**. The key below names them. Select a mark to go there. | **Point franchi**, **Arrivée**, **Choc**, **Zéro PV** |
| [Hide the health display](pip-reactions.md#hide-the-health-display) | Open **Display settings**, or **Menu** on a phone, and clear **Show health bar**. | **Affichage**, **Menu**, **Afficher la barre de vie** |

A new bot has no earlier champion to compare until generation 2. **Brain** leaves a reading blank if the flight didn't record it.

## Look at Pip in the Workshop

Before you train, select **Choose body** (**Choisir le châssis**) in the training preview or the **Bot** panel. You can also select your bot's name at the top. The **Workshop** (**Atelier**) opens with a 3D preview. Try each **Flight body** (**Châssis**) with the same outfit. You can already change the outfit while the first 3D view loads.

| Body | How it flies | How it reacts |
| --- | --- | --- |
| **Pip** · Trainer | Starts selected. Balanced thrust and response. | Flops her ears and bounces twice. |
| **Miso** · Scout | A padded rover chassis reduces damage by 20%. The jets give 20% less thrust. | Leans in, bobs on the suspension and coos. |
| **Zip** · Racer | The twin turbines give 25% more thrust. They take longer to power up and slow down. | Winks and revs up for a dash. |
| **Luma** · Acrobat | Light wings respond fastest. Hits cost 20% more HP. | Beats four wings and spins a crystal. |

Everyone starts with **100 HP** and takes up the same space in flight. The bars compare each body to Pip at 100%. **Response** measures how quickly a jet changes power. A shorter **Hit damage** bar means a softer landing.

**Training locks the body to its brain.** [A different body needs a new bot](bot-memory.md#change-the-flight-body). You can still select **Edit look** (**Modifier le style**) to change your bot’s outfit.

Mix any of the **16 body colours** with any of the **eight scarf colours**. Try **Onyx** with a **Sky** scarf (**Ciel**), or **Cherry** with **Snow** (**Cerise** and **Neige**). Add a sprout or daisy, then swap the star for a heart, lightning bolt or gem. The whole outfit and screen expression work on all four bodies and leave the flight settings alone.

On a phone, scroll down to the choices. Your robot moves beside its name so you can still see the whole outfit. Tap that strip to return to the full-size view.

| To do this | Follow these steps | In French |
| --- | --- | --- |
| Turn her | Drag her, or focus her and use the arrow keys. Hold Shift for bigger steps. Home returns to the front. | Same keys |
| See one side | Select **Front**, **Side**, **Back**, **Top**, or **Under**. Select **Side** again for her other side. | **Face**, **Côté**, **Dos**, **Dessus**, **Dessous** |
| Say hello | Tap her, or focus her and press Enter. | Same key |
| Hold her still, or turn off the sound | Select **Pause** or **Sound**. You can still turn her while she's paused. **Sound** [covers the whole game](pip-reactions.md#set-the-sound). | **Pause**, **Son** |
| Try on a reward | Under **Rewards**, select **Try on**. Select **Take off** when you're done. | **Récompenses**, **Essayer**, **Retirer** |
| Dress your bot | Open **Garage** and choose an outfit. [See how Undo and saved looks work](bot-memory.md#change-its-look). | **Garage**, **Annuler**, **Copier dans le profil** |

With **Reduced motion**, she already stands still, so there's no **Pause**. Trying a reward on is only a preview. You can't save it or wear it in flight, and [nobody can earn one yet](../project-brief.md#what-can-unlock-a-reward).

Without WebGL, or with **Use 2D graphics** ticked, you see her flat portrait. You can't turn it, pause it, or try rewards on it. **Sound** still works, there and in the rest of the game.

## What generation 1 means

For a new bot, **Fresh start · 0 prior generations** means every pilot started with random weights. **Resume this level** restores the same plan, population, and random sequence at the [latest available checkpoint](bot-memory.md#which-population-starts-a-level). Training continues with the next generation.

**Next level** starts at generation 1 with a fresh training seed. The bot keeps its lifetime count and uses its trained pilots as parents. Check **Generation 1 training** on your bot's **Record** page to see [how the level began](bot-memory.md#how-experience-changes-the-next-level).

## Which flight you are watching

Training can advance while **Group** plays an [earlier recording](architecture.md#why-the-visible-count-can-change-during-training). **Show latest group** skips to the newest one.
To [hold the last frame](architecture.md#how-to-hold-a-frame), focus **Playback position** and press End.

In **Compare**, the baseline is **First champion · Gen 1** for a new bot or **Previous champion** after **Next level**. The [champion labels](architecture.md#which-champions-you-are-watching) describe the pair on screen. Select [**Load latest replay**](first-run.md#compare-while-training-continues) to switch when a newer pair arrives.

Pip's portrait reacts to events in the flight you are watching. [Read her reactions and set the sound](pip-reactions.md).

The [replay cave](first-run.md#compare-the-test-flights) is separate from the eight test caves. Replays never affect selection. At the end of a level, a [final exam](evolution.md#the-final-exam) in 16 more caves picks the champion.

## Plan your next run

- [Set the training budget and visible count](levels.md#set-the-training-budget).
- [Choose a training pace](architecture.md#what-sets-the-pace) and [check training speed and playback frame rate](first-run.md#check-training-speed).
- [Turn a time penalty into a reward](first-run.md#try-a-negative-reward-multiplier).
- [Build a cave with room cards](levels.md#build-a-cave-with-room-cards) and save a design for later.
- Choose [**Fully random** for the whole cave](levels.md#let-the-game-choose-the-whole-cave) or [**Custom** for five paths per section](levels.md#design-a-cave-section-by-section).
- Send a bot that already flies well into [**Vertical caves**](levels.md#climb-through-vertical-caves), with shafts and U-turns.
- [Unlock longer caves for a bot](levels.md#choose-the-length). New levels span two to six screens. [Older single-room saves](bot-memory.md#which-saves-are-compatible) keep their original format on resume.
- [Check how much each checkpoint earns](levels.md#check-the-score).
- [Tell a better score from better flying](first-run.md#check-for-improvement-on-fresh-caves).
- [Resume a saved level or start the next one](bot-memory.md#which-population-starts-a-level).
- [Retry a failed save](bot-memory.md#what-to-do-if-a-save-fails) or [play without saving](bot-memory.md#play-without-saving).
- [See what one guest bot means](bot-memory.md#one-bot-without-an-account).
- [Start fresh with a blank brain](bot-memory.md#start-fresh-with-a-blank-brain).
- [Rename a bot](bot-memory.md#rename-a-bot).
- [Check which profile and display choices the browser remembers](bot-memory.md#what-survives-a-reload).

## How training works

- [See how Pip learns](how-pip-learns.md), in the game and without jargon
- [Explore the weights of your saved champion](network-inspector.md), then [read one weight](network-inspector.md#read-one-weight) or [check which champion is the reference](network-inspector.md#check-which-champion-is-the-reference)
- [How a pilot uses its neural network](neural-network.md)
- [How scores shape the next generation](evolution.md)
- [How the game runs training locally](architecture.md)
- [Render the training diagrams](build.md#render-the-training-diagrams)

## Read the results

These results come from earlier versions of the game. Each page names the revision it tested.

To [repeat the two-screen study](../../tools/experiment/README.md#choose-the-commit), use commit `7d2aa33e7d72ae670a2aab3f523e1a14eaffd11d` and Node 24.19.0 in a separate clone. The [build guide](build.md#repeat-the-two-screen-study) explains which results you can check.

G3 and G4 identify cave generators. **Gen 1** identifies the first generation of pilots in a level.

- [Compare wall sensing and braking warnings in Great cavern](sensor-study.md)
- [See what the public rerun reproduced](results.md#what-the-public-rerun-reproduced) and [compare the six log hashes](../../tools/experiment/README.md#compare-the-six-logs).
- [See what changed when the same bot trained with graphics off](results.md#does-drawing-fewer-pilots-change-training)
- [Check training speed and replay smoothness on two and six screens](results.md#offline-player-speed)
- [Trace the first pilot's flight and see what the replay could verify](results.md#a-recorded-first-run-in-open-chamber)
- [Compare G3 single rooms and G4 scrolling caves](results.md#single-rooms-and-scrolling-caves)
- [Check first attempts and compare breeding with random search on two screens](scrolling-study.md)
- [See how a saved population performed on Wide bend](results.md#starting-wide-bend-with-a-saved-population)
- [Compare training settings and networks in single rooms](single-room-study.md)
