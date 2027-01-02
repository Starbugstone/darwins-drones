# What a named bot remembers

A named bot keeps a population of pilots. A checkpoint records the whole population in rank order at the end of a generation, including pilots you never display. The next generation can inherit each pilot's network weights and mutation strength.

During a flight, a pilot's [gated recurrent unit](neural-network.md), or GRU, holds 32 values. They carry across screen joins and reset to zero before the next flight. The checkpoint leaves out this short-term memory and any flight in progress.

## Bot identity and appearance

In **Training**, open the **Bot** panel. **Your bot** shows the last six characters of the ID beside the name. The ID keeps each bot's population, history and available course lengths separate, even when two bots share a name.

When you open the game, it loads your bot's checkpoint and chart without starting the worker.

### Rename a bot

Name a new bot before its first run, in **Bot name** in the **Bot** panel. If the name is empty or invalid, the training button is off. Select **Fix the bot’s name** beside it to go to the field. To rename a bot later:

1. Wait for training to end, or select **Stop**. You can't rename a bot while its level is running or paused.
2. In the **Bot** panel, select **Rename**.
3. Enter a name of 1 to 24 characters.
4. Select **Apply** or press Enter. To keep the old name, select **Cancel** or press Escape.

The bot keeps its ID, levels, and progress. **Name** in the **Workshop** belongs to your profile, so changing it doesn't rename the bot.

### Change the flight body

Select **Choose body** in the training preview to open **Workshop**. Choose **Pip**, **Miso**, **Zip** or **Luma** under **Flight body**. A new bot starts as Pip and takes the suggested name until you give it your own. Compare the [four bodies](README.md#look-at-pip-in-the-workshop) before starting.

Starting training locks the body. If you stop before the first checkpoint, the bot has no brain to keep and you can choose again. If you reload at that point, the browser remembers the name and body you last started training. Once the bot has a brain, **Stop**, **Resume this level**, **Next level** and reloading all keep the same body. You can still change its name and outfit.

- **Guest.** To train a different body, [erase your bot and its brain](#start-fresh-with-a-blank-brain). Once you confirm, **Choose body** returns in the **Bot** panel.
- **Private garage.** Each of the five slots keeps a separate bot. Choose **New bot** in **Profile** to use a free slot. To reuse an occupied slot, select **Delete bot…** and confirm. Only that bot, its brain and its history are erased.

### Change its look

To change the look, select your bot's name in the header to open the **Workshop**. Choose **Apply look** or **Save look** after your edits. The workshop keeps this look in your profile. It then tells you that your bot isn't wearing it yet. Select **Put this look on**, followed by your bot's name, to make the bot wear it. The button is under the one that saved the look, and at the top of the page. A new bot needs a valid name first, so **Fix the bot’s name** takes the button's place until it has one. **Use workshop look** in the **Bot** panel does the same.

Copying a look keeps the bot's name, ID and flight body. A new bot saves its look with its first checkpoint. Later workshop edits affect the bot only when you copy the look again. The profile preview shows your saved outfit on the selected body. **Undo edits** restores the outfit and profile name while keeping your body selection.

## One bot without an account

Without an account, you train one bot in each browser profile, at each address or file you open. You can use every training course and reward control, and all the starter looks. The [guest policy](../project-brief.md#guest-play-and-free-accounts-approved-backlog) explains the limit.

If this browser already holds several bots, the game asks **Which bot will you train?** Nothing is selected in advance.

1. Compare each bot's name, look, ID and lifetime generations.
2. Select one, then select **Train** with its name.

You choose once. To change later, you'd have to [erase the bot you chose](#start-fresh-with-a-blank-brain) and lose its progress. The other bots stay on this device, unchanged and inactive.

If the game can't open your choice, it changes no saves. The **Bot** panel shows what to do next.

- If the browser couldn't read the save, select **Try again**, then choose again.
- If the save is incompatible or damaged, select **Keep inactive and start over…** and confirm. The save stays on this device. You can then pick another under **Or bring back an older bot**. The save you set aside stays in that list, but it still won't open.

If the browser allows no saves, or you choose to [play without saving](#play-without-saving), your bot lasts as long as the tab. The **Bot** panel and **Profile** both say so. **Profile** also warns you when your latest progress isn't saved, or when the game couldn't check your save.

Public registration isn't open yet. An account will be free, and training never needs one. **Free accounts**, in **Profile**, marks what an account may add as **Planned**. Nothing there is open, and playing as a guest earns nothing towards it. Guest play sends your saves nowhere. The [preprod test build](../../frontend/verification/accounts/README.md#what-is-saved) has five private slots. Signing in leaves your guest bot on this device.

### A bot with the older sensors

The new sensors look farther and two of them change direction. The same numbers now mean different things to the brain. On opening the new game, a guest gets a fresh brain with the same name, look and plan. The browser keeps the old save unchanged.

### A bot that used four outputs

Pip now chooses a direction and strength for each axis. A brain trained with four independent jet controls cannot fly with these controls. Guest bots start again as described below. The game keeps the original save.

### A bot that learned to fly with gravity

Pip now flies [as if in space](pip-reactions.md#read-the-four-jets). Nothing pulls her down and nothing slows her, so she has to steer and brake with all four jets. She is also [more fragile](levels.md#check-the-gates-and-wall-contacts), so a hit costs her more. A brain that learned to hold her up against gravity can't fly here. Every bot starts again from zero.

When you open the game, you get a new bot with your old bot's name, look, plan, and pilots per generation. **Start training** is ready. A note says why, and it goes away once the new bot is saved.

- **Your profile, display settings, and sound** stay as they were.
- **Your old bot** stays on this device, unchanged. The game counts it in **Bot** and can't fly it any more.
- **If your old bot's record is damaged**, the new one still takes its name and look, and starts with the default plan.
- **If you had several old bots**, the new one takes the name and look of the one you used last. All of them stay on this device.
- **Old bots keep using a little storage**, and the game has no button to erase them yet. If the new bot shows **Storage full**, free some space on your device, then select **Retry save**. If you see **Storage full** as soon as you select **Start training**, select **Try again** instead, or [play without saving](#play-without-saving).

### A bot with a smaller memory

Pip's short-term memory grew from 16 values to 32 before she lost gravity. A bot trained with the smaller memory also learned to fly with gravity, so you [start again in the same way](#a-bot-that-learned-to-fly-with-gravity).

### A bot from before the four jets

Pip used to have two boosters instead of four jets. A bot from that time also [starts again in the same way](#a-bot-that-learned-to-fly-with-gravity).

### Start fresh with a blank brain

To train from nothing again, erase your bot and start a new one. Erasing is permanent.

- **You lose** every trained pilot, the results of all levels and the unlocked screens.
- **You keep** your profile, the look saved in the Workshop, your display settings and any older bots on this device.

The new bot starts with random brains, the default look and the default plan. You can't switch to an older bot until you erase the active one.

1. Stop training and wait for **Saved here**. If you play without saving, there's nothing to wait for.
2. Select **Start with a blank brain…**. You'll find it beside the title of the **Brain** page, in the **Bot** panel, and in the notice above **Next level**. On a phone, open **Bot** from **Menu**. The notice leaves this choice out there.
3. Check the name, ID and lifetime generations in the message.
4. Select **Erase and start fresh**, or **Cancel** to keep the bot.
5. The **Bot** panel opens on the new bot's name. Type one, or select **Reuse the name**, followed by the old bot's name.

This erases one bot. The game has no button that erases them all.

Unless you play without saving, you can't erase a bot while its latest progress is unsaved. A generation that [wasn't kept](#what-to-do-if-a-save-fails) doesn't count: it's lost once you stop training, so there is nothing to wait for. On **Brain** and in **Bot**, the text beside the button says what to do. From the notice, the message itself says it. If a save failed, select **Retry save**. If storage is full, free some space on your device first. If you can't, reload the page. You lose this tab's unsaved progress, but you can then erase the bot's last save, if it has one.

If older bots remain, **Or bring back an older bot** offers them. If your bot changes while the message is open, nothing is erased.

## Her first brain

A bot keeps a copy of its very first brain, the champion of generation 1 in its first level. After every **Next level**, [How Pip learns](how-pip-learns.md) can still show that brain beside today's.

- **The copy is small.** It adds about 27 KB to a save of several megabytes.
- **It doesn't train.** The copy never changes how a bot flies or learns.
- **The training comes first.** If the browser has no room for the whole save, the game leaves out the copy and tries once more. This helps only when a few kilobytes are missing. If that save fails too, you see **Storage full** as before.
- **A lost copy can't come back.** After a reload or the next level, the page then compares today's brain with the champion of the last level.

## Which population starts a level

| Action | Population and level | History |
| --- | --- | --- |
| **Start training** with a new bot | A new ID and a fresh training seed. Every pilot starts with random weights. A bot that [learned to fly with gravity](#a-bot-that-learned-to-fly-with-gravity) also starts this way. | Both generation counts start at zero. The first complete generation creates the first checkpoint. |
| **Resume this level** | Restores the checkpoint's population, course, rewards, budget, training seed, and random generator state. Discards draft edits. Keeps the current visible count up to the population size, or zero in **Maximum**. | The unfinished level keeps its summaries. Training starts with the next generation and stops at the original limit. |
| **Next level** | Uses the latest ranked population as parents, your current settings, and a fresh [training seed](levels.md#fly-the-course). The population size can change. Slot zero keeps the previous winner. | The level count and chart start over. The bot keeps its lifetime count. The previous winner becomes the baseline for [comparison](results.md) on the new level's test caves. |

**Resume this level** and **Next level** use the latest checkpoint in this tab, even if the browser has yet to save it. After a reload, only the last successful save is available.

The notice above **Next level** says which case applies, with your bot's name. In the simple view, **Change plan** asks where to go first, and the notice is above **Train** there. If the level is unfinished, a save failed or a generation was lost, the warning also stands above **Next level**. Each level trains the same line of pilots further, but nothing guarantees a better flight. Every generation flies three new caves, and new reward settings can lead the pilots elsewhere. [Compare champions on the same test caves](first-run.md#check-for-improvement-on-fresh-caves) to see whether training helped.

You can choose **Next level** after stopping an unfinished level. The first checkpoint of the new level replaces the previous population in this tab. The first successful write, including an automatic retry, replaces the stored population. If another tab changed the save, training stops here and [only a reload](#what-to-do-if-a-save-fails) opens the saved version.

History keeps the previous level's saved results. You cannot restore its pilots from those results or recover unsaved generations you left behind.

## How experience changes the next level

**Generations inherited** equals **Lifetime generations** minus the completed generations in this level. **Generation 1 training** uses that difference to identify how the level began. Zero means **Fresh start**. A positive count means **Continued from this bot’s trained population**. Resuming keeps the original label.

For example, a bot with 12 lifetime generations and two in this level inherited 10. Resuming keeps that number. Continuing starts the next level with 12 inherited generations.

Each bot starts with two screens. Every five completed generations unlock one more screen for future [training courses](levels.md), up to six at 20 generations. In [vertical caves](levels.md#climb-through-vertical-caves), it unlocks one more room. The game checks your bot's limit again when you start a new level. Unlocking a screen leaves the active course unchanged. These limits apply to local practice only.

A generation counts toward this limit when the tab receives its checkpoint. A summary alone cannot unlock a screen. Each level allows 16 to 1,024 pilots and 1 to 100 generations.

## How to return to a level

**Pause training** keeps the session in the tab. **Resume** continues it. Pausing creates no checkpoint. **Stop** ends the run and discards any unfinished generation. When these buttons change places, the new ones take no press until you've seen them for half a second. A double tap on **Pause training** can't stop a level, and one on **Compare flights** can't start the next. On a slow device, the buttons that start or resume a level can wait a little longer, because they replace your pilots or your plan. If you press one too early, it blinks. Press it again. If you stop a new bot before its first checkpoint, **New run** starts over with random brains.

To leave and return to an unfinished level, check the save before closing the tab.

1. Once a generation completes, select **Pause training**. In **Bot**, check the ID and **Lifetime generations**.
2. Before closing the tab, wait for **Saved here**. If you see a warning, [check the save status](#when-a-save-becomes-recoverable) first.
3. Reopen the same game in the same browser profile. Your bot loads by itself.
4. Check **Generations left** in **Bot**. Select **Resume this level** there or in the bottom bar.

## What survives a reload

The game saves bot populations and histories in IndexedDB without requiring a profile. If the browser has no database or clearly refuses access to it, you can train one bot in this tab. The same applies on a page where the browser [can't check saves](#what-to-do-if-a-save-fails). If the saves can't be read, training waits until you select **Try again** and the read succeeds. When the game can't tell whether the browser is blocking storage, it also offers to [play without saving](#play-without-saving). Clearing the game's browser data can remove saved bots. The game never sends saves to an account or publishes a competition entry.

The game uses separate `localStorage` keys for the profile, display choices, sound volumes, and the buttons for sound and Pip's movement in the **Workshop**.

- If you tick **Remember me in this browser** and select **Save profile**, the game stores your nickname, character name, and workshop look under `darwins-drones.profile.v1`. **Forget saved profile** asks you to confirm. It leaves bots and display choices intact.
- The game saves your explicit language, text size, motion, health bar, and graphics choices under `darwins-drones.display.v1`, even without a saved profile. If storage fails, the changes still apply in this tab.
- The game saves the five [sound volumes](pip-reactions.md#set-the-sound) under `darwins-drones.sound.v1` when you change one.
- The game saves whether you turned off **Sound**, for the whole game, or paused Pip in the **Workshop** under `darwins-drones.workshop.v1`. If nothing is saved there, sound is on.

| Bot data in IndexedDB | Contents |
| --- | --- |
| Current checkpoint | The full ranked population with each pilot's weights and mutation strength. The checkpoint includes the level plan, training seed, generation, whether the level inherited parents and the random generator state for [evolution](evolution.md). Scrolling plans also keep the route seed, length and any custom choices and edits. |
| Bot details | ID, name, look, revision, update time, checkpoint size, plan, seed, level and lifetime generation counts, completion status, and current level history. |
| Generation history | Generation number, evaluated count, population size, completion status, training flight time, and summaries of scores, rewards, completion, progress, and health. Every tenth generation also stores validation seeds and statistics for the starting population and each tested champion. The last one also stores how many caves the winner of the [final exam](evolution.md#the-final-exam) finished. |
| Earlier levels | The previous level's last saved details and summaries, without a restorable population. |

With 256 pilots, the weights alone take 6,772,736 bytes at 6,614 four-byte weights per pilot. Compact summaries let the chart grow without storing another population for every generation. The tab keeps checkpoint bytes for your active bot only. It knows older bots by their details alone.

The saved history restores the chart and **Generation 1 training** counts. **Latest validation** shows the most recent saved batch of three caves. It lists the starting population, this level's first champion, and the champion from that validation generation. A level with fewer than ten completed generations has no validation batch.

Reloading the page, starting or resuming a level, or starting over with another bot clears group tracks, the [comparison on screen](architecture.md#which-champions-you-are-watching), **Replay memory**, and the eight-cave **Champion comparison** statistics. Resumed training can produce a new comparison. The [training rates](architecture.md#what-the-rates-measure) exclude restored generations, even when their summaries contain flight times.

On resume, the engine restores the champions from generation 1 and every tenth generation, plus the previous level's winner when present. If validation remains, it rebuilds a fresh level's starting population from the seed. A continued level stores its starting population while validation still needs it. **Next level** checks the entire checkpoint and uses only the ranked population to start the new level.

## When a save becomes recoverable

**Save · gen**, in **Run details** under **Results**, shows the generation and size of the latest checkpoint for this level. **Saved here** in **Bot** confirms that the browser has stored the bot details and checkpoint together. A wide screen also shows it beside the bot's name in the bottom bar. Until the first write succeeds, a new bot has no recovery point after a reload.

Each bot can have one write in progress and one waiting. If generations 2 and 3 finish while generation 1 saves, the next write includes the generation 3 population and all three summaries. While a copy waits or a save retry runs, you cannot start or resume a level for that bot.

```mermaid
flowchart TD
	accTitle: Retrying a failed local save
	accDescr: The tab keeps the latest checkpoint after a temporary failure. A retry checks the saved revision before writing. A conflict leaves the other tab's save intact.
	F["Temporary write failure"] --> T["Keep checkpoint in tab"]
	T -->|Retry save| C["Check stored revision"]
	C -->|Matches| W["Write latest save"]
	C -->|Changed| B["Block training"]
	W --> S["Saved here"]
	B --> K["Reload the page"]
```

*Figure 1. Select **Retry save** or wait for the next checkpoint. A retry writes the latest checkpoint and history together. If another tab changed the bot, its save stays intact. Reloading opens that save and drops this tab's unsaved progress.*

## What to do if a save fails

Keep the tab open. A notice on the **Training** page says what this tab alone still holds. Select **Open Bot** there for the details. On a phone, **Menu** gives the same warning. The **Bot** panel marks a bot whose last write failed as **Not saved**.

| Message | What to do |
| --- | --- |
| **Check save** | You see this under the bot's name on its own pages or, on a wide screen, in the bottom bar. After a missed generation, **Bot** shows it too. The bot was saved before, but the latest check failed or the latest generation was missed. Open **Bot** and follow the message there. |
| **Saving…** | Wait for **Saved here**. A retry keeps the unsaved warning until the write succeeds. |
| **The latest champion wasn’t saved** | The worker sent a result without a checkpoint. The previous checkpoint still applies. The worker tries again at the next generation boundary and at the end of the [final exam](evolution.md#the-final-exam). **Retry save** cannot recreate a missing checkpoint. If you stop training first, everything since the previous checkpoint is lost. If only the save after the exam is missing, the last generation is stored and only the exam's new champion is lost. The notice above **Next level** says that the champion is lost. |
| **Storage full** when you start a new bot, or when you choose one of several | There's no room left to save a bot, so training waits. No save was changed. Free some space on your device, then select **Try again**. You can also [play without saving](#play-without-saving). |
| **This tab only** or **Storage full** after a generation | If storage is full, free some space on your device. Choose **Retry save** to write the newest checkpoint and edits. The game also retries automatically when a later generation produces a checkpoint, even with group graphics off. If training has ended, use the button. |
| **Couldn’t read the bots in this browser** in **Bot**, or **Couldn’t read your saves** in the bottom bar | Select **Try again**. Training stays blocked until the read succeeds. No save was changed. If you also see **Play without saving**, [read what it does](#play-without-saving) before you choose it. |
| **Couldn’t open your saves** in **Bot** | The browser may be blocking storage. [Try again or play without saving](#play-without-saving). |
| **Couldn’t check this save** in the bottom bar, or **Another tab may have changed this bot** in **Bot** | The browser may also have failed to read the saves. Select **Try again**. If this tab has no unsaved progress, that opens the latest save. If it does, the tab keeps that progress. You see the next message if another tab changed or erased the bot. |
| **Another tab changed this bot** in **Bot**, or **Changed in another tab** in the bottom bar | Select **Reload the page** or **Reload** to open what the browser now holds. Until then, this tab keeps its copy, but no retry can save it. Reloading loses its unsaved progress. The game can't merge the two histories. |
| **This browser doesn’t allow saves** | Keep the tab open for as long as you want the bot. Closing or reloading it loses the bot. |
| **This browser can’t save bots from this page** in the notice, or **This browser can’t check saves on this page** in **Bot** | Every save carries a checksum. Browsers can withhold the tool that computes it on a page opened over plain `http`, and some may do so for a file. The game then opens no saves and makes none, so bots already in this browser stay as they are. To keep a bot, open the game over `https`. If you opened a file, try another browser. |
| **This save is incompatible or damaged** in **Bot**, or **This save can’t be used** in the bottom bar | Select **Keep inactive and start over…** to set the save aside. You can then start one new bot or [bring back an older one](#one-bot-without-an-account). The game never erases the save. |

### Play without saving

Sometimes the first read of your saves fails, and the browser doesn't say whether it blocks storage or can't open the saves. A full disk can cause this too. Your saves may still be there, so the game lets you decide.

You get the same choice if storage is full when you start a new bot, or when you choose one of several. The game could read your saves, but it has no room to write anything more.

| Choice | What happens |
| --- | --- |
| **Try again** in **Bot** or the bottom bar | The game reads your saves again. First allow storage for this site or free some space. If the read succeeds, your bot loads. A new bot keeps its name, look and plan, so select **Start training** again. |
| **Play without saving** | You train a separate new bot in this tab only. Your saves aren't touched, and this tab never opens them again. You lose the new bot if you close or reload the tab. If you were starting a new bot, it keeps its name, look and plan. |

To get back to your saves, reload the page. The game then tries to read them again.

Once your bot is open in the tab, the game no longer offers this choice. If a later check fails, your bot and its unsaved progress stay in the tab. You can try again, or reload if another tab changed the bot. If the browser clearly refuses storage, there is no choice to make. You see **This browser doesn’t allow saves** and can train one bot in the tab.

### The warning when you close the tab

The game asks the browser to warn you before you close or reload the tab if your bot has a pending write or an unsaved copy. It does this on every page, including **Workshop**. It also asks if training is running or paused and the worker missed the latest checkpoint. Once training stops, that generation is already lost, so the tab closes without a question. Browsers can close a tab without showing the warning, especially on mobile. Closing the tab loses any progress held only there.

## How the game stores a save

A save at 1,024 pilots takes [about 55 MB](evolution.md#does-a-larger-memory-help). Copying it, computing its checksum and handing it to the browser used to freeze the page for a moment after each generation. A short worker, `frontend/src/bot-store/save.worker.ts`, now does that work:

1. The page starts one worker for each save and sends it the bot's details.
2. The worker asks for the population in parts of 4 MB. The page keeps its own copy, which the next level needs.
3. The worker computes the checksum and writes the save in one IndexedDB transaction. That transaction also checks that no other tab has changed or erased the bot.
4. The worker answers once the browser has committed the save. Only then does the game show **Saved here**.
5. After its first save, the page looks for the save itself. A browser could give the worker a storage of its own, and a save there would be lost.

A worker can only report that a save is stored. If it can't start, reports a failure, crashes, or stays silent for 15 seconds, the page stops it and stores the save itself. The page's own result is the one you see. If the worker had already stored that same save, the page recognizes it and leaves it as it is. Once the page has stored a save that its worker didn't, it saves without a worker until you reload.

If you close the tab during a save, the browser keeps either the whole new save or the whole one before it.

## Which saves are compatible

Custom room cards use the existing checkpoint format. Earlier Custom sections and the Vertical caves preset keep their original rules. A game built before the room plan reader can reject a bot once a custom room course enters its history. Reopen it with the newer game to recover the same bot. Leave the save in place.

The game stores bot details and checkpoint bytes separately in version 2 of its IndexedDB database. A digest links the bytes to the bot ID, revision, update time, size, plan, seed, progress, and history. The digest excludes the name, look, and visible count in the bot details. Version 1 entries lack the digest. They stay in the browser but can't load or accept new writes.

The checkpoint records which body flew the level. If an earlier game let you pick another body without training it, your bot keeps the body from its last checkpoint and the outfit you applied. The browser [keeps the recorded body beside the plan](../../frontend/src/bot-store/metadata.ts) so an older game can still read the plan and explain why it can't fly that body. Opening the save restores the recorded body even if an older game dropped the label during a rename.

The engine checks the binary checkpoint separately on resume and continuation. It requires the `PIPS` version 7 format and the matching game build, `dd-experiment@0.1.0`. The engine also checks the network dimensions, parameter count, record lengths, checksum, and pilot values.

| Rules in the checkpoint | Required version |
| --- | --- |
| Single room without `route` | Generator 3 |
| Scrolling cave | Generator 4 |
| Vertical cave or [custom room cards](levels.md#build-a-cave-with-room-cards) | Generator 5 |
| Plan with [extra rewards](evolution.md#rewards-for-how-she-flies), or with `time` above 3 | Rewards 7 |
| Every other plan | Rewards 6 |
| Pip | Motion 9, with no `chassis` field |
| Miso, Zip or Luma | Motion 10, including the matching [body identifier](../../engine/experiment/README.md#flight-bodies) |
| All | Input order 5, network layout 4, seed schedule 1, and evolution 1 |

Formats 1 to 4 come from before weightless flight. Format 5 already has 32 memory cells and keeps the first champion, but uses the older four-output brain. Format 6 uses signed controls with the old sensor ranges.

A save can pass the browser checks and still fail the engine checks, for example after a change to one of the rules above.

If you see **This save is incompatible with this version’s game rules**, you can still read the bot's saved history. The game blocks training, renaming, and appearance changes for that bot. In **Bot**, select **Keep inactive and start over…** to set it aside. You can then start a new bot or bring back an older one. The rejected save stays intact.

The storage unit tests simulate failed commits, mismatched records, and conflicting writes. They use a test double for IndexedDB. They also run the save worker's code and break it at each step: before it starts, halfway, after the commit, and after another tab erased the bot. They do not measure how much space a browser will allow or how long it will retain a save.

### What happened to an older save

This test used an earlier version of the game, before the one-bot limit.

The previous player and the [offline candidate](results.md#offline-player-speed) resumed copies of the same generation 1 guest save in Chromium. Both completed generations 2 through 5 in the original G3 **First flight** room. All four checkpoint hashes and scores matched.

The candidate added `choices` to comparison frames and `simulatedMs` to new generation summaries. After the test excluded those two fields, the worker replies matched byte for byte.

After **Next level** and one generation on three G4 screens, reloading showed the same bot with six lifetime generations and the completed G3 level in its history. Keep the original file and browser profile. Moving the game can hide local saves. This test covered one offline upgrade in one browser.

[Training guide](README.md) · [First run](first-run.md) · [Explore Pip's brain](network-inspector.md) · [How training runs](architecture.md)
