# Phase 0. Can o2switch run an official flight?

**Status**. Host verification pending. The decision is where to execute one submitted pilot. Population training stays in the player's browser. A ranked result must come from a trusted server even if the preferred host cannot run it.

Compare two builds of the shared engine. The first candidate is the browser's WebAssembly module under Node, started by Symfony CLI or directly by cron. The second is a native Rust executable. Neither requires an always-on Node server.

[Dot handoff](dot-phase-0.md) · [Benchmark](../tools/phase0/drone-runner-check.cjs) · [First engine experiment](first-experiment.md)

## What this measures

The synthetic check runs six identical flights. Each covers 120 simulated seconds, 14,400 physics steps, 3,600 GRU decisions and 79,200 distance rays. It allocates 16 MiB of Wasm linear memory, checks a known dot product and compares final states across runs. Wasm handles vector products. JavaScript drives the network and a flat corridor with simplified contacts.

The check cannot establish real course throughput, native Rust performance, hosting policy, or equivalent behaviour of the future game builds. There is no production race engine yet. Never use these timings as a capacity guarantee.

## Scope and preparation

Use a normal authorised SSH session for the host checks. Use cPanel only to manage the single temporary cron entry if needed. The web terminal can have different limits. Do not change any live application, database, account setting, global dependency, or existing scheduled task. Do not deploy a web endpoint. Run each check serially and stop on unexpected load.

1. Pin the Git commit. On the workstation, review the four files under [tools/phase0](../tools/phase0). Keep generated binaries, dependency files, HTML, and reports outside the checkout.
2. On the host, use `umask 077` and `mktemp -d "$HOME/dd-phase0.XXXXXXXX"`. Verify that the new directory is outside all web roots. Copy only the test files and any isolated dependencies into it. Work inside this directory. Keep its absolute path private.
3. Record UTC time, Linux architecture from `uname -m`, and available versions. Check for `timeout` and `flock`. Use a bounded equivalent if needed. The commands below assume a POSIX shell and GNU timeout. Verify executable paths first.

```sh
NODE=/opt/alt/alt-nodejs24/root/usr/bin/node
PHP=/opt/alt/php83/usr/bin/php
"$NODE" --version
"$PHP" -v
```

Prefer Node 24 and PHP 8.3. If one is absent, use another supported account version and record it. A missing PHP runtime does not prevent the Node and cron tests.

## A. Direct Node and WebAssembly

```sh
timeout 15s "$NODE" drone-runner-check.cjs
```

Expect exit zero, PASS, six timings, a finite final state and repeatable set to true. Record first flight time, median warm time, CPU time across six runs, and peak process RSS. When available, use `/usr/bin/time -v` around that command to include startup in wall time. The reported first flight excludes Node startup.

Only for a virtual memory allocation error on a supported Node version, retry once with `NODE_OPTIONS=--disable-wasm-trap-handler timeout 15s "$NODE" drone-runner-check.cjs`. If required, prefix the subsequent PHP and cron commands with that same per-command assignment. Record both outcomes. Leave global settings unchanged.

## B. PHP CLI and Symfony Process

Run [the CLI check](../tools/phase0/php-check.php) twice. Record the PHP version, SAPI, proc_open availability, child exit outcome, wall time and final state. A CLI result does not establish web PHP permissions. This architecture allows the web request to enqueue work without starting a subprocess.

```sh
"$PHP" -l php-check.php
timeout 20s "$PHP" php-check.php raw "$NODE"
timeout 20s "$PHP" php-check.php symfony "$NODE"
```

For the Symfony run, prepare an isolated dependency first. In a separate empty workstation directory using PHP 8.3, run the following command and copy the resulting vendor directory next to php-check.php. Record the selected version. An isolated Composer install in the private test directory is also acceptable if supported. Never reuse a live site's vendor directory.

```sh
composer require 'symfony/process:^7.4' --no-interaction --no-plugins --no-scripts
```

Missing vendor files mean UNTESTED. An unavailable proc_open blocks both PHP launch routes. Continue with direct cron regardless.

## C. Native Rust smoke test

Check whether the hosting plan allows a short, user-owned CLI executable. Respect any restriction. Build only [native-check.rs](../tools/phase0/native-check.rs) on a trusted workstation targeting the host's Linux architecture. Do not install a toolchain on the host. For a compatible Linux x86-64 build environment with the musl target installed, use the following command.

```sh
rustc --edition=2021 -O --target x86_64-unknown-linux-musl native-check.rs -o native-check
```

Copy that binary into the private directory, check the transferred file matches the build, then run `chmod 700 native-check` and `timeout 5s ./native-check`. Expect `PASS native-rust ticks=14400 decisions=3600`. Distinguish an unavailable compiler or incompatible target from a host refusal. This checks execution permission for a short program only.

## D. Real scheduled run

Use a fresh private copy of [cron-once.sh](../tools/phase0/cron-once.sh) beside the benchmark. Confirm timeout is available in the cron environment. The script claims a single run using an atomic directory creation. It records the UTC start, result, error stream, and exit status under cron-claimed. It will not retry when another minute elapses.

Create one temporary, uniquely identifiable entry through the existing scheduler. For cPanel choose every minute and enter only the command below with both paths replaced. Keep the existing cron list intact.

```sh
/bin/sh /ABSOLUTE/PRIVATE/TEST/DIR/cron-once.sh /opt/alt/alt-nodejs24/root/usr/bin/node
```

Wait up to three minutes for cron-claimed/exit. Remove only this entry immediately after completion or timeout, including on failure. Confirm removal and check the other entries are unchanged. Only a scheduler-created result with exit zero and matching JSON counts as a cron pass. A manual shell invocation only checks the wrapper. If the scheduler cannot be safely edited and restored, record BLOCKED.

## E. Browser comparison

On the workstation, generate a standalone test page from the same commit in a temporary directory. Open it locally in a real browser. No host web route is needed.

```sh
node drone-runner-check.cjs --browser-html > check.html
```

Record browser and version. Compare the parsed finalState fields and run counts across browser, host Node, PHP launchers, and cron. Compare numeric values, ignoring JSON formatting and timing. Report individual differences if any. A mismatch needs investigation before trusting replay parity. A match covers only this synthetic workload.

## F. Clean up and report

Remove the temporary cron entry before removing its files. Confirm no test process remains. Remove only the test directories you created, including local build artefacts. Verify removal. If cleanup is incomplete, report the exact outstanding item privately. Never publish account details, paths, credentials, full cron listings, or raw logs.

Report the commit and UTC date. Use PASS, FAIL, BLOCKED or UNTESTED with short evidence for each row.

| Check | Evidence |
| --- | --- |
| Direct Node and Wasm | Version, memory allocation, repeatability, any fallback |
| Resource cost | Cold process wall time if available, first and warm flight ms, CPU ms for six, peak RSS MiB |
| Raw PHP and Symfony | Separate outcomes, PHP CLI SAPI, proc_open, Process version, wall times |
| Native Rust | Target and host execution result |
| Real cron | Scheduled start, exit status, match to direct run |
| Browser | Browser version and field comparison |
| Cleanup | Cron, temporary files, processes, untouched live services |

**Decision.** Prefer testing Node with the real Wasm engine if direct Node and a scheduled route work. Use direct cron when PHP cannot start children. A PHP CLI pass alone does not prove a scheduler or web request can launch the job. A native smoke pass keeps that option open. If neither route works, evaluate a separate trusted runner before enabling ranked play.

**Deferred until the engine exists.** Compare browser and server on the same recorded flights, including checkpoint order, completion tick, collisions, HP, and score. Measure full job time including startup, queue, storage, and summary creation. Verify host usage terms and representative resource limits before enabling ranked play. Never accept client-reported race results as a fallback.

## References

- [o2switch Node CLI paths](https://faq.o2switch.fr/guides/nodejs/utiliser-binaire-nodejs-npm-yarn/)
- [o2switch scheduled jobs and overlap prevention](https://faq.o2switch.fr/cpanel/outils-avances/tache-planifiee-cron/)
- [o2switch web terminal limits](https://faq.o2switch.fr/cpanel/outils-avances/terminal-ssh-web/)
- [Symfony Process](https://symfony.com/doc/current/components/process.html)
- [Node and WebAssembly](https://nodejs.org/learn/getting-started/nodejs-with-webassembly)
