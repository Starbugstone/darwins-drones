# Roadmap

What is done, what is being built and what is still missing. Updated 2 January 2027.

**The goal is the [monthly challenge](monthly-championship.md).** Steps that bring players closer to entering a bot come first. Whoever merges a change updates this page in the same pull request.

## Where the project stands

Everything below runs on [preprod](https://preprod.darwins-drones.starbugstone.com/). Production still shows a holding page.

| Part | State |
| --- | --- |
| [Training](training/README.md) | Works. One guest bot, seven courses up to vertical caves, up to six screens or rooms, [per-gate countdowns](training/levels.md#time-per-gate), final exam, replays, comparison |
| [First training guide](training/first-run.md#follow-the-first-training-guide) | Optional hints follow the first guest level from choosing rewards to testing two champions on the same 16 new caves. |
| [Training memories](training/first-run.md#keep-practising-an-earlier-level) | Two optional course cards and a three-flight preview. **What changed** shows progress for each goal. Chapter 5 of the brain guide lets players try both training plans. |
| [Pip's flight](project-brief.md#flight-and-collision-rules) | Works. Four jets, no gravity, harsh damage, 32 memory cells |
| [Reward cards](training/first-run.md#give-pip-cards) | Two slots, [19 reversible cards](training/card-audit.md) and five balance positions. Each face shows its goal. Reversed cards have a red border. Alongside the selected cards, [returning past a cleared checkpoint](training/levels.md) costs training points once per gate. Advanced training is disabled. |
| [How Pip learns](training/how-pip-learns.md) and the [Brain page](training/network-inspector.md) | Work |
| Workshop | All four bodies can mix 16 starter paints and eight scarf colours with the same pins, headwear and expressions. Rewards stay locked. |
| [Accounts](../backend/README.md#accounts) | The account build checks for a returning player, then offers sign-in or guest play when enabled. [Private testing](opening-accounts.md#test-with-one-mailbox) stays under host control. |
| [Monthly challenge](../backend/README.md#the-monthly-challenge) | The server can take a bot, fly it, compare the run with the saved one and ask which to keep. It's closed: nothing makes the secret cave yet, and the game has no pages for it. |

## Accounts in private testing

**Player navigation.** Train puts the cave beside a collapsible plan, live results and bot controls on desktop. Garage opens body, name, outfit and private slots. Inspect opens Record and Brain. Learn opens the training guide. Existing addresses and saves still work. A remembered sign-in lasts up to 30 days and reopens the most recently saved private bot.

The [account build](../frontend/verification/accounts/README.md) has English and French sign-up, confirmation, sign-in, password recovery, export and deletion. Players can edit or remove a private nickname and keep five bots across devices, including the complete training checkpoint for each. The 100 MB limit covers all five together. The [privacy text](privacy-draft.md) uses public settings and still has gaps. Guest saves, locked rewards and official results stay separate.

## Local training in this build

The [new brain](training/neural-network.md#two-choices-four-jets) asks for horizontal and vertical thrust. Opposing jets can never fire together. Older guest bots [start again with the same name, look and plan](training/bot-memory.md#a-bot-that-used-four-outputs). Their earlier saves stay on the device.

Pip’s [wall sensors](training/neural-network.md#game-inputs-and-outputs-version-5) reach 64 units around her and 96 along her path, towards the next gate and on four forward diagonals. The new input scales require [fresh brains](training/bot-memory.md#a-bot-with-the-older-sensors).

[Group playback](training/pip-reactions.md#which-pilot-the-portrait-follows) stays with the selected pilot by default. A white arrow points to that pilot. Players can cycle through active pilots or jump to the leader. Automatic switching after stalls and crashes is optional. [Sensors](training/first-run.md) starts off. Turn it on to see the contact outline and rays for the followed pilot in Group or the latest champion in Compare. These controls affect only the recorded flight.

New [Great cavern plans](training/levels.md) use gate direction, closing speed and progress towards the doorway. Players can switch off early waypoints. [Deploy the compatible reader first](../engine/experiment/README.md#great-cavern-navigation) so a rollback can still open each bot.

The [room builder](training/levels.md#build-a-cave-with-room-cards) is ready for review. Players can combine eight room types and mystery rooms with difficulty and static obstacles, preview fresh layouts, save a course and reuse earlier designs. Training unlocks up to six rooms. Each hairpin and zigzag adds two checkpoints beyond the joins. The finish is separate. Before releasing the editor, put the compatible save reader in the rollback build so it accepts room courses in training history.

Choose one of [four flight bodies](project-brief.md#launch-roster) in the [Workshop](training/README.md#look-at-pip-in-the-workshop) before training. Pip stays the default. Miso, Zip and Luma have different handling, 3D models, voices and gestures. Each brain stays with its body. Guests must [erase their bot and brain](training/bot-memory.md#start-fresh-with-a-blank-brain) to train a new one. Account testers can keep five bots in separate slots. Outfits stay editable on every body. Before any competitive use, compare the bodies over longer training runs and agree on the rules for the closed challenge.

The server keeps separate Normal and Advanced top tens and saved runs. Connected players see the distinction in the garage. The challenge stays closed. Before Normal entry opens, the server needs a trusted record of card-only training. A raw brain can enter Advanced only. The leaderboard screens and advanced editor are unavailable.

## What the challenge still needs

In this order. Each step goes to preprod on its own, and accounts and the challenge stay closed there until the owner opens them.

1. **Test the host.** Preprod caps core dumps at zero. Run the [host check](deployment.md#before-the-first-official-flight) to confirm that the crash report filter works there and the three practice flights match the game. The same check applies to production. Also still unproven on the real host: whether it accepts a request as large as a bot (about 36 KB), how long a flight takes, and whether emails arrive.
2. **Make the secret cave, and open a race.** One command on the host, for the owner.
   - The cave comes from a random key of 256 bits that never leaves the host. It's longer and harder than any training cave, and its gates aren't evenly spaced.
   - The command checks that Pip can fly the cave, and refuses the fixed caves of the tests.
   - It measures the slowest bot that is allowed there, and gives every flight of the race the same two or three seconds.
   - The race keeps its own copy of the engine and of the program that calls it, so a game update can't change a running race.
3. **Prepare the account release.** Review the test build and privacy text. Verify 513 KiB requests, upload times and storage capacity on the host. Keep registration restricted to the test mailbox until the public opening checks pass.
4. **Pages for the challenge.** Choose a bot, send it, watch the [straight line](monthly-championship.md#watching-an-official-attempt), answer whether to save the run. Before the first try, the game says that others can see the flight. The owner sees the final design first.
5. **Board and top 10.** The ranking during the month, then the final places.
6. **The end of the month.** Close the race, settle open questions, publish the real cave with the full replays, open the next race.
7. **[Admin section](project-brief.md#admin-section-approved-backlog).** View and manage players and their bots, watch any bot in the real cave, and give back a try that was lost to a crash.
8. **A test race on preprod.** The owner plays it with one account, with `ADMIN_CAN_COMPETE` on. Before that, [accounts have to open](opening-accounts.md), which needs the finished [text about privacy](privacy-draft.md).
9. **Checks before anything counts.** See [Before opening ranked play](phase-0-results.md#before-opening-ranked-play) and the [acceptance checks](monthly-championship.md#acceptance-checks).
10. **Production.** A release that takes the game and the server there, only with the owner's approval.

**After the first race:** [cosmetics that the server grants](project-brief.md#what-can-unlock-a-reward).

## What training still needs

The challenge will be hard, and most bots won't finish it. So training has to lead up to it step by step, for weeks.

- **A path to follow.** One "Next" line suggests the next step: a course, a length or a refresher of an older skill. It's advice, and locks nothing.
- **Longer practice and a practice challenge.** Test endurance beyond six rooms and consider a practice race that keeps the official cave secret.
- **Check the training goals** with players. Can they pick a card from what they saw in a replay and tell whether the next pilot improved?
- **Vertical caves with six rooms.** A test with 12 fresh bots is running. It decides whether the step becomes gentler or gets the label "very hard".
- **Missed checkpoints.** Returning to try a missed gate is free. Pip rarely turns back. A test with 24 bots will show whether a gate that also counts backwards helps. The rule changes only if the owner agrees.

## What the screens still need

[Simple first, nerdy on demand](project-brief.md#simple-first-nerdy-on-demand) is built in small releases.

| Step | State |
| --- | --- |
| Cave and scoring choices on desktop and phones, generation breakdown and champion finish counts alongside recorded flights | Done |
| Pip leads: one speech bubble and one action on the main screen | Next. It waits for a screenshot from a real phone. |
| Pip's brain in four steps, with the player's own bot | Partly done with **How Pip learns** |
| Full plan and results, tidied | Not started |
| The same calm on a computer | Not started. Only the cards are there. |

Smaller things: an accessory that is put on for the first time should appear without a stutter, and Pip should get her shadows back once a slow device has recovered.

## Checks that nobody has done yet

- A real phone, Safari, Firefox and a real screen reader. All tests so far use Chromium, with a phone's screen size.
- The list [before the first release](project-brief.md#before-the-first-release), by hand, in both languages.
- A Content-Security-Policy, which tells browsers to run only the game's own code.

## Waiting for the owner

| Question | What waits for it |
| --- | --- |
| Which goals help at each stage? | How to introduce cards along the training path |
| [Who is named in the text about privacy, which address and which retention periods?](opening-accounts.md#1-fill-the-gaps-in-the-text-about-privacy) | Opening accounts |
| [Questions to the host](opening-accounts.md#2-ask-the-host) about emails, backups and logs | Opening accounts |
| The proposed details in the [rules](monthly-championship.md#details-of-the-saved-run), such as what happens if nobody answers before the month ends | Opening a real race |

## Paused, or not decided

- **Moving obstacles:** paused. The engine has three, but it isn't proven that Pip can learn to avoid them.
- **Titan and Wasp**, **wind** and **other kinds of brains:** ideas from the first plan. Nothing is approved to build. A new brain would reset every bot.
- **Blender rig and music:** in the [art backlog](project-brief.md#character-art-and-animation-approved-backlog), without a date.
