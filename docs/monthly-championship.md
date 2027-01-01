# The monthly challenge

This is the main game. Training is how players get ready for it. Other documents also call it the monthly championship.

**It isn't open yet.** On 1 January 2027, [the server](../backend/README.md#the-monthly-challenge) can take a bot, fly it, compare two runs and keep the better one. Nothing makes the secret cave yet, and the pages, the board, the end of the month and the admin section are missing. The [roadmap](roadmap.md#what-the-challenge-still-needs) has the order.

One course per calendar month. Players train against fresh random terrain and submit a frozen pilot and drone.

## The race runs on the server, and the cave stays secret

These two rules make the challenge fair. Every design, plan and release must keep them.

1. **Every official attempt runs on the server.** The browser sends the chosen pilot and drone and gets a result back. It never flies an official attempt, and a result it calculates itself never counts. So the challenge can't open without a server.
2. **No player sees the cave until the month ends.** During the month, players get their result and rank, with the time and HP at each gate. The cave's shape, pictures and position data stay on the server, so they can't be found in the page, its files or its network traffic.

| | Where it runs | What the player sees |
| --- | --- | --- |
| Training and practice | In the browser, on fresh random caves | Everything |
| Official attempt, during the month | On the server | The result and a [checkpoint replay](#watching-an-official-attempt) without the cave |
| Official attempt, after the month ends | Already flown | The real cave, with the full replay of their saved run and the top 10 |

During the month, the player gets a schematic instead of the map: a straight line with evenly spaced gates, where Pip moves from gate to gate and shows how far she got. It gives away no turn, height or distance. This is the [checkpoint replay](#watching-an-official-attempt).

The course's seed never leaves the server, even after the month ends. [What reaches the browser](#what-reaches-the-browser) has the full list.

## Rules

| Rule | Decision |
| --- | --- |
| Rotation | Open the new course at 00:00 UTC on the first day of each month. Archive the previous standings. |
| Course | Make the monthly course harder than the toughest training cave and substantially longer than the longest training cave available to any bot. |
| Practice | Offer unlimited fresh layouts in the player's chosen styles, including caves built section by section. Publish the theme and challenges. Reserve every official seed for competition permanently. |
| Eligibility | Signed-in account with a verified email, any eligible chassis, new or previously saved pilot. [Guests](project-brief.md#guest-play-and-free-accounts-approved-backlog) can't enter, and neither can an [admin](project-brief.md#admin-section-approved-backlog), who can see the cave, unless a setting allows it for testing. The player can enter another trained bot from a different slot on the next attempt. If the game gets a new kind of brain during a month, such a bot [waits for the next race](#details-of-the-saved-run). |
| Attempts | Five per UTC day across all pilots and chassis. They count for the mailbox, so a new account with the same address [brings no new tries](../backend/README.md#the-tries-of-a-day). Rewatching a result costs no attempt, and neither does sending the same bot again. |
| Saved run | One per account, division and month. After an attempt, the game says whether the bot did better, and [asks before it replaces the saved run](#one-saved-run-per-player). |
| Simulation | Freeze the pilot weights, chassis specification, engine, rules, course, and environmental events. Reset recurrent memory. Run each entry independently without contact between drones. |
| Finish | Pass all checkpoints in order and cross the finish within the course time limit with positive HP. No respawn. |
| Ranking | Fastest finish wins. Break ties by higher remaining HP, then the attempt submitted first. Use official simulation time, independent of playback speed. |
| Incomplete flights | Rank them after every finish, [by how far the bot got](#two-failed-flights): first the gates, then the way to the next gate. Distinguish timeout from destruction. |
| Rewards | Cosmetic items and profile achievements for signed-in accounts. The server grants them only from results it has verified as eligible. Past guest play and importing a guest save earn nothing. Training rewards never affect race scoring. |

## One saved run per player

Normal and Advanced each have their own leaderboard. Each account keeps one best run per division each month. All subsequent comparisons and replacements apply within that division. The five daily attempts, waiting period and duplicate-brain rule apply across both. Official flight scoring is identical.

Normal is reserved for verified card-only training. Advanced covers manual settings, legacy bots and unverified brains. During private testing the editor is disabled. The server assigns raw submissions to Advanced. A client label cannot prove training history. The challenge stays closed pending trusted admission and the player-facing race screens.

**Decided on 31 December 2026.** Each player has at most one active entry in a month's challenge.

1. **Fly.** The server flies the attempt and keeps the result.
2. **Compare.** The player sees the race, then whether the bot did better than their saved run. The times, gates and HP show by how much. [Between two failed flights with the same number of gates](#two-failed-flights), the game only says which one got further. The [ranking rules](#rules) decide what is better, so a failed flight never beats a finish.
3. **Ask.** If it did better, or if nothing is saved yet, the game asks whether to save this run. Saving replaces the earlier one. If it did worse, the saved run stays and the game says so.
4. **Save.** The server stores the run, so that exact run can be replayed: on the straight line during the month, and in the real cave afterwards.

### Details of the saved run

Decided on 31 December 2026:

- **The same bot sent twice costs no try.** The flight would be the same, so the game says so. The server keeps a fingerprint of each brain with its drone for this, also after it has deleted the brain.
- **An open question comes before the next try.** It waits for the player's next visit.
- **A new kind of brain waits for the next race.** The month's engine is frozen, so it can't fly a brain with other inputs or another size. The game says so. On preprod, the test race can end early and another one start.
- **The run that isn't kept loses its recording at once.** For a worse run, that's as soon as it has flown. Its time and gates stay in the player's own list of attempts.
- **Attempts that weren't saved go one month after the race.** By then, only their results and fingerprints are left.
- **A deleted account takes its results along.** The others keep their announced places, and the gap says "deleted account".

Proposed details:

- The server keeps the frozen pilot, the drone and the recorded flight, with the engine and course it used. So the replay stays exact even after a game update.
- The server decides what is better, and only offers a run that it flew itself.
- The run that isn't kept loses its brain together with its recording. The fingerprint stays, as above.
- If the month ends before the player answers, the better run counts. So nobody loses a result by closing the page.
- Only one attempt of a player flies at a time.
- If the server can't fly a brain at all, that costs no try, and the game says so. The player can send another one.
- If a flight breaks off without a result, the server tries it again, a minute later at the earliest. After three starts, it costs the try, and the game says so. That only happens if another bot gets through the same cave, so nobody pays for a fault of the server.

### Two failed flights

**Decided on 31 December 2026.** Of two failed flights, the one with more gates is ahead. If both have the same number, it's the one that got closer to the next gate, or to the finish after the last one. **That distance follows the way through the cave, never a straight line.** In a U-turn, the next gate can be right behind the wall and still far to fly.

Proposed details:

- **In wide rooms, only the way across counts.** In shafts and bends, up and down count too.
- **The closest point counts, not where the flight ended.** Whoever turns back loses nothing, and flying past a missed gate brings no more than reaching it.
- **The server compares the exact distances.** It keeps them as whole ten-thousandths of a unit, so that equal stays equal. Pip is 25,000 times wider than that.
- **If they are equal, higher remaining HP wins, then the attempt submitted first.** That's the same as for two finishes with the same time.
- **The player hears one of three things:** "further than your saved run", "not as far" or "just as far". If the new run is better, the game asks whether to save it. That can also happen after "just as far", if the new run has more health left.
- **The word is decided once,** against the run that was saved at that time. It stays the same when the player saves another run. Otherwise the player could sort all attempts by distance, and learn more about the cave.
- **During the month, all failed flights with the same number of gates share one place on the board.** Their exact order appears when the month ends.

**The game never shows the distance,** a share of the way, or a place that would tell it, because [the cave stays secret](#the-race-runs-on-the-server-and-the-cave-stays-secret). That holds for the page, its answers, the export and the logs. The marker still stops at the last gate.

## The top 10

**Decided on 31 December 2026.** Whoever watches a challenge can also see its ten best bots.

| | Players see the top 10 | The admin sees |
| --- | --- | --- |
| During the month | On the [straight line](#watching-an-official-attempt), from gate to gate | The top 10 and any single bot, on the line or in the real cave |
| After the month ends | Flying through the real cave | The same |

Each division’s top 10 comes from its own saved runs. Proposed: each bot appears with its look and its name on the board. During the month, the same limits apply to these bots as to the player's own: gate numbers, times and HP, never a position or a distance.

**Whoever competes accepts that their flight is shown to others.** There is no separate choice for it. The game says so before a player's first attempt. Others see the name that the player chose for the board, never an email address.

## Watching an official attempt

The player should be able to tell where they gained time, when they lost health, and how close they came to beating their saved run. The following presentation is the initial design for that requirement.

### Race view

Show the player's customised drone in a straight illuminated lane. Put their saved run in a second lane as a translucent ghost. The player can also show the [top 10](#the-top-10) on the same line. Draw evenly spaced gates labelled by checkpoint number. The distance between gates on screen is always the same, regardless of the cave's shape or length.

1. **Start.** Display the drone, pilot, monthly theme, and attempts remaining. Use a short countdown. Label the animation "Checkpoint replay" so players know how it relates to the simulation.
2. **Race.** Animate the markers between successive checkpoint times. Crossing a gate triggers a pulse and reveals elapsed time, HP, and the time difference against the saved run at that gate. Use words and signed numbers as well as colour. The gap between gates is illustrative.
3. **Damage.** Show an impact effect at the next reported gate if HP dropped since the previous one. Show the total loss for that interval. Do not depict the actual collision angle, time, or location.
4. **Finish.** Show the official time, HP, the difference from the saved run, and the rank this run would have if saved. For a failed flight, that's [the place that it would share](#two-failed-flights), as proposed there. Highlight the interval with the largest time gain or loss. Keep the result available immediately through **Skip to result**.
5. **Incomplete flight.** Stop at the last confirmed gate and mark the following interval as unfinished. Show the cause and final HP, but never when the flight ended. For a failure before gate one, keep the marker at launch. If the saved run failed after the same gate, [say which one got further](#two-failed-flights), in words only. Never interpolate a finish or estimate the crash location.

Until a run is saved, show a single lane. If either run didn't finish, compare only at gates both reached. Omit unavailable comparisons. Reduced motion mode presents the same split table with static markers. Localise times, labels, and accessible text in English and French.

### Example from a completed attempt

| Gate | Elapsed | Saved run | Cumulative gap | HP |
| --- | ---: | ---: | --- | ---: |
| 1 | 8.4 s | 8.7 s | 0.3 s ahead | 100 |
| 2 | 17.9 s | 17.4 s | 0.5 s behind | 82 |
| Finish | 26.10 s | 26.30 s | 0.20 s ahead | 82 |

At gate two the player sees the lead change and the loss of 18 HP. The final interval takes 8.2 seconds against the ghost's 8.9. The player gains 0.7 seconds and wins by 0.20. None of those figures identifies the direction of a turn.

## What reaches the browser

While a month is active, create a separate race summary on the server. Render the entire checkpoint replay from this summary and the player's cosmetic choices. A local timer can play back a completed result. The server does not need to stream the simulation.

| Available during the month | Kept on the server during the month |
| --- | --- |
| Theme, rules, pilot and drone display details, attempts remaining | Seed, generated geometry, world positions, event schedule, course assets specific to the layout |
| Ordered gate numbers, elapsed split times in tenths of a second, HP at gates | Distances between gates, sensor rays, checkpoint vectors, heading, velocity, throttle, memory state |
| Result, finish time in hundredths, remaining HP, rank, comparison to the player's saved run, and the same summary for the top 10 | Per-tick state, exact impact details, full replay, raw simulation logs |
| Which of two failed flights with the same number of gates got further | How far each got after its last gate, and when it ended |

Apply this boundary to shared results, exports, and replays as well as the main UI. Do not send the map to a hidden renderer. Use decorative motion independent of the pilot's controls. The split times reveal relative difficulty, so keep the feedback coarse and enforce the daily submission limit.

Practice flights always allow full visualisation. After the month closes, show the real cave to every player, including those who didn't enter. Unlock the full replay of each player's saved run, for that player, and those of the [top 10](#the-top-10), for everyone. The client never receives, displays, or uses official seeds, even after the month closes. Seeing the cave or a replay does not expose neural weights or enable official courses in training.

### What the admin sees

The [admin section](project-brief.md#admin-section-approved-backlog) is the only exception to this boundary. During the month, the admin can watch the [top 10](#the-top-10) and every single bot on the real cave. These answers need the admin role, and have their own list of approved fields. No player's page, export or request can use that list. The seed and the bots' weights stay on the server for the admin as well.

## Acceptance checks

- Before opening entries, compare the number of playable sections in the monthly course with the maximum across all training plans and bot experience levels. Check that the monthly course is substantially longer. Compare the turns and clearances with the hardest training layouts and check that the route remains passable.
- Check that neither the checkpoint replay nor the full replay needs or includes an official seed.
- Two different layouts with identical summaries produce the same lane animation and split table.
- First attempts, lost leads, recovered leads, timeouts, destruction before gate one, and slower finishes have useful, honest results.
- The player can skip, replay, or use reduced motion without changing a result or consuming attempts.
- The server refuses an entry from a guest or an account without a verified email. It denies a reward when it can't verify the result, whatever the client reports.
- The sixth submission in a UTC day is refused even when the player switches bots. The next UTC day restores the allowance.
- A month rollover archives the final standings, opens the new course, and releases only the appropriate replays. Training saves and pilots survive the change.
- A player's account, a guest and a blocked admin are refused every admin page and answer. An admin account is refused every official attempt, unless the site's setting allows it. Without that setting, the answer is no. During the month, no player's response contains a field reserved for the admin.
- Once the month has closed, a player without an entry can open its real cave. Before that, the same request is refused.
- After a better attempt, the saved run changes only once the player agrees, or when the month ends without an answer. A worse attempt never changes it. A repeated answer, or one given after the month ends, changes nothing.
- Of two failed flights with the same number of gates, the one that got closer to the next gate along the way is ahead, also in a U-turn. No answer, export or log holds the distance.
- Every result, refusal and crash appears from a full minute on that the server chose before the flight. Until then, nothing shows that the flight is over: not the page, the next try, the tries left, the state of the race or the player's data. So nobody can tell how long the bot flew.
- All flights of a race take the same number of full seconds on the server, so the order of the entries alone decides who flies in which minute.
- The same bot sent again costs no try and doesn't fly. An open question comes before the next try.
- One month after a race, only its saved runs are left.
- A saved run replays exactly as it flew, also after the game has been updated.
- Before a player's first attempt, the game says that others can see their flight.
- The top 10 shows the same bots in the same order as the ranking. During the month it contains only published summary fields.
- Active-month responses to players contain only the published summary fields.

[Return to the project brief](project-brief.md)
