# Darwin's Drones

Train an autonomous drone to navigate procedural caves. Watch its sensors and steering as it learns, then race a saved pilot against other players on one shared course each month.

**Ready for the first prototype.** The [o2switch tests](docs/phase-0-results.md) passed for scheduled Node.js and WebAssembly execution. Browser parity and production performance still need testing. There is no playable build yet.

Start with the [development handoff](AGENTS.md). The first tasks are a real-browser comparison and a reference drone flying through a short procedural cave.

## Start here

| Document | What it covers |
| --- | --- |
| [Project brief](docs/project-brief.md) | Approved scope, drone roster, training styles, and delivery order. |
| [Monthly championship](docs/monthly-championship.md) | Five daily attempts, ranking, a checkpoint replay during the month, and the course reveal afterwards. |
| [Implementation baseline](docs/implementation-baseline.md) | Flight, 32 inputs, GRU evolution, browser workload, stack, accounts, and presentation. |
| [Phase 0 results](docs/phase-0-results.md) | Measurements, hosting constraints, worker architecture and ranked release checks. |
| [Phase 0 runbook](docs/phase-0.md) | Reproduction steps and the synthetic test scripts. |
| [First experiment](docs/first-experiment.md) | How to test recurrent learning, compare pilots on unfamiliar terrain, and measure browser performance. |
| [Deployment](docs/deployment.md) | Hosting the static mock on preprod and the holding page on production, with installation and rollback instructions. |

## Run the synthetic benchmark

With Node 24, run the following command at the repository root. It requires no package installation.

```sh
node tools/phase0/drone-runner-check.cjs
```

The check prints JSON for six repeated flights. It exercises Wasm vector operations with a JavaScript controller and simplified physics. The [browser comparison](docs/first-experiment.md#phase-01-browser-and-node-comparison) uses this same fixture. Measure the real Rust engine separately.

## How a season works

Players choose a drone and a training style independently. They tune rewards, train on fresh random layouts, and compare saved pilots on unfamiliar practice courses. The monthly theme describes the challenges ahead. The official course seed stays out of training.

For example, a player preparing for tight bends could train a narrow Scout on slalom courses, then compare it with a wider Acrobat on the same unseen caves. Both entries would face the same official course and scoring rules.

After a ranked attempt, watch your drone race your previous best along two straight lanes. Each gate shows your split time and remaining HP. The actual terrain stays hidden until the month ends.

## Design decisions

- Keep flight in a single 2D plane with 3D presentation.
- Use recurrent neural networks from the first experiment.
- Give each drone one health bar. Collisions cost health without changing handling.
- Let players control training load and visible drone count separately.
- Save training runs and multiple pilots per account.
- Rotate the official course monthly. Keep player-defined training rewards separate from competition scoring.

The planned implementation uses Vue, Three.js, and Rust compiled to WebAssembly for browser training, with Symfony and MariaDB for accounts and persistence. For official races, Symfony queues attempts and returns an ID. A short-lived Node.js worker runs the shared Wasm module on o2switch under cron.
