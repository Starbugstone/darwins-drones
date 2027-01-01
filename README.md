# Darwin's Drones

In 2387, the explorer Darwin crashes under the surface of an unknown planet. He has a broken leg, water for four days and one bot that still works: Pip. Rock blocks the radio, so he can't steer her, and the crash wiped everything she knew about flying. She has to learn it from nothing, and you run her training. The goal is the [monthly challenge](#the-monthly-challenge), a secret cave where players' bots compete for the fastest finish. [Read the story](docs/story.md).

Train Pip to fly through cartoon caves. You choose the course and rewards. The pilots steer. Each generation shares three fresh caves. Top pilots and their variants join the next generation alongside new random pilots.

## The monthly challenge

This is what you train for. Each month brings one secret cave, longer and harder than any training cave. You enter your best bot, up to five times a day, and the fastest finish wins. Every entry flies on the game's server, never in your browser. The cave stays hidden until the month ends, so memorising a route can't help. Your bot has to fly well anywhere.

After each try, you watch your bot advance along a straight line from gate to gate, next to your saved run, with its time and HP at each gate. The line shows how far it got, never the real map. If your bot did better than before, you choose whether to save the new run. You can also follow the ten best bots. Once the month is over, everyone can see the real cave and watch the ten best bots fly through it. You can watch your own saved run there too. The [rules](docs/monthly-championship.md) are decided.

**It isn't open yet.** The server can already fly an entry. The secret cave and the challenge pages are missing. Accounts and five private bot slots are available for [private testing on preprod](docs/opening-accounts.md#test-with-one-mailbox). The [roadmap](docs/roadmap.md) lists what is left. What you can play today is the preparation: choose caves and rewards, train, and test your bot on caves it has never seen.

## Play in your browser

[Open the preprod game](https://preprod.darwins-drones.starbugstone.com/) in English or French. Training runs on your device and needs no account. Choose **Open chamber** for your first cave.

Preprod serves the [newest game on `develop`](docs/deployment.md#how-a-game-reaches-preprod) that passed its checks, which can differ from the source you are reading. If the top of the page shows your bot's name, you have the newer layout, and the [player guides](docs/training/README.md) apply. If it shows **Workshop** instead, [see what the older game lacks and how to find its source](docs/training/README.md#which-version-you-are-playing).

Use the same browser profile and preprod address to return to a saved bot. Clearing site data removes your saves. The offline copy has separate storage.

## Play locally

For a standalone copy you can open without a connection, follow these steps.

1. [Build the offline game](docs/training/build.md#choose-the-source) from `develop`. The default branch, `main`, lacks the game build.
2. Before you play, [copy the game to a permanent folder](docs/training/build.md#keep-a-permanent-copy). Open that copy in your browser.
3. [Train your first bot](docs/training/first-run.md) in **Open chamber**. Compare the first and latest champions on a cave neither saw during training.

You train [one bot](docs/training/bot-memory.md#one-bot-without-an-account) as a guest, with every training course and all the starter looks. Accounts aren't open yet. The game saves your bot in this browser. Before you close the game, open **Bot** and check for [**Saved here**](docs/training/bot-memory.md#when-a-save-becomes-recoverable). If you see a warning instead, [find out what to do](docs/training/bot-memory.md#what-to-do-if-a-save-fails). The browser remembers your language and display choices automatically. [Saving a profile](docs/training/bot-memory.md#what-survives-a-reload) is optional.

## Project documents

| Document | What it covers |
| --- | --- |
| [Monthly challenge](docs/monthly-championship.md) | The main game: rules for entries, ranking and what players see. Not open yet. |
| [Roadmap](docs/roadmap.md) | What is done, what is still needed, what is paused and what waits for the owner. |
| [Training guides](docs/training/README.md) | Plan a cave, [compare flights during training](docs/training/first-run.md#compare-while-training-continues), [explore your champion's network](docs/training/network-inspector.md), and [recover a bot](docs/training/bot-memory.md#how-to-return-to-a-level). |
| [Verify the game](.agents/skills/verify-playable-game/SKILL.md) | Build the web and offline games in a disposable folder, then check play, saves and recorded flights. The [mock arcade](.agents/skills/verify-arcade-ui/SKILL.md) has its own checks, which say nothing about the game. After changing how either one launches or cleans up, run `bash .agents/skills/verify-playable-game/scripts/run-folder-test.sh`. |
| [Training results](docs/training/results.md) | [First attempts on two screens](docs/training/scrolling-study.md), [single-room studies](docs/training/single-room-study.md), and comparisons on unseen caves. |
| [Reproduce the two-screen study](tools/experiment/README.md#choose-the-commit) | Use the study tools at `7d2aa33e7d72ae670a2aab3f523e1a14eaffd11d` with Node 24.19.0. See the [engine guide](engine/experiment/README.md) for the single-room studies. |
| [Story](docs/story.md) | Who Darwin and Pip are, and why she has to learn to fly. |
| [Project brief](docs/project-brief.md) | What the game should be: rules, training, screens, guests and accounts. |
| [Implementation baseline](docs/implementation-baseline.md) | Flight, 31 inputs, GRU evolution, browser workload, stack, accounts, and presentation. |
| [Phase 0 results](docs/phase-0-results.md) | Measurements, hosting constraints, worker architecture and ranked release checks. |
| [Phase 0 runbook](docs/phase-0.md) | Reproduction steps and the synthetic test scripts. |
| [First experiment](docs/first-experiment.md) | Original single-room protocol, [results to record](docs/first-experiment.md#record-the-results), and [handoff evidence](AGENTS.md#handoff-evidence). |
| [Server](backend/README.md) | Accounts and the monthly challenge. It runs on preprod with both closed, and the game doesn't use it yet. You can also run it on your own computer. |
| [Before accounts open](docs/opening-accounts.md) | The owner's list, with [a draft of the text about privacy](docs/privacy-draft.md). |
| [Deployment](docs/deployment.md) | Hosting the playable preview on preprod and the holding page on production, with installation and rollback instructions. |

## Run the synthetic benchmark

With Node 24, run the following command at the repository root. It requires no package installation.

```sh
node tools/phase0/drone-runner-check.cjs
```

The check prints JSON for six repeated flights. It exercises Wasm vector operations with a JavaScript controller and simplified physics. The [browser comparison](docs/first-experiment.md#phase-01-browser-and-node-comparison) uses this same fixture. Measure the real Rust engine separately.

## Design decisions

- Keep flight in a single 2D plane with 3D presentation.
- Use recurrent neural networks from the first experiment.
- Give each drone one health bar. Collisions cost health without changing handling.
- Let players control training load and visible drone count separately.
- Give guests one bot. Keep each bot's progress separate. Players can't use accounts, cloud saves, or ranked races yet.
- Rotate the official course monthly. Keep player-defined training rewards separate from competition scoring.

The local game uses Vue, Three.js, and Rust compiled to WebAssembly. The server uses Symfony and MariaDB. For official races, it queues attempts, and a job that cron starts every minute flies them one at a time, each in a short-lived Node.js process with the shared Wasm module.
