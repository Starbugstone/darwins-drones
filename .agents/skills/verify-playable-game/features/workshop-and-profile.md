# Workshop and profile

In Workshop a new bot can choose a body before training. Pip starts as the default. Miso, Zip and Luma have different thrust, response and impact costs. A trained brain keeps its body across levels. Clothing, colours and the nickname in Profile have no effect on flight.

## Sub-features

- The training preview offers **Choose body** before the first flight and warns that training locks the choice. A trained brain keeps its body.
- `look-edit` edits and applies a look.
- `look-turn` shows the selected bot in 3D. Each bot turns, idles, looks at the cursor and reacts to changes.
- `look-rewards` lists the rewards. A locked one can only be previewed.
- `look-use` puts the look on the bot.
- `account-preview` explains accounts in the guest builds. Only the [separate account build](../../../../frontend/verification/accounts/README.md) offers `Open test accounts` and five private slots.
- `profile-edit` sets a nickname.
- `profile-remember` keeps or forgets the profile in this browser.

## How to get to it (user POV)

- Choose `Garage` or the bot's name in the header, or open `#/workshop`.
- Choose `Profile` in the header, or in `Menu` on a phone, or open `#/profile`.
- Pick a colour or accessory. The bot wears it immediately. `Undo edits` restores the look from when you entered the Garage.
- For guests, `Copy to profile` also saves a profile outfit. Copy a saved outfit with `Put this look on` or `Use workshop look`.
- After a saved generation, follow the link to the future account in `Results`, the `Bot` panel or the dock.

## Driving it with game-verify

Preconditions: the baseline.

- **Choose a body.** The desktop, phone and fallback drives cycle all four bodies after the previous bot is erased. They check the stats, four distinct portraits and that the selector locks once the bot trains. The memory drive trains Zip. For a manual check, stop after a save and reload. All four body choices must stay disabled. Resume and the next level must both fly Zip. Cancel an erase and check that Zip stays locked. Confirm in a disposable guest profile and pick Miso for the new bot. In the account build, another free slot can train Miso while Zip keeps its brain.
- **Edit a look and nickname.** Run `"$G" offline "$RUN" desktop`, `mobile` or `fallback`. Each drive counts 16 paints and eight scarf colours and tries Onyx and Sky on all four bodies. Each applies the look `Nova` and the nickname `Orion` and checks both headings. The English drives use `Lagoon` with `Sky`. The French phone drive uses `Cerise` with `Bulle`.
- **Use the look.** The same drive returns to `Training` and chooses `Use workshop look` in the `Bot` panel. The portrait changes. The bot keeps its name, ID, scores and open recording.
- **Reach every view.** `"$G" offline "$RUN" desktop` and `mobile` press all six views in eight window sizes and check that `Back to training` leaves each button in reach. The desktop drive reads English and the phone drive French. At 320 by 640, all three Workshop drives check that the robot stays visible beside the name as the stage scrolls away. Tap the strip to see the full-size robot again. After a layout change, open the `workshop-*` pictures too.
- **Turn Pip.** No drive drags or flicks her. Open `#/workshop` in a browser with WebGL 2 and check these by hand.
  - Drag across `[data-testid="turntable"]`, flick it, and use the arrow keys, `Home` and `Enter`. The `view-front`, `view-side`, `view-back`, `view-top` and `view-under` buttons follow. On a phone, a vertical swipe still scrolls the page.
  - Choose a hat, a scarf colour, a pin, a body colour and an expression, then `None`, `Undo edits` and save. Repeat changes and listen for different expressions and vocal replies, including each body’s greeting. `[data-testid="workshop-sound"]` is the same switch as `Sound` beside the flight. `[data-testid="workshop-pause"]` stops everything but turning by hand.
  - Turn on `Reduced motion`. Nothing moves by itself, and a change only swaps her face for a moment. Turn on `Use 2D graphics`. The flat portrait replaces the turntable and still answers with sound. Change a colour, mute the Workshop and turn its sound back on. It chirps every time.
- **Open it for the first time.** The desktop and phone drives check that nothing on the way to 3D makes the page wait for the graphics card. No drive looks at the change itself. Open `#/workshop` in a new browser profile. Her flat portrait shows first and fades into the turntable, and nothing else on the page moves. With `Reduced motion` it changes without a fade. Choose a colour before the 3D arrives. The portrait takes it at once, and she arrives wearing it.
- **Leave and return.** The desktop and phone drives go to `Record` and back, and check that no part of her stage is built again. They don't compare her pose. Turn her, go to `Training`, open her cards there and come back a few times. Her last picture stands in until the turntable draws again, so she must appear at once, in the same pose and view, without a flash. Nothing in the game changes her look while the Workshop is closed. `Forget saved profile` keeps it until a reload, and a look saved in another tab isn't taken over. If that ever changes, the flat portrait must stand in instead of the old picture. `never shows her in an old look` in [Workshop.test.ts](../../../../frontend/src/workshop/Workshop.test.ts) covers it. Training's own view must keep its graphics.
- **Preview a reward.** Trying one on needs 3D. The desktop and phone drives only try the scarf on once at 320 by 640, and check that the label keeps to one line above the model. No reward can be earned yet, with or without an account. In the guest builds each card in `[data-testid="rewards"]` has `data-state="locked"` and says `Not available yet`. Choose `[data-testid="try-scarf"]`. Pip wears it under `Preview only` with a curious hum instead of a cheer, and `[data-action="save-look"]` still saves the real look. The account build may show `checking` or `unavailable`. Neither state grants a reward. `input[name="accessory"][value="scarf"]` never appears. An old saved look with the locked scarf keeps its value and shows a starter scarf. All eight starter scarf colours are free on every body.
- **Read about accounts.** Each guest editor drive follows the invitation to `Profile`. There is no form to fill in.
- **Use the look from Workshop.** The desktop and phone drives save a look and check that `[data-testid="wear-look"]` comes on screen below the save, beside the bot's name and `isn’t wearing it yet`. They don't press it. The memory journey presses it, and `[data-testid="hub-look"]` at the top. Try both by hand if you change them. The bot in the header changes, the status says that the bot is wearing the look, and Pip cheers. Edits that aren't saved hide the lower button. The button also works on a guest's free place, before the first bot exists. If that bot's name is empty or invalid, `[data-testid="wear-name"]` and `[data-testid="hub-name"]` replace both buttons and lead to the name. It is missing when the bot's save couldn't be opened.
- **Remember and forget a profile.** No game drive does this. The [offline preview checks](../../../../preview-checks/README.md) cover the same editors on their standalone pages. Try it by hand in the game if you change it.
- **Proof.** Check `finished: true` and the run’s `look`, `bodies`, `workshop` and `invitation` entries in `offline-desktop/journey/report.json`. The drive takes a Workshop picture in each window size and none of Profile, so open that one by hand after a visual change.

## Pictures of the four bots in 3D

A unit test can't tell you whether she looks right. After a change to her shape, paint, poses or stage, take these pictures and open every one. Use a desktop window of 1280 by 800, and phones of 390 by 844 and 320 by 640 with touch and a pixel ratio of 3. Keep the script outside the checkout, and start Chromium as the other drives do.

Start with the same paint and no hat. Compare each silhouette from the front, back and side. The body should be recognisable from its shape alone. Try each starter scarf and pin, and capture Miso listening, Zip racing and Luma turning her wings.

Freeze the page's clock to catch an exact moment. Call `page.clock.install()` before you open the page and `page.clock.pauseAt()` once she is on the turntable, then step with `page.clock.runFor(ms)`. Mute the Workshop first, because her pose waits for the speaker. Replace `Math.random` with a seeded one so that the idles repeat.

| Set | Pictures | Look for |
| --- | --- | --- |
| Looks at rest | Each starter accessory in `Sunrise` from `view-front`, `view-side`, `view-back`, `view-top` and `view-under`. The other 15 colours from the front, back and below. Each expression from the front on both phones | Eyes and mouth read at arm's length. Every accessory and colour can be told apart from behind. Nothing floats, flickers or cuts through her head or ears |
| Rewards on trial | `try-goggles` and `try-laurel` from the front and back. `try-scarf` from all five views, each beside accessory `None` from the same view | The dashed frame and `Preview only` leave her face and the reward in view. Her own red scarf and the locked blue one can't be mistaken for each other |
| Reactions | The ages below, from the front. Repeat accessory at 330 ms and save at 980 ms from the back | Her face matches the sound. Hats land on her head |
| Idles | One picture every 500 ms for two minutes, from the front and again from the back | At least five different idles. From behind she looks over her shoulder far enough to show her face |

Ages are in milliseconds after the click.

| Change | Ages |
| --- | --- |
| Accessory on, or the `Surprise` expression | 120, 330, 950 |
| Accessory `None` | 300, 860 |
| Colour | 240, 590, 940 |
| Another expression, or `Put this look on` | 230, 380, 590 |
| Save | 490, 980 |
| Locked reward on trial | 420 |
| Tap | 90, 160 |
| Wild spin | 420, 1100 |

The first idle starts after about 2.6 seconds. Play the page at normal speed as well, with sound, to judge the voice and to measure frame times. The frozen clock says nothing about either.

## Gotchas

- Only a server grant with the exact reason in [entitlements.ts](../../../../frontend/src/workshop/entitlements.ts) unlocks a reward. No reason is set, so even an old grant for the scarf stays locked. Don't add one before its milestone is agreed. A save, an import or browser storage never unlocks anything. After sign-out the saved look keeps its value and is drawn with a starter.
- While a saved look has an accessory the player can't wear, `Put this look on` leaves the bot's own accessory alone.
- The editors live in `workshop-preview/` and `profile-preview/`. A change there reaches the game, so test both.
- The pages in those folders are previews. A pass there does not show that the game uses the result.
- On the web, `requests` only opens both pages and checks that their fonts and pictures load. The editor pictures are inside the page and its script, so the build stops if one becomes a separate file.
