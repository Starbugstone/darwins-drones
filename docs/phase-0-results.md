# Phase 0 results and hosting decision

**Go for development on o2switch.** Run each official attempt in a short-lived Node.js process, which [the server's own job starts](#why-the-servers-job-starts-node). Use the same WebAssembly module for browser training and server evaluation. Symfony owns the queue and competition rules. Ranked play still needs real-engine and end-to-end tests.

Dot reported these results on 29 December 2026 for [revision b498d70](https://github.com/Starbugstone/darwins-drones/commit/b498d70b1b5c5e2bd04f751dfba40d95566e6d60). The figures below come from that hosting report. The [runbook](phase-0.md) describes the checks.

## Evidence

| Check | Result | Observation |
| --- | --- | --- |
| Node.js CLI | PASS | Versions 18.20.8, 20.20.2, 22.24.0 and 24.24.0 available. Tests used 24.24.0 on Linux x86_64. |
| WebAssembly | PASS | Allocated 16 MiB of linear memory and executed the vector operations. |
| Synthetic benchmark | PASS | Five batches of six flights each. |
| Resource measurement | PASS | Timings and peak Node memory below. |
| PHP CLI | PASS | PHP 8.3.38 launched Node through `proc_open`. |
| Symfony Process | PASS | Process 7.4.27 with Composer 2.10.2 in an isolated installation. |
| Web PHP subprocess | UNTESTED | The selected design requires no process launch from an HTTP request. |
| Native Rust smoke test | PASS locally | Compiled and ran on the workstation with rustc 1.85.0. |
| Native Rust on o2switch | BLOCKED | The hosting review excluded unsupported executables. No native binary was run on the account. |
| Scheduled execution | PASS | An actual temporary cron job ran the benchmark. |
| Server repeatability | PASS | Work counts and numerical final states matched across all 30 flights. |
| Browser comparison | BLOCKED | The browser could not access the local fixture. No browser match was established. |
| Hosting constraints | PASS | Account limits and prior disk I/O faults were reviewed. |
| Cleanup | PASS | Dot removed the temporary files and job and verified the original cron configuration. |

## Synthetic measurements

Each flight covered 120 simulated seconds, 14,400 physics steps, 3,600 decisions and 79,200 sensor rays. The [fixture](../tools/phase0/drone-runner-check.cjs) uses Wasm dot products, a JavaScript recurrent controller and simplified corridor physics. It does not contain the production Rust game engine.

| Route | First flight (ms) | Warm median (ms) | CPU per six flights (ms) | Peak Node RSS (MiB) |
| --- | ---: | ---: | ---: | ---: |
| Direct Node | 28.68 | 22.55 | 157.58 | 55.63 |
| PHP CLI proc_open | 31.53 | 22.56 | 157.43 | 55.52 |
| Symfony Process | 28.58 | 23.12 | 159.42 | 55.47 |
| Scheduled worker | 77.13 | 23.23 | 171.83 | 56.47 |

The first-flight column excludes Node startup. Warm medians cover the following five flights. Peak RSS excludes the PHP parent and other applications.

A separate cold process completed six flights in 179 ms including startup. It used 173 ms of user CPU and 20 ms of system CPU, with 55.50 MiB peak RSS. That single batch averaged about 33 synthetic flights per second. It says nothing about queue wait or sustained production capacity.

The shared account reported 800% CPU, 16 GiB RAM, 16 MB/s disk I/O, 1,024 IOPS, 400 processes and 80 entry processes. These ceilings cover all applications on the account. No CPU or memory quota faults appeared during the checks. Historical disk I/O faults make per-tick writes a poor fit.

## Execution decision

| Route | Decision |
| --- | --- |
| A. Symfony CLI launches Node | Primary since 31 December 2026. The job that cron already starts every minute flies one bot after the other, each in a Node of its own. HTTP requests never start one. |
| B. Cron starts Node with Wasm | Tested, and not used. It was the first choice until the server had a job. |
| C. Native Rust on the host | Excluded. Keep Rust for development, tests and compilation to Wasm off-host. |
| D. External worker | Defer unless real measurements show that the shared account cannot meet the workload. |

### Why the server's job starts Node

Phase 0 chose route B. Since then, the server has [a job for its emails](../backend/README.md#the-job) that cron starts every minute, so the flights join it at its end:

- **Both routes were equally fast.** The table above has 22.56 ms for a flight that PHP starts, and 23.23 ms for one from cron. PHP starting Node passed on the host.
- **The owner has nothing to set up.** Route B needs a second cron job, with its own lock, time limit and log.
- **One job can't get in its own way.** It sends the emails first. Flights begin only in the 35 seconds after the job's start, so they never delay an email or use up its time.

Each bot has a Node of its own. A batch in one Node would save about a tenth of a second for each bot, but then one crash could take the others with it.

### Official attempt lifecycle

1. Symfony validates the pilot and selected chassis, applies the [monthly rules](monthly-championship.md), and records the submission and its attempt allowance atomically. Return an attempt ID immediately.
2. The server's job flies the attempts that wait, one at a time. It counts each start before it happens, so a job that was stopped leaves nothing to clean up. The Phase 0 one-shot script is only a test fixture.
3. Load the frozen rules, course, pilot, and exact Wasm build. Start each flight with fresh state. Keep course data on the server.
4. Save the outcome and approved checkpoint summary once per attempt. A retry uses the same ID and must neither consume another attempt nor duplicate a ranking. After three starts without a result, the attempt is over. [The server tells apart](../backend/README.md#how-a-bot-flies) a fault of the host, a brain that the engine refuses, and a crash.
5. The client polls for the result and plays the [checkpoint replay](monthly-championship.md#watching-an-official-attempt). Separately store the full replay data of [saved runs](monthly-championship.md#one-saved-run-per-player), and of a better run waiting for an answer. Players can't get it until the month closes. Batch writes and avoid recording each tick to the database.

## Before opening ranked play

- Run [Phase 0.1](first-experiment.md#phase-01-browser-and-node-comparison) in a real browser and Node, then repeat with the shared game module. Test the deployed runner with non-competition fixtures.
- Measure real course time, peak memory, CPU and disk use including startup, queue operations, storage and result delivery. Track queue wait separately from simulation time.
- Test simultaneous submissions, missed cron ticks, overlapping launches, expired leases, retries, duplicate results and month rollover. Verify leaderboard ordering, attempt counts and replay visibility.
- Choose worker budgets and cadence from measured traffic and account headroom. Reassess hosting before increasing concurrency.

Provider references used in the hosting review include [hosting terms](https://www.o2switch.fr/cgv/), [Symfony hosting](https://faq.o2switch.fr/guides/php/heberger-application-symfony/) and [cron scheduling](https://faq.o2switch.fr/cpanel/outils-avances/tache-planifiee-cron/).
