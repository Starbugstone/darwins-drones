# See how Pip learns

**How Pip learns** (**Comment Pip apprend**) is a page in the game. It explains how a small neural network flies Pip and how evolution trains it. Players don't need to know anything about AI to read it. The [Brain page](network-inspector.md) has the full details.

## Open the page

1. Select your bot's name at the top, then **Brain**.
2. Select **How Pip learns** beside the title.

**How pilots learn**, under the training screen, also links to it. The page works before you train a bot, and it works offline.

## What each chapter shows

| Chapter | What you can do there |
| --- | --- |
| **Is it a real brain?** | Compare Pip's 6,688 numbers with a large language AI. |
| **One thought, step by step** | Play a test flight and follow each decision from the sensors to the jets. |
| **Be a neuron** | Set two weights by hand until a practice neuron gives three right answers. |
| **What she keeps and what she forgets** | Wipe her memory in the middle of a flight and see what she would do. |
| **How she gets better** | Go through a generation in five steps, for each generation of the level. See how [training memories](first-run.md#keep-practising-an-earlier-level) change the third flight and how her champion did in the final exam. |
| **Her first brain and today's** | Fly two champions in the same cave and compare all their numbers. |
| **Two ways an AI can learn** | Compare evolution with backpropagation. |
| **True or false?** | Answer six questions. |

**Show me the numbers** opens the exact values behind a chapter.

## Where the examples come from

After one complete generation, the examples come from your bot's save. The game flies the saved champion again in her own test caves. The save holds everything that this needs, so the page still works after a reload. It never changes the bot, its training or its save.

| Your bot | The earlier brain in chapter 6 | The first pilots in chapter 5 |
| --- | --- | --- |
| No complete generation yet | None. **Sample Pip** gives the other examples. | Sample Pip's |
| First level, generation 1 | None. The page asks for one more generation. | Your bot's |
| First level, generation 2 or later | Your bot's first champion | Your bot's |
| A later level | Your bot's very first champion | Sample Pip's |

Every save keeps [a copy of the bot's first brain](bot-memory.md#her-first-brain). If the browser had no room for the copy, a later level uses the champion of the last level instead. The page then names that champion and doesn't call it her first brain. In a later level, the first brain flies the caves of today's level, which can be harder than her own. The save can't rebuild the other pilots of an earlier level.

At the end of a level, the 16 best pilots take a final exam in 16 new caves, and the winner becomes the champion. Every chapter then shows this winner. Chapter 5 says how many exam caves she finished. A level that isn't complete, that stopped before the end of its exam, or that comes from an older game has no result, and the page says so.

If you train while the page is open, the examples stay the same. This also holds for a new player who starts with Sample Pip. Leave the page and come back to see the newest champion.

If the game can't read the save, the page says so and uses Sample Pip.

## What the comparison can tell you

The page counts the numbers that are exactly the same in both champions. Unrelated brains share none of them, or one by chance, so even a small share shows that both belong to one family. Each changed copy lowers the share, which can fall under 1% in a long level. A share of 0% means that another family has probably taken over.

The best pilots stay unchanged, so the same brain can win again. The page then says so instead of looking for a change. The comparison never shows which changes made a pilot better.

A later champion can reach the finish in fewer test caves. The page says so when that happens.

## Update Sample Pip

Sample Pip is a bot that the project trained on practice seeds. Train her again if a change to the engine changes how pilots fly or learn. [Build the Wasm module](../../engine/web/README.md) first. Then run this command from the repository root with Node 24:

```sh
node frontend/verification/learn/sample.mjs 21 --write
```

The script trains her to the end of her final exam. The command writes `frontend/src/learn/sample.json`. Leave out `--write` to see the results without changing the file. Never use a seed of the monthly challenge.

The text is in `frontend/src/learn/copy.ts`, in English and French. Keep one idea in each sentence and one name for each thing. The tests check that both languages have the same entries and that no sentence is too long.
