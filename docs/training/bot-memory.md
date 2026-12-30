# What a named bot remembers

A named bot keeps a population of pilots. A checkpoint records the whole population in rank order at the end of a generation, including pilots you never display. The next generation can inherit each pilot's network weights and mutation strength.

During a flight, a pilot's [gated recurrent unit](neural-network.md), or GRU, holds 16 values. They carry across screen joins and reset to zero before the next flight. The checkpoint leaves out this short-term memory and any flight in progress.

## Bot identity and appearance

In **Bot memory**, **Saved bot** shows the last six characters of the ID beside the name. The ID keeps each bot's population, history and available course lengths separate, even when two bots share a name.

When you open **Training**, the game lists local saves and loads the most recently updated bot. Choosing a bot loads its checkpoint and chart without starting the worker. If you switch while a load is in progress, only the last selection takes effect.

After training ends or you select **Stop**, you can switch bots or rename one. **Rename** followed by **Apply** keeps the ID. **+ New bot** starts a separate history.

You can keep several bots in this version. The plan is to let guests train [one bot for each browser profile and site address](../project-brief.md#guest-play-and-free-accounts-approved-backlog). You would choose which one to train. Your other bots would stay in the browser, inactive, with their progress and looks. To train a different one, you would first have to erase the active bot.

The thumbnail under **Training plan** shows the selected bot's look. To change it, open **Workshop** and choose **Apply look** or **Save look** after your edits. Return to **Training** and select **Use workshop look**. When the palette, expression, and accessory match, the button reads **Workshop look applied**.

Copying a look keeps the bot's name and ID. A new bot saves its look with its first checkpoint. Later workshop edits affect the bot only when you copy the look again.

## Which population starts a level

| Action | Population and level | History |
| --- | --- | --- |
| **+ New bot**, then **Start training** | A new ID and a fresh training seed. Every pilot starts with random weights. | Both generation counts start at zero. The first complete generation creates the first checkpoint. |
| **Resume this level** | Restores the checkpoint's population, course, rewards, budget, training seed, and random generator state. Discards draft edits. Keeps the current visible count up to the population size, or zero in **Maximum**. | The unfinished level keeps its summaries. Training starts with the next generation and stops at the original limit. |
| **Next level** | Uses the latest ranked population as parents, your current settings, and a fresh [training seed](levels.md#fly-the-course). The population size can change. Slot zero keeps the previous winner. | The level count and chart start over. The bot keeps its lifetime count. The previous winner becomes the baseline for [comparison](results.md) on the new level's test caves. |

**Resume this level** and **Next level** use the latest checkpoint in this tab, even if the browser has yet to save it. After a reload, only the last successful save is available.

You can choose **Next level** after stopping an unfinished level. The first checkpoint of the new level replaces the previous population in this tab. The first successful write, including an automatic retry, replaces the stored population. If another tab changed the save, the new population stays in this tab only.

History keeps the previous level's saved results. You cannot restore its pilots from those results or recover unsaved generations you left behind.

## How experience changes the next level

**Generations inherited** equals **Lifetime generations** minus the completed generations in this level. **Generation 1 training** uses that difference to identify how the level began. Zero means **Fresh start**. A positive count means **Continued from this bot’s trained population**. Resuming keeps the original label.

For example, a bot with 12 lifetime generations and two in this level inherited 10. Resuming keeps that number. Continuing starts the next level with 12 inherited generations.

Each bot starts with two screens. Every five completed generations unlock one more screen for future [training courses](levels.md), up to six at 20 generations. The game checks the selected bot's limit again when you start a new level. Unlocking a screen leaves the active course unchanged. These limits apply to local practice only.

A generation counts toward this limit when the tab receives its checkpoint. A summary alone cannot unlock a screen. Each level allows 16 to 1,024 pilots and 1 to 100 generations.

## How to return to a level

**Pause training** keeps the session in the tab. **Resume** continues it. Pausing creates no checkpoint. **Stop** ends the run and discards any unfinished generation. If you stop a new bot before its first checkpoint, **New run** starts over.

To leave and return to an unfinished level, check the save before closing the tab.

1. Once a generation completes, select **Pause training**. In **Bot memory**, check the bot ID and **Lifetime generations**.
2. Before closing the tab, wait for **Saved here**. If you see a warning, [check the save status](#when-a-save-becomes-recoverable) first.
3. Reopen the same game in the same browser profile. Choose the bot under **Saved bot**.
4. Check **Generations left** and select **Resume this level**.

## What survives a reload

The game saves bot populations and histories in IndexedDB without requiring a profile. If it cannot open the database, you can still train a new bot in this tab. Clearing the game's browser data can remove saved bots. Local training does not sync weights to an account or publish a competition entry.

The game uses separate `localStorage` keys for the profile and display choices.

- If you tick **Remember me in this browser** and select **Save profile**, the game stores your nickname, character name, and workshop look under `darwins-drones.profile.v1`. **Forget saved profile** leaves bots and display choices intact.
- The game saves your explicit language, text size, motion, and graphics choices under `darwins-drones.display.v1`, even without a saved profile. If storage fails, the changes still apply in this tab.

| Bot data in IndexedDB | Contents |
| --- | --- |
| Current checkpoint | The full ranked population with each pilot's weights and mutation strength. The checkpoint includes the level plan, training seed, generation, whether the level inherited parents and the random generator state for [evolution](evolution.md). Scrolling plans also keep the route seed, length and any custom choices and edits. |
| Bot details | ID, name, look, revision, update time, checkpoint size, plan, seed, level and lifetime generation counts, completion status, and current level history. |
| Generation history | Generation number, evaluated count, population size, completion status, training flight time, and summaries of scores, rewards, completion, progress, and health. Every tenth generation also stores validation seeds and statistics for the starting population and each tested champion. |
| Earlier levels | The previous level's last saved details and summaries, without a restorable population. |

With 256 pilots, the weights alone take 3,061,760 bytes at 2,990 four-byte weights per pilot. Compact summaries let the chart grow without storing another population for every generation. The tab keeps checkpoint bytes for the selected bot, outstanding writes and unsaved bots. It can list the rest by their details alone.

The saved history restores the chart and **Generation 1 training** counts. **Latest validation** shows the most recent saved batch of three caves. It lists the starting population, this level's first champion, and the champion from that validation generation. A level with fewer than ten completed generations has no validation batch.

Reloading clears group tracks, the [comparison on screen](architecture.md#which-champions-you-are-watching), **Replay memory**, and the eight-cave **Champion comparison** statistics. Resumed training can produce a new comparison. The [training rates](architecture.md#what-the-rates-measure) exclude restored generations, even when their summaries contain flight times.

On resume, the engine restores the champions from generation 1 and every tenth generation, plus the previous level's winner when present. If validation remains, it rebuilds a fresh level's starting population from the seed. A continued level stores its starting population while validation still needs it. **Next level** checks the entire checkpoint and uses only the ranked population to start the new level.

## When a save becomes recoverable

**Save · gen** in **Run details** shows the generation and size of the latest checkpoint for this level. **Saved here** in **Bot memory** confirms that the browser has stored the bot details and checkpoint together. Until the first write succeeds, a new bot has no recovery point after a reload.

Each bot can have one write in progress and one waiting. If generations 2 and 3 finish while generation 1 saves, the next write includes the generation 3 population and all three summaries. While a copy waits or a save retry runs, you cannot start or resume a level for that bot.

```mermaid
flowchart TD
	accTitle: Retrying a failed local save
	accDescr: The tab keeps the latest checkpoint after a temporary failure. A retry checks the saved revision before writing. A conflict leaves the other tab's save intact.
	F["Temporary write failure"] --> T["Keep checkpoint in tab"]
	T -->|Retry save| C["Check stored revision"]
	C -->|Matches| W["Write latest save"]
	C -->|Changed| B["Block retries"]
	W --> S["Saved here"]
	B --> K["Keep tab open"]
```

*Figure 1. Select **Retry save** or wait for the next checkpoint. A retry writes the latest checkpoint and history together. If another tab changed the bot, its save stays intact and your unsaved progress remains in this tab.*

## What to do if a save fails

Keep the tab open. **Saved bot** marks copies left in this tab after a failed write as **Not saved**. If you switched bots, select the affected bot again to check its status.

| Message | What to do |
| --- | --- |
| **Saving…** | Wait for **Saved here**. A retry keeps the unsaved warning until the write succeeds. |
| **Latest generation not saved** | The worker sent a summary without a checkpoint. The previous checkpoint still applies. The worker tries again at the next generation boundary. **Retry save** cannot recreate a missing checkpoint. |
| **This tab only** or **Storage full** | Choose **Retry save** to write the newest checkpoint and edits. The game also retries automatically when a later generation produces a checkpoint, even with group graphics off. If training has ended, use the button. |
| **Couldn’t read the saved bot list** | **Retry loading bots** adds any newly found bots without switching bots or clearing your draft. It does not save your work. **Retry save** checks the list first if it is still unavailable. |
| **Another tab changed this bot** | Keep this tab open to use its copy. The game blocks manual and automatic retries for this bot. It leaves the other tab's save intact and cannot merge the histories. |
| **Couldn’t load this bot** | The game could not read the selected save. Training stays blocked for that selection. **Retry** repeats the load. |
| **This save is incompatible or damaged** | The stored details or checkpoint failed the browser's checks. Save retries stop. Select another bot or create one. The game leaves the stored copy intact. |

The game requests a warning before you close or reload the tab if any bot has a pending write or unsaved copy. It also requests one if the worker missed the latest checkpoint. Browsers can close a tab without showing the warning, especially on mobile. Closing the tab loses any progress held only there.

## Which saves are compatible

The game stores bot details and checkpoint bytes separately in version 2 of its IndexedDB database. A digest links the bytes to the bot ID, revision, update time, size, plan, seed, progress, and history. The digest excludes the name, look, and visible count in the bot details. Version 1 entries lack the digest. They stay listed but cannot load or accept new writes.

The engine checks the binary checkpoint separately on resume and continuation. It requires the `PIPS` version 2 format and the matching game build, `dd-experiment@0.1.0`. The engine also checks the network dimensions, parameter count, record lengths, checksum, and pilot values.

| Rules in the checkpoint | Required version |
| --- | --- |
| Single room without `route` | Generator 3, motion 2, and rewards 2 |
| Scrolling plan with `route` | Generator 4, motion 3, and rewards 3 |
| Input order, seed schedule, evolution, and network layout | 1 |

Opening a generator 3 save prepares a separate scrolling draft. **Resume this level** keeps the original room, motion, and rewards. **Next level** uses the saved ranks as parents for a new generator 4 level under [rewards v3](evolution.md#how-a-cave-contributes-to-the-score).

A save can pass the browser checks and still fail the engine checks. Both actions reject generator 2 saves, version 1 checkpoints, and scrolling saves with motion 2 or rewards 2.

If you see **This save is incompatible with this version’s game rules**, you can still read the selected bot's saved history. The game blocks training, renaming, and appearance changes for that bot. Choose another bot or **+ New bot**. The rejected save stays intact.

The storage unit tests simulate failed commits, mismatched records, and conflicting writes. They use a test double for IndexedDB. They do not measure how much space a browser will allow or how long it will retain a save.

### What happened to an older save

The previous player and the [offline candidate](results.md#offline-player-speed) resumed copies of the same generation 1 guest save in Chromium. Both completed generations 2 through 5 in the original G3 **First flight** room. All four checkpoint hashes and scores matched.

The candidate added `choices` to comparison frames and `simulatedMs` to new generation summaries. After the test excluded those two fields, the worker replies matched byte for byte.

After **Next level** and one generation on three G4 screens, reloading showed the same bot with six lifetime generations and the completed G3 level in its history. Keep the original file and browser profile. Moving the game can hide local saves. This test covered one offline upgrade in one browser.

[Training guide](README.md) · [First run](first-run.md) · [How training runs](architecture.md)
