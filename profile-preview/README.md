# Guest profile preview

Double-click [index.html](index.html) with the adjacent `arcade/` assets in place. The page uses classic scripts, local fonts and artwork. The settings bar changes language, type size and motion for this page only.

A guest can use an optional nickname and see their character’s name and current look. The character starts as Pip. Changing the character’s name in the look editor leaves the guest nickname alone.

**Save profile** keeps edits in memory unless the guest checks **Remember me in this browser**. Once enabled, saving a nickname or look updates the same copy. **Forget saved profile** asks for confirmation in the page’s language, removes only that copy and keeps the current tab usable until reload. Anyone sharing the same browser profile can see the saved data. Browser support for storage on `file:` URLs varies.

This preview has no account, network service, history or garage. It never uses the arcade demos, their storage or past results. The standalone page shows Pip’s standard portrait. A shared look editor can supply the actual illustration when embedded.

## Integration

Load [profile.css](profile.css), then the [shared colour catalogue](../workshop-preview/colours.js) before [profile.js](profile.js). Mount in a dedicated empty container on a page where `../arcade/art/` resolves. The shell owns settings and shares a single store across views.

```js
const ctx = { lang: "en", large: false, reduced: false, store: DDProfile.openStore() };
const profile = DDProfile.mount(root, ctx);
ctx.lang = "fr";
profile.refresh();
```

Call `refresh()` after changing settings, on re-entry and on the window’s `storage` event. Keep the mounted container to preserve the nickname draft and checkbox. Call `destroy()` to remove the view. The heading displays the full character name via `textContent`. If available, trusted `globalThis.DDLook.render(look)` supplies decorative HTML inside a square. The renderer gets the selected cosmetics with the neutral name Pip to keep user text out of HTML.

The synchronous store uses only `localStorage["darwins-drones.profile.v1"]` with exactly `{ version: 1, alias, look }`. A valid copy records prior consent.

- `read()` returns a snapshot `{ alias, look, persistent }`. A fresh guest has `""`, `null` and `false`. On refresh, Profile uses `read({ checkStorage: true })` to detect another tab’s changes even while editing in memory.
- `saveAlias(value, remember)` trims and normalizes to NFC. Use an empty string for anonymous or 1–24 Unicode code points without controls, bidi marks or line separators. Only explicit `true` enables persistence. To revoke consent use `forget()`.
- `saveLook(look)` copies the fields in `{ name: "Pip", palette: "sunrise", accessory: "none", expression: "smile" }` (the defaults) and the optional `scarf` and `badge`. An omitted scarf or pin displays as `raspberry` or `star`. The shared catalogue lists starter paint and scarf IDs in `DDColours.palette` and `DDColours.scarf`. The character name is required and follows the nickname rules for trimming, NFC and length. Workshop and Profile also reject all Unicode format characters in character names, even at the edges before trimming. Reload accepts only names already in that form.
- `forget()` must follow user confirmation. `status()` returns `{ warning, canForget }` for the UI.

Mutations return `{ ok, persistent }`. An ordinary in-memory save succeeds. Invalid input fails without changing state. A failed browser write flags a warning and stops automatic writes in the current tab. To retry, tick **Remember me in this browser** again and select **Save profile**. Automatic writes resume after a successful retry.

Profile keeps a valid nickname edit in memory. For a failed look save, Profile keeps the last accepted look and Workshop retains the draft. **Undo** restores the accepted look in Workshop. A subsequent explicit **Apply** updates the look in this tab only.

The question is a native modal dialog. The browser keeps the focus inside, closes it on Escape and returns the focus to the button. `refresh()` closes it when another tab changed the profile or the view left the document while it was open. Nothing is removed then.

Confirming **Forget saved profile** immediately stops automatic writes in this tab. If removal fails, later edits stay in memory until you explicitly opt in again. Retry **Forget saved profile** before reloading, since reopening a surviving copy restores its prior save preference. Unreadable records require explicit removal before replacement.

Before a write or removal, the store compares the exact bytes seen earlier and checks the result afterward. A detected conflict hides the opt-in and removal controls and blocks replacement until reload. Reloading after a conflict or storage denial discards unsaved edits in this tab and tries to open the latest saved copy. Web Storage has no atomic compare-and-swap, so truly simultaneous updates can still race.

## Checks

From the repository root, run `node --test profile-preview/*.test.cjs`. The tests use fake storage and Node built-ins. They cover independent names (guest Zoé and character Étoile), full-length summary text, consent, reloads, validation, denied access, failed writes and removals, isolation and stale tabs.

For a separate visual check, try French, enlarged text at 320px, reduced motion and forced colors. In the integrated editor, save a name of 24 consecutive W characters and check that the full heading wraps within the card. Tab to **Remember me in this browser**, press Space and then Enter. After a successful save, focus should move to **Save profile** as the checkbox disappears. Cancel a removal with Escape and check that the focus returns to **Forget saved profile**, then confirm it. Change settings with a draft open and check that the draft survives while the look summary refreshes.
