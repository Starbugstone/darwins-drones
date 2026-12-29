# Darwin's Drones development handoff

The project is ready for its first flight prototype. The repository currently contains specifications and synthetic hosting tests. Start with the [project brief](docs/project-brief.md), [implementation baseline](docs/implementation-baseline.md) and [first experiment](docs/first-experiment.md).

## First development tasks

1. Close the [browser comparison](docs/first-experiment.md#phase-01-browser-and-node-comparison) for the existing fixture. Add a repeatable Playwright and Node comparison to CI. Work on the engine can proceed in parallel.
2. Build the first Rust flight model and a fixed-step test harness. Use a single reference chassis, two fixed thrusters, one HP bar, a seeded cave, one checkpoint and a finish. Test impact and sensor behaviour before training.
3. Compile a shared Wasm module. Run the same fixtures through Node and a browser worker. Version the pilot input order, physics, generator, seeds and engine build.
4. Connect the fixed 32-input GRU, evolution and reward breakdown. Render a side view with detector rays. Let the player vary the visible count independently of training. Preserve identical outcomes with rendering off.
5. Demonstrate early and late pilots on the same unseen cave. Report completion, progress, time, HP, generation duration and device load. Record failed trials as well as successful ones.

## Boundaries for implementation

- Flight and sensing stay in one plane. Use 3D only for presentation. Damage affects HP alone.
- Train locally on fresh random layouts. Keep official seeds out of training, validation, browser builds and test fixtures.
- Follow the [hosting decision](docs/phase-0-results.md). Symfony manages submissions and results. A bounded cron job starts Node with the shared Wasm module. The native Rust test is for off-host use.
- The [monthly championship](docs/monthly-championship.md) defines eligibility, scoring, and what the client can see. Keep player rewards independent of official scoring.
- Use the existing [synthetic benchmark](tools/phase0/drone-runner-check.cjs) for comparison only. Hosted Phase 0 checks are complete for the selected route. New development can run locally and in CI without touching the live account.

## Handoff evidence

Include the tested revision, build and test commands, fixture versions, observed results and unresolved differences. Keep private hosting details and production data out of commits. Before enabling ranked races, complete the [release checks](docs/phase-0-results.md#before-opening-ranked-play).

## End-of-task housekeeping (required for every agent)

- Before marking a task complete, preserve intended changes through the repository's normal commit, push and review workflow. Verify the remote contains the work; retain open PR branches, unique commits, uncommitted changes, and any checkout still needed for review or another agent. Never force-delete or discard uncertain work.
- Stop only task-owned test servers and processes. Remove task-owned temporary containers, networks and disposable volumes using their project-specific teardown; never prune shared Docker resources or touch real data, shared services, deployment resources or another agent’s workspace.
- Remove one-off helper scripts, scratch files, temporary fixtures, generated build/test artifacts, temporary downloads and task-local dependencies that are no longer needed. Keep intentionally maintained, tracked, referenced or reusable scripts and evidence required for review. Do not remove unrelated ignored or untracked files.
- Remove your own disposable Git worktree only after verifying it is clean, inactive and all meaningful commits are safely retained remotely; delete a task branch only when its work is merged or otherwise safely retained and no review depends on it. Use normal non-forced Git housekeeping. Never remove the primary checkout, long-lived branches, or another agent's worktree.
- If a task cannot be safely cleaned, leave the affected resources in place and explain why. Include a short cleanup summary in your final handoff, listing resources removed and anything intentionally retained. The coordinating agent checks this for each subagent, including failed or cancelled tasks.
