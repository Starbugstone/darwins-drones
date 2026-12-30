# Train your first bot

Train Nova for ten generations in **Open chamber**. You choose the cave and the rewards. The pilots steer. Compare the first and latest champions on unfamiliar caves.

## Open the local game

Open `frontend/dist-offline/index.html` from your [offline build](build.md). In the [package used for the film and timings](results.md#offline-player-speed), open `Darwins-Drones-Training.html`. Look for **Training**, **Workshop**, and **Profile** in the header.

The film and timings cover PR #22. The [playback changes in PR #23](architecture.md#how-to-hold-a-frame) let you keep the last group frame on screen and preserve a paused view when motion settings change.

If **Replay** shows **Scripted replay · Mock data**, you're in the separate `presentation-preview` gallery. Open the game file to train.

Choose **EN** for English or **FR** for [French controls](#french-controls). Open **Display settings** for **Larger text** or **Reduced motion**.

The game saves your language and display choices in this browser without an account. Automatic changes to graphics and motion leave your saved choices intact. If storage is unavailable, your changes still work in this tab.

You can clear **Reduced motion** even when your device requests it. The game turns it back on at the next request or if you reload while the system setting is on.

## Start in Open chamber

**First flight** has full-height gates for warm-up. In **Open chamber**, pilots must adjust to each gate's height.

1. Open **Training**. If **Bot memory** shows a saved bot, choose **+ New bot**. Enter `Nova` in **Bot name**. Check that **Lifetime generations** reads 0.
2. In **Training plan**, find **Training course**. Choose **Open chamber**, marked **Start here**. Leave the length at two screens.
3. Choose **Balanced** under **Reward preset**. Select **Default · 256 × 10** for a [training budget](levels.md#set-the-training-budget) of 256 pilots per generation and ten generations.
4. In **Group**, set **Visible pilots** to 12. Choose **Eco** under **Training pace** to give yourself time to pause.
5. Select **Start training**. At the end of generation 1, look for **Recorded flight · Gen 1** and **12 fresh**. The recording shows 12 pilots on the first of three training caves.
6. If you see **Includes this bot’s first-ever pilot**, set **Visible pilots** to 1 to watch that pilot alone. If **Reduced motion** paused the recording, select **Play flight**. **Show latest group** skips to the newest recording.
7. If the run has ended, skip to [Run details](#check-training-speed). Otherwise, select **Pause training**. Look for **Training paused** beside Nova's name. **Pause playback** stops only the replay.
8. Set **Visible pilots** to 0. When you see **Group graphics off**, select **Resume** to continue the paused run. All 256 pilots still train. The next comparison may wait until the run ends.

You can show 0 to 256 pilots without changing the training budget. A larger [group](architecture.md#why-the-visible-count-can-change-during-training) may take another generation to appear. With 12 recorded and displayed from generation 2 onward, expect **1 unchanged**, **10 mutated**, and **1 fresh**.

## Check training speed

1. At **Training complete**, check **Pilots evaluated / s** and **Generations / min**. **Active time** includes time in a background tab and excludes pauses.
2. Open **Run details**. Expect 2,560 under **Pilots evaluated** and 10 under **Completed generations**. After recovery, the counters cover only new work.
3. Check **Game seconds / s** for training flight time in completed generations divided by active time. This excludes tests, validation, and replays.
4. Leave **Run details** open. **Playback frames / s (est.)** estimates browser updates during playback. **Inactive or waiting** appears during pauses and until the game measures half a second of playback.

## Compare the test flights

1. Under **Generation 1 training**, open **Fresh start · 0 prior generations**. All 256 pilots started with random weights. **Finishes / attempts** counts 768 attempts across three shared caves, even with group graphics off.
2. Choose **Compare flights**. Under **Same unseen cave**, find **First champion · Gen 1** and **Latest champion · Gen 10**. The first champion scored highest among all 256 starting pilots. It can differ from the first pilot in **Group**.
3. Set **Playback speed** to **0.5×**. If playback is paused, select **Play flight**. If it has ended, select **Replay flight**. Check the frame rate during playback.
4. With **Trails** on, follow the dashed line for the first champion and the solid line for the latest. The cave scrolls one section per screen. If the champions drift apart, select the map button, **Full course**, to see both in a fixed view.
5. Select **Follow** for a close view of the latest champion. The inset shows both positions. **Screen 2/2** locates the latest champion on the second screen, even if it missed the checkpoint.
6. Turn on **Sensors** to see the latest champion's rays. Both pilots now appear at their recorded positions without smoothing. Move the **Playback position** slider to pause. Use the left and right arrow keys to step by 0.1 seconds.
7. Open **Replay memory**. Check each champion's timestamp, **Left** and **Right** commands, and **HP**. Each row shows the last recorded frame at or before the slider time. A pilot that stops early keeps its final readings.
8. Under **Checkpoints passed**, look for **0 / 1** or **1 / 1**. Nova's centre must cross both lit bands from left to right, checkpoint 01 first. A dash under **Finish time** means the pilot did not finish.

If playback stutters, open **Display settings** and tick **Use 2D graphics**. The replay keeps the same pair. Look for **2D graphics active.**

When the game switches to 2D automatically, the box stays clear and the status reads **WebGL unavailable. Using 2D graphics.** To retry WebGL, tick the box and then clear it. Look for **WebGL 2 active.**

## Check for improvement on fresh caves

1. Under **Training scores**, open **Results by generation**. Compare **Best** and **Median** in generations 1 and 10. **Score breakdown** shows the latest champion's rewards and penalties across three training caves.
2. In **Champion comparison**, compare **First** and **Latest** on the same eight test caves. These exclude the replay cave. **Mean progress** and **Mean HP left** include failures. Read **Finish rate** alongside **Median finish time**, which counts only finishes.
3. Under **Latest validation · Generation 10**, compare **Mean progress** on three fresh caves. **Starting population** covers 768 attempts. **First champion · Gen 1** and **Champion · Gen 10** each cover three.

Tests and validation do not affect pilot selection. If neither champion finishes, compare **Mean progress**. [Results can vary between runs](results.md).

## Try a negative reward multiplier

After training ends, change [how the game scores flight time](evolution.md#what-a-reward-preset-changes) for Nova's next level.

1. Open **Tune rewards**. Find **Elapsed time**. With **Balanced**, the value is `1` and the label reads **Penalty**.
2. Replace `1` with `-0.5` or `-0,5`. If your keypad lacks a minus key, enter `0.5` and tap **±**. Press Enter or leave the field. English displays `-0.5` and French displays `-0,5`.
3. Look for **Reward** and the warning that pilots may learn to wait. Each second of average flight time now earns 0.25 points.
4. Use the up and down arrow keys to adjust the value in tenths between `-3` and `3`. Return to `-0.5` for the next level or choose **Restore preset · Balanced** to reset all multipliers.

You can start training with a reward warning. For example, opposite signs for **New best progress** and **First pass of each checkpoint** trigger a warning even with **Finish** set to `0`.

An invalid value such as `-0.55` blocks a new run. Select **Fix reward values before starting** to focus the first invalid field. Correct each entry until **Check values** disappears.

## Continue with Nova

1. In **Bot memory**, check Nova's ID and look for 10 under **Lifetime generations**. Wait for **Saved here**. If saving fails, keep the tab open. Choose **Retry save** if available or [check the save status](bot-memory.md#when-a-save-becomes-recoverable).
2. Open **Workshop**. Choose **Beret** under **Accessory**. If you changed the look, select **Apply look** or **Save look**, whichever appears.
3. Return to **Training**. Select **Use workshop look**. Look for **Workshop look applied**. Nova keeps the same name and ID.
4. Keep **Open chamber** selected. Nova has [unlocked up to four screens](levels.md#choose-the-length). Select **Add screen** (+) once to try three screens with two checkpoints.
5. In **Group**, set **Visible pilots** to 1. To train without group graphics, choose **Maximum** under **Training pace**. This sets the count to 0.
6. Read the notice beside **Next level**. The first successful save replaces Nova's previous population. History keeps results only. For a [stopped level](bot-memory.md#how-to-return-to-a-level), **Resume this level** in **Bot memory** continues the saved plan instead.
7. Select **Next level**. Check for 10 under **Generations inherited**. With one visible pilot, **1 unchanged** and **First pilot inherited from the previous level** identify Nova's saved winner. With graphics off, open **Continued from this bot’s trained population** after generation 1.
8. In **Score breakdown**, check **Flight time**. Expect a positive contribution if you kept `-0.5` and a penalty if you restored **Balanced**.

## Compare while training continues

1. Select **Compare** as soon as it becomes available. If training has ended, choose **Compare flights**. The **Previous champion** and a champion from this level share the longer replay cave.
2. Check **Replay memory** and **Champion comparison** as training scores and validation update. Both follow the pair you opened, even during playback. The pair stays selected until you load a newer replay or return to **Group**.
3. If a newer pair arrives, **Recorded champion** identifies the pilot still on screen. Select **Load latest replay · Gen** with the newer number. The slider returns to zero. If you paused playback, it stays paused.
4. Check **Checkpoints passed**. On this three-screen course, **2 / 2** means the pilot passed both checkpoints in order. It can still miss the finish.

If training advances without a new replay, look for **Last recorded champion**. With group graphics off, the next pair may arrive only when the level ends.

## French controls

Use these labels when you select **FR**.

| English | French |
| --- | --- |
| **Display settings**, **Larger text**, **Reduced motion** | **Affichage**, **Agrandir le texte**, **Réduire les animations** |
| **Use 2D graphics**, **2D graphics active.** | **Utiliser le rendu 2D**, **Rendu 2D actif.** |
| **WebGL 2 active.** | **WebGL 2 actif.** |
| **WebGL unavailable. Using 2D graphics.** | **WebGL indisponible. Rendu 2D actif.** |
| **Training**, **Bot memory**, **Bot name** | **Entraînement**, **Mémoire du bot**, **Nom du bot** |
| **+ New bot**, **Lifetime generations** | **+ Nouveau bot**, **Générations au total** |
| **Training plan**, **Training course** | **Plan d’entraînement**, **Parcours d’entraînement** |
| **Open chamber**, **Start here**, **Default** | **Salle ouverte**, **Débuter ici**, **Par défaut** |
| **First flight**, **Reward preset**, **Balanced** | **Premier vol**, **Profil de récompenses**, **Équilibre** |
| **Visible pilots**, **Training pace**, **Eco** | **Pilotes visibles**, **Rythme d’entraînement**, **Éco** |
| **1 unchanged**, **10 mutated**, **1 fresh** | **1 inchangé**, **10 mutés**, **1 nouveau** |
| **Start training**, **Pause training**, **Resume** | **Démarrer**, **Pause**, **Reprendre** |
| **Stop**, **Training stopped** | **Arrêter**, **Entraînement arrêté** |
| **Saved here**, **Resume this level** | **Enregistré ici**, **Reprendre ce niveau** |
| **Retry save**, **Retry loading bots** | **Réessayer la sauvegarde**, **Recharger la liste des bots** |
| **Save · gen**, **Screen 1/2** | **Sauvegarde · gén.**, **Écran 1/2** |
| **Run details**, **Game seconds / s** | **Détails de l’essai**, **Secondes de jeu / s** |
| **Playback frames / s (est.)** | **Images / s en lecture (est.)** |
| **Generation 1 training**, **Finishes / attempts** | **Entraînement de la génération 1**, **Arrivées / essais** |
| **Fresh start · 0 prior generations** | **Premier niveau · 0 génération héritée** |
| **Includes this bot’s first-ever pilot** | **Inclut le tout premier pilote de ce bot** |
| **First pilot inherited from the previous level** | **Premier pilote hérité du niveau précédent** |
| **Continued from this bot’s trained population** | **Population héritée du niveau précédent** |
| **Compare flights**, **Champion comparison** | **Comparer les vols**, **Comparatif des champions** |
| **Group**, **Compare**, **Recorded champion** | **Groupe**, **Comparer**, **Champion enregistré** |
| **Previous champion**, **Last recorded champion** | **Champion précédent**, **Dernier vol enregistré** |
| **Load latest replay · Gen** | **Charger la dernière rediffusion · Gén.** |
| **Checkpoints passed**, **Finish time** | **Points de contrôle franchis**, **Temps final** |
| **Playback speed**, **Playback position** | **Vitesse de lecture**, **Position de lecture** |
| **Play flight**, **Pause playback**, **Replay flight** | **Lire le vol**, **Suspendre la lecture**, **Revoir le vol** |
| **Show latest group** | **Voir le dernier groupe** |
| **Full course**, **Follow**, **Sensors** | **Parcours complet**, **Suivre**, **Capteurs** |
| **Replay memory**, **Score breakdown** | **Mémoire en rediffusion**, **Détail du score** |
| **Tune rewards**, **Elapsed time**, **Flight time** | **Régler les récompenses**, **Temps écoulé**, **Durée du vol** |
| **New best progress**, **First pass of each checkpoint**, **Finish** | **Record de progression**, **Premier passage à chaque point de contrôle**, **Arrivée** |
| **Change sign for Elapsed time** | **Changer le signe de Temps écoulé** |
| **Penalty**, **Reward**, **Check values** | **Malus**, **Bonus**, **Valeurs à vérifier** |
| **Fix reward values before starting** | **Corriger les récompenses avant de démarrer** |
| **Restore preset · Balanced** | **Rétablir le profil · Équilibre** |
| **Latest validation**, **Starting population** | **Dernière validation**, **Population de départ** |
| **Workshop**, **Beret**, **Apply look**, **Save look** | **Atelier**, **Béret**, **Appliquer**, **Enregistrer** |
| **Use workshop look** | **Utiliser le style de l’atelier** |
| **Add screen**, **Next level** | **Ajouter un écran**, **Niveau suivant** |
