# Explore Pip's brain

Open the **Brain** page to read the network of your bot's saved champion. You see the real weights from your save, not a drawing of a typical network. The page only reads them. It can't change, export, or upload them. **Start with a blank brain…**, beside the title, [erases the whole bot](bot-memory.md#start-fresh-with-a-blank-brain) once you confirm.

New to neural networks? Select **How Pip learns** beside the title. [That page](how-pip-learns.md) explains the brain step by step, with your own bot as the example.

## Open the network

1. Complete at least one generation. Until then the page reads **No champion saved yet**.
2. Select your bot's name in the header, then **Brain**. On a phone, **Brain** is also under the cave.
3. Check the line under **Neural network**. It gives the bot's name and ID, the generation, and **First of 256 pilots** for a default population.

Training continues while you read. **Back to training** stays at the bottom with the current generation.

The page shows one pilot, the **Saved champion**. The label shortens to **Champion** unless the game has confirmed that this browser holds her save. She had the best training score across her generation's three caves, or won the level's [final exam](evolution.md#the-final-exam). The pilots in **Group** can be different ones.

## Find your way around

| Section | What you can read |
| --- | --- |
| **Map** | The five layers and their strongest links |
| **Matrix** | Every weight in one block |
| **Distributions** | How the values spread, and how many lie outside the starting range |
| **Results** | This champion's test, validation, and training results |
| **Source** | The save, level, rank, course, seed, and mutation strength |
| **Glossary** | The terms used on the page |

On a phone, the section bar is one button, such as **Section: Map**. Select it to open the list.

Select a unit on the map to see its bias and the weights beside it. On a phone, use the arrows above the map to move one layer at a time. With a recording open, two more buttons switch the map between **Inputs** and **Memory**. With a keyboard, use the arrow keys to move, Enter to open a unit, and Escape to go back.

## Choose what to show

| View | What it shows | When it is missing |
| --- | --- | --- |
| **Learned weights** | All 6,688 weights and biases. They stay fixed during every flight. | Never, once a champion is saved |
| **Compare winners** | Each value minus an earlier champion's value | In generation 1 of a bot's first level. No earlier champion exists. |
| **Short-term memory** | The 32 memory values during one recorded flight, with the sensors and the four jets | If this champion has no complete recording, or [the tab has cleared it](#watch-a-recorded-flight) |

Your choice changes the map. **Learned weights** and **Compare winners** also change the squares under **Matrix**.

## Read one weight

1. Select **Learned weights**, then **Matrix** in the section bar.
2. Under **Every weight**, choose a block. For a memory block, also choose **From the encoder** or **From old memory**.
3. Select a square, or move one square at a time with the buttons for the previous and next column or row. With a keyboard, use the arrow keys.
4. Read **Chosen value**, then **Column** and **Row**. Below them are the exact value and its **Index** in the save.
5. Select **Open** with the unit's name to see its largest incoming weights. For the full list, expand **All … incoming weights and the bias**. The number depends on the unit.

**Column** is what the unit reads, and **Row** is the unit. In the encoder block, **Input 5** is the short sensor at 112.5°, to the left of and above Pip. In row **E20**, that square is the weight encoder unit 20 gives to that sensor. Inputs are numbered from 0 to 30. Column **b** holds each unit's bias. The buttons wrap round at each edge.

Until you choose a square, the page shows **Largest weight here**. That reading leaves out the biases.

| Mark | In **Learned weights** | In **Compare winners** |
| --- | --- | --- |
| Solid square or line | Positive | Increase. The current value is higher. |
| Hollow square, tiny dash, or dashed line | Negative | Decrease. The current value is lower. |
| Larger square | Further from zero | A larger difference |

The sign and the size are separate. Weights of −0.50 and +0.50 have squares of the same size. A negative weight reverses the reading it multiplies, so it isn't a fault or a penalty. You don't need colour to tell the signs apart.

## Read a change between champions

1. Select **Compare winners**. Its label names the earlier champion.
2. Under **Matrix**, select a square. **Chosen difference** shows the change.
3. Below it, read **Current**, the earlier champion's value, and **Difference**. The two values are exact. The difference is rounded to seven significant digits.
4. Select **Open** with the unit's name to see its largest changes. Expand **All … incoming weights and the bias** to list every one.

**Difference** is the current value minus the earlier one. Going from −0.50 to −0.20 is an increase of 0.30, although the weight is now weaker. Higher doesn't mean better. A blank space means the two values are the same.

## Check which champion is the reference

The finish count at the top of the page can use a different reference from **Compare winners**. Always read the name beside it.

| What you are reading | New bot's first level | Level started with **Next level** |
| --- | --- | --- |
| **Compare winners** | **This level's first champion** | **Previous level's champion** |
| **test caves finished**, on eight caves | **This level's first champion** | **Previous level's champion** |
| **validation caves finished**, on three caves | **This level's first champion** | **This level's first champion** |

The top of the page shows test caves while this tab holds that comparison. Otherwise it shows validation, if this generation has one. With neither, you see only **Best score in this generation**.

Reloading the page, or starting or resuming a level, clears the test comparison. The count at the top can then change from eight caves to three, and its reference can change too. Neither change means that the champion flies differently.

## Watch a recorded flight

Memory belongs to a flight, so the save leaves it out. Pip starts each flight with all 32 values at zero.

1. Select **Short-term memory**. If you can't, this champion has no recording in this tab.
2. Select **Play the recording**, or move **Time in the flight**.
3. Watch the dots for the sensors, the memory, and the four jets. The jets form a small cross around Pip: **Up**, **Down**, **Left**, and **Right**, each with its power in percent. A jet at rest shows 0%. Lines show each weight multiplied by its memory value.
4. Under **The flight over time**, compare the rows. A brighter sensor row means a longer clear line. Memory values run from −1 to +1. In units **M1** to **M32**, a bar above the line is positive and a bar below it is negative. A taller jet bar means more power, and no bar means that the jet is off.
5. Open **All 31 inputs in this sample** to read each number. **Value** is what the network reads. **Measured** is the same reading in the game. Distances start at Pip's centre. She is 2.5 units wide, so an obstacle 1.25 units away touches her.

The sensors and the power of the jets belong to the moment shown, so the jets match [the puffs in the replay](pip-reactions.md#read-the-four-jets). The memory and Pip's answers come from the decision just before it, up to 1/30 of a second earlier. The flight ends at the last sample, so no decision follows its sensor readings.

### An answer isn't the power of a jet

The network gives one answer from 0 to 1 for each jet. Select a jet in the cross to see both numbers, such as **Answer now** 0.48 with **Jet at 0%** beside it. In French, they are **Réponse actuelle** and **Propulseur à 0 %**.

- **A jet stays off** up to 0.5, then climbs to full power at 1. All four follow this rule. An untrained brain answers near 0.5 for everything. Without the rule, all four jets would push against each other all the time.
- The power builds up and fades smoothly, so it follows a new answer a little later.

At her next decision, Pip reads her own answers again, not the power. They are inputs 26 to 29, **Last answer, up** to **Last answer, right** (**Dernière réponse, haut** to **Dernière réponse, droite**).

The recording leaves out Pip's speed and next marker, and the activity of the encoder, gates, and decoder. The page keeps those blank. Every sample must hold all 22 sensor lines. If any are missing, the page rejects the whole recording and still shows the weights.

The champion you have open keeps her recording while you stay on **Brain**. Each new save replaces the recording the tab holds. If that generation has none, the tab holds none. When you reopen **Brain** or select **View the newer champion**, you get the newest champion, with her recording if there is one.

Reloading the page, starting or resuming a level, or starting over with another bot also clears it. To get a new one, train another generation with group graphics on. With them off, only the level's last generation gets one. **Replay memory** on the **Record** page shows the memory values rounded to two decimals.

## Tell test results from training scores

| Result | Caves | What it tells you |
| --- | --- | --- |
| **Best score in this generation** | Three new caves each generation | How the best pilot in training did. This score chooses the parents. After a final exam, the champion can be another pilot. |
| **Finishes on 8 test caves** | The same eight for both champions, kept out of training | How two champions compare on caves they never trained on |
| **Finishes on 3 validation caves** | Three fresh caves every tenth generation | How this champion, the level's first champion, and the starting population compare |

A higher training score can come from easier caves, so don't use it to compare generations. Compare finishes on the same caves instead. Eight caves are still a small sample, and three are smaller. Neither result affects which pilots become parents.

Select **Results** to see every count the page holds. If it reads **No test flights are held for this champion**, train another generation or [check the bot's record](first-run.md#check-for-improvement-on-fresh-caves).

The weights can't settle the question. A large weight doesn't prove that a reading matters, because its effect also depends on the reading and the other weights. A difference can't tell you which mutations happened or whether Pip flies better.

## When a newer champion arrives

The champion you opened stays on screen while training produces newer ones. Select **View the newer champion** to switch.

| Message | What it means |
| --- | --- |
| **Saved in this browser** | The save on this device holds this champion. |
| **Check this save in the Bot panel** | An earlier save worked, but the latest check failed or the latest generation was missed. [Check the save](bot-memory.md#what-to-do-if-a-save-fails). |
| **Being saved now** | The browser is still writing. |
| **In this tab only, not saved** | A reload would lose this champion. [Check the save](bot-memory.md#what-to-do-if-a-save-fails). |
| **Replaced by a newer champion, still shown here** | A newer champion is ready. It may not be saved yet. |
| **This network can't be shown** | The save is damaged, incompatible, or unreadable. It hasn't been changed. If the note says that the save couldn't be opened, go back to **Training** and [try again](bot-memory.md#what-to-do-if-a-save-fails). |

## Where the numbers come from

The page starts a separate worker with the same Rust engine that trains your bot. The engine checks the save's rules, sizes, and checksum before it reads the first-ranked pilot. If two pilots tie, it keeps the one that comes first in its order.

A new pilot draws each value evenly between −0.35 and +0.35. Later, each value in a mutated copy has a 10% chance of changing. A value outside the starting range must come from a mutation in this pilot or an ancestor. Values inside it may have changed too.

[Pip's neural network](neural-network.md) explains the equations and the order of the weights.

## French labels

| English | French |
| --- | --- |
| **Brain**, **Neural network**, **Saved champion** | **Cerveau**, **Réseau de neurones**, **Champion enregistré** |
| **Section: Map** | **Section : Carte** |
| **Map**, **Matrix**, **Distributions** | **Carte**, **Matrice**, **Répartitions** |
| **Results**, **Source**, **Glossary** | **Résultats**, **Origine**, **Vocabulaire** |
| **Learned weights**, **Compare winners** | **Poids appris**, **Comparer les vainqueurs** |
| **Short-term memory**, **The flight over time** | **Mémoire à court terme**, **Le vol dans le temps** |
| **All 31 inputs in this sample** | **Les 31 entrées de ce relevé** |
| **Up**, **Down**, **Left**, **Right** | **Haut**, **Bas**, **Gauche**, **Droite** |
| **Value**, **Measured** | **Valeur**, **Mesure** |
| **Every weight**, **Bias**, **Index** | **Tous les poids**, **Biais**, **Indice** |
| **Chosen value**, **Chosen difference** | **Valeur choisie**, **Écart choisi** |
| **Largest weight here** | **Plus grand poids ici** |
| **Largest weight difference here** | **Plus grand écart de poids ici** |
| **Column**, **Row** | **Colonne**, **Ligne** |
| **Inputs**, **Memory** | **Entrées**, **Mémoire** |
| **All … incoming weights and the bias** | **Les … poids entrants et le biais** |
| **From the encoder**, **From old memory** | **Depuis l’encodeur**, **Depuis l’ancienne mémoire** |
| **Positive, solid**, **Negative, hollow or a tiny dash** | **Positif, plein**, **Négatif, creux ou petit tiret** |
| **Increase, solid**, **Decrease, hollow or a tiny dash** | **Hausse, plein**, **Baisse, creux ou petit tiret** |
| **Current**, **Difference** | **Actuel**, **Écart** |
| **This champion**, **Starting population** | **Ce champion**, **Population de départ** |
| **This level's first champion** | **Premier champion du niveau** |
| **Previous level's champion** | **Champion du niveau précédent** |
| **View the newer champion** | **Voir le nouveau champion** |
| **Back to training** | **Retour à l’entraînement** |

[Training guide](README.md) · [First run](first-run.md) · [What a bot remembers](bot-memory.md)
