# Pip’s workshop

Open [index.html](index.html) directly after the companion portrait script is in this directory. The page uses classic scripts, the arcade fonts, the brand mark and the original grotto backdrop. It needs no server, build or downloads. The standalone **Apply look** action keeps the look in memory until the page closes or reloads. **Undo edits** restores the last applied look.

## Embed the editor

Load `workshop.css`, then [colours.js](colours.js), `portrait.js` and `workshop.js` in that order. The shared catalogue supplies the 16 starter paints and eight scarf colours for every body. The host supplies the header, navigation and settings. Give the editor an empty element of its own.

```js
const ctx = { lang: 'en', reduced: false, large: false, store };
const workshop = globalThis.DDWorkshop.mount(root, ctx);
ctx.lang = 'fr';
workshop.refresh();
```

Keep the root mounted and toggle its `hidden` property when navigating. After changing language, text size, motion or profile storage preferences, call `refresh()`. It updates the existing controls and preserves the draft. Call `destroy()` when permanently removing the editor. A host with a sticky header can set `--dd-workshop-top` to the header height.

The optional store exposes synchronous `read() → { alias, look, persistent }` and `saveLook(look) → { ok, persistent }`. An empty profile has `look: null`. The default look is `{ name: 'Pip', palette: 'sunrise', accessory: 'none', expression: 'smile' }`. An omitted `scarf` or `badge` shows the Berry scarf or star pin. Only a successful explicit save changes the undo point. The editor never writes storage directly.

If saving fails, the preview stays intact. Profile shows the on-device save options. If the store falls back to session mode, the player must choose **Apply look** to use the preview in that session. With a store, the status then says **Look kept in your profile**. Only the standalone page, which has no bot, says **Look applied**.

### Rewards and the turntable

Starter looks need no host support. The game adds the rest through optional context fields, which the editor reads on every `refresh()` and edit.

| Field | Use |
| --- | --- |
| `earned` | Accessories the server granted to this player. Only these join the six starter choices. The game's list is empty until a reward can be earned. |
| `shownLook(look)` | Returns the look to draw. Without it, a rewarded or unknown value is drawn as the starter for its slot. The saved value stays as it is. |
| `onLook(look, change)` | Called with the drawn look. `change` is `open`, `edit`, `undo` or `save`. Typing a name doesn't call it. |

When `earned` loses an item, an unsaved pick of it returns to the last saved accessory.

`mount()` also returns `places`, the elements where a host can add its own view. `controls` and `rewards` take up no room while they're empty. The game puts its [turntable](../frontend/src/workshop/Turntable.vue) in `scene`, `portrait` and `controls`, and its [reward shelf](../frontend/src/workshop/RewardShelf.vue) in `rewards`. `nameNote` sits under the name field and joins its description. The game uses it to say that the name doesn’t rename the bot. `save` is the button that saves the look. `wearing` ends the status line and `wear` follows it. The game says there whether the bot wears the saved look, and offers the button that dresses it. The editor hides both until a look is saved, and again while edits wait or a save has failed. `DDWorkshop.artwork(group, value)` and `DDWorkshop.label(lang, value)` give the picture and name of each choice.

The companion `globalThis.DDLook.render(look)` supplies decorative markup inside a square. The workshop moves the same portrait to the nameplate when the large display scrolls above the viewport. The accessible caption includes the current name. Only the appearance details are live so typing keeps the caption current without repeating every selection.

Names use 1–24 Unicode code points after trimming and NFC normalization. The editor rejects control and format characters, isolated surrogates, and line and paragraph separators. This excludes invisible joiners in some combined emoji, while individual emoji such as 🌟 are fine.

## Checks

From the repository root with Node 24, run

```sh
node --check workshop-preview/workshop.js
node --check workshop-preview/workshop.test.cjs
node --test workshop-preview/*.test.cjs
```

The wildcard runs both the workshop and portrait tests in the assembled checkout. Check the assembled UI separately when browser verification is available.

- Open the file offline. Check the portrait, nameplate and all choices in English and French. Verify the swatches match the finished artwork.
- Use Tab, arrow keys and Enter. Check the selected ticks, focus rings and error messages with forced colours and reduced motion. With a screen reader, type a name and confirm only appearance choices trigger the live preview.
- Try a 24-character name, a decomposed accent, markup as text, an empty name and an overlong name. Check undo before and after applying a look.
- At 320 CSS pixels and 200% zoom, try enlarged French text, a long name and the compact preview. Check that **Annuler les modifications** fits and the nameplate leaves focused fields visible.
- In the host, hide and show the root with a pending edit. Confirm the full-size portrait appears on return at the top. Change the locale while the name field has a selection. Confirm focus, selection and edits survive. Exercise session storage, persistent storage, a failed save of the default look and retry.

Useful selectors include `[name="name"]`, radio groups named `palette`, `accessory`, `scarf`, `badge` and `expression`, `[data-action="save-look"]`, `[data-action="undo-look"]`, and `data-testid` values `portrait`, `preview-name`, `description`, `count`, `status` and `scope`.
