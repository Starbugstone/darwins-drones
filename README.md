# Darwin's Drones

Train Pip to fly through cartoon caves. You choose the course and rewards. The pilots steer. Each generation shares three fresh caves. Top pilots and their variants join the next generation alongside new random pilots.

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
| [Training guides](docs/training/README.md) | Plan a cave, [compare flights during training](docs/training/first-run.md#compare-while-training-continues), [explore your champion's network](docs/training/network-inspector.md), and [recover a bot](docs/training/bot-memory.md#how-to-return-to-a-level). |
| [Verify the game](.agents/skills/verify-playable-game/SKILL.md) | Build the web and offline games in a disposable folder, then check play, saves and recorded flights. The [mock arcade](.agents/skills/verify-arcade-ui/SKILL.md) has its own checks, which say nothing about the game. After changing how either one launches or cleans up, run `bash .agents/skills/verify-playable-game/scripts/run-folder-test.sh`. |
| [Training results](docs/training/results.md) | [First attempts on two screens](docs/training/scrolling-study.md), [single-room studies](docs/training/single-room-study.md), and comparisons on unseen caves. |
| [Reproduce the two-screen study](tools/experiment/README.md#choose-the-commit) | Use the study tools at `7d2aa33e7d72ae670a2aab3f523e1a14eaffd11d` with Node 24.19.0. See the [engine guide](engine/experiment/README.md) for the single-room studies. |
| [Project brief](docs/project-brief.md) | Current local practice, planned roster, training styles, and delivery order. |
| [Monthly championship](docs/monthly-championship.md) | Planned competition rules for attempts, scoring, and replays. |
| [Implementation baseline](docs/implementation-baseline.md) | Flight, 31 inputs, GRU evolution, browser workload, stack, accounts, and presentation. |
| [Phase 0 results](docs/phase-0-results.md) | Measurements, hosting constraints, worker architecture and ranked release checks. |
| [Phase 0 runbook](docs/phase-0.md) | Reproduction steps and the synthetic test scripts. |
| [First experiment](docs/first-experiment.md) | Original single-room protocol, [results to record](docs/first-experiment.md#record-the-results), and [handoff evidence](AGENTS.md#handoff-evidence). |
| [Deployment](docs/deployment.md) | Hosting the playable preview on preprod and the holding page on production, with installation and rollback instructions. |

## Run the synthetic benchmark

With Node 24, run the following command at the repository root. It requires no package installation.

```sh
node tools/phase0/drone-runner-check.cjs
```

The check prints JSON for six repeated flights. It exercises Wasm vector operations with a JavaScript controller and simplified physics. The [browser comparison](docs/first-experiment.md#phase-01-browser-and-node-comparison) uses this same fixture. Measure the real Rust engine separately.

## Planned monthly competition

This competition isn't built yet. Players choose a drone and a training style independently. They tune rewards, train on fresh random layouts, and compare saved pilots on unfamiliar practice courses. The monthly theme describes the challenges ahead. The official course seed stays out of training.

For example, a player preparing for tight bends could train a narrow Scout on slalom courses, then compare it with a wider Acrobat on the same unseen caves. Both entries would face the same official course and scoring rules.

After a ranked attempt, watch your drone race your previous best along two straight lanes. Each gate shows your split time and remaining HP. The actual terrain stays hidden until the month ends.

## Design decisions

- Keep flight in a single 2D plane with 3D presentation.
- Use recurrent neural networks from the first experiment.
- Give each drone one health bar. Collisions cost health without changing handling.
- Let players control training load and visible drone count separately.
- Give guests one bot. Keep each bot's progress separate. The game has no accounts, cloud saves, or ranked races yet.
- Rotate the official course monthly. Keep player-defined training rewards separate from competition scoring.

The local game uses Vue, Three.js, and Rust compiled to WebAssembly. The planned account service uses Symfony and MariaDB. For official races, Symfony would queue attempts and return an ID. A short-lived Node.js worker would run the shared Wasm module on o2switch under cron.
