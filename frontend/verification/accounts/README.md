# Test accounts and the private garage

Preprod serves the account build. Guests can open Profile without contacting the server. **Open test accounts** or an email link requests a session. The [private trial](../../../docs/opening-accounts.md#test-with-one-mailbox) uses one registration mailbox. The normal local web and offline builds still play as guests.

## Run locally

Use Node 24, Docker with Compose and the [shared Wasm build](../../../docs/training/build.md). From the root with the engine built in `frontend/generated`, run

```bash
npm ci --prefix frontend --ignore-scripts
cp -n frontend/.env.example frontend/.env
npm --prefix frontend run build:accounts
npm ci --prefix arcade-tests --ignore-scripts
arcade-tests/node_modules/.bin/playwright install --only-shell chromium
bash frontend/verification/accounts/check.sh
```

The check starts a separate server, MariaDB and a mailbox on this computer, runs Chromium, then removes the containers, database and temporary directory. If port 18763 is busy, set `SERVER_PORT` to an unused port. No email leaves the test mailbox.

To play by hand, use a checkout with no existing local test accounts. Run the first three commands above, then

```bash
bash backend/bin/local up
project="dd-server-$(cd backend && pwd -P | sha256sum | cut -c1-8)"
docker cp frontend/dist-accounts/. "$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=api)":/app/public/
```

Open [Profile on localhost](http://localhost:8787/#/profile?accounts=1) in Chromium. Use an address ending in `@example.test` and the mailbox address printed by the server. With a custom port, use it in the game address too. Run `bash backend/bin/local stop` afterwards. It keeps the local accounts. The [server guide](../../../backend/README.md#run-it) explains how to remove them.

## Public privacy settings

Copy [the example](../../.env.example) to `frontend/.env` and edit the copy. All the named fields appear in the account build. Keep backend settings and passwords out of this file. The file is ignored by Git. Run `npm --prefix frontend run build:accounts` again after changes. The release build runs in a clean checkout. The domain defaults to the current hostname and the minimum age defaults to zero. Missing details appear as bracketed placeholders in both languages. `PRIVACY_MINIMUM_AGE=0` says there is no minimum age. The game asks for no birth date. The [privacy draft](../../../docs/privacy-draft.md) supplies the player text, with the review notes excluded. The site's domain and the hosting company's name and address are separate settings.

## What is saved

Sign-in opens the garage in Profile. **New bot** starts a separate training session. Pick its body before training. The first complete generation fills a slot. That bot keeps the same body and brain, including on another device. To train a different body, use **New bot** in a free slot. To reuse an occupied slot, choose **Delete bot…** and confirm the loss of that bot, its brain and history.

To open another existing bot, finish or stop training, wait for **Saved in garage**, then choose **Train** in Profile. Use **Bot** to rename a bot or resume a level. The Workshop's draft stays on this device. The look worn by a private bot travels with its save. A guest bot never moves into the garage.

The account build keeps the latest complete generation in the open tab, uploads the first one, then syncs at five-minute intervals during training and when training pauses or stops. Until the server confirms the save, closing the tab can lose recent progress. A failed transfer preserves the last complete server copy. Retry from **Bot**. A conflicting device cannot silently overwrite it. **Refresh** in Profile reads the current garage. Discarding an unsaved change requires confirmation.

Each slot holds one current save. The 100 MB allowance covers all five slots together. The [API](../../../backend/README.md#private-profiles-and-training-saves) checks the revision, length and SHA-256 digest. The game checks the bytes again, then asks Wasm to read the champion before opening a slot. The export has one `archiveBase64` per bot. Decode it as bytes. The UTF-8 JSON up to the first newline holds `version: 1` and `meta` with the bot ID, name, look, plan, seed, counters and current level history. Everything after that newline is the original PIPS checkpoint, including the full population and any copy of the first brain. A live replay and the GRU's temporary memory during one flight are not part of that checkpoint.
