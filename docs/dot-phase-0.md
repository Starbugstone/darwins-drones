# Archived Phase 0 prompt for o2switch

The [hosting run](phase-0-results.md) is complete. For current work, use the [development handoff](../AGENTS.md). The following prompt is for a separately authorised repeat of the hosting checks.

Copy the text below. The [Phase 0 runbook](phase-0.md) defines the commands, expected results, and cleanup.

```text
Dot, run Phase 0 for Darwin's Drones on my o2switch account using existing authorised SSH and cPanel access. Use https://github.com/Starbugstone/darwins-drones on main. Pin and report the commit before running anything. Read docs/phase-0.md and review tools/phase0.

Run every applicable check in the runbook. Test Node and Wasm, measure CPU, memory and elapsed times, test PHP CLI proc_open and Symfony Process separately, build and run the small native Rust test only on the workstation, verify one actual cron launch, and compare the server results with the generated page in a real browser on my computer. Continue independent checks if one fails.

You may use a fresh private temporary directory outside all web roots, isolated test dependencies and one temporary cron entry for this check only. No production changes, public endpoints, database changes, global installs, permanent jobs or load tests. Do not edit other jobs. Remove the test entry even on failure, clean up your own temporary files and verify cleanup.

Reply here with PASS, FAIL, BLOCKED or UNTESTED per check, versions, timings, peak memory, state differences and any restrictions. Keep account details and raw logs private. Recommend Symfony CLI with Node, direct cron with Node, native Rust or a separate worker based on evidence. Separate synthetic results from the real engine tests still pending. Do not deploy, push changes or contact support.
```
