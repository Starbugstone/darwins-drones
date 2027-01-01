# Local presentation gallery

After separate review, assemble the cosmetic Workshop, local guest Profile and scripted mock Checkpoint Replay in one checkout alongside this directory. Use Node.js 24. No package install, web server or network connection is needed.

| Directory | Required files |
| --- | --- |
| `workshop-preview/` | `colours.js`, `portrait.js`, `workshop.js`, `workshop.css` |
| `profile-preview/` | `profile.js`, `profile.css` |
| `replay-preview/` | `replay.js`, `replay.css` |
| `arcade/art/` | `mark.svg`, `pip.webp`, `grotto.svg` |
| `arcade/fonts/` | Exo 2 italic 900 and Manrope variable Latin WOFF2 files and both license texts |

From the repository root, choose a **new absolute HTML path outside the checkout** in an existing folder. For example, on Linux or macOS with the repository below your home directory, run

```sh
node presentation-preview/compose.mjs "$HOME/Darwins-Drones.html"
```

Double-click the resulting file to start in Workshop. Follow the header links or use Back and Forward to revisit panels. The language, text size and motion choices last for the open page. Device motion reduction always takes precedence. Guest storage belongs to Profile and may be limited by browser settings for local files.

Composition is opt-in and local only. Keep the output outside Git and deployment. The composer inlines trusted classic scripts, styles and the five specified `../arcade/` asset references. Both font licenses are in the document’s `font-licenses` template. The security policy permits only the bundled script hashes, inline styling and embedded images and fonts. Review all source panels before composing.

## Verification

Run the lightweight Node fixtures even when the three panel directories are absent.

```sh
node --test presentation-preview/*.test.cjs
```

The tests use temporary files and a small DOM stand-in. For integration review, open the real assembled file offline and check English and French separately. Verify keyboard and skip-link focus, navigation history, an unsaved edit across settings changes, a saved look on return to Profile, and a paused Replay after leaving. Repeat at 320 CSS pixels with enlarged text, device motion reduction and forced colors. Check for blocked resources or script errors.
