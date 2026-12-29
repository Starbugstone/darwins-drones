# Offline preview acceptance · Recette hors ligne

Check each standalone file, then the single composed HTML. Use Node 24, existing Playwright 1.61.1 and installed Chromium. Run from the checkout containing these checks. All paths must be absolute. Keep the standalone pages beside their scripts, styles and local artwork.

Tester chaque page séparément, puis le fichier HTML assemblé. Utiliser des chemins absolus et un nouveau dossier de preuves par fichier. Conserver les ressources locales des pages sources.

Run `node preview-checks/smoke.mjs --check-replay` without Chromium to test the bilingual table checks. Only the finish has recorded HP. Require exactly `—` (U+2014) at splits 1–3 and `90` at the finish. Reject invented HP, blank cells and substitute dashes.

La commande `--check-replay` vérifie les deux langues sans navigateur. Seuls les PV à l’arrivée sont connus. Exiger le tiret cadratin `—` (U+2014) aux trois premiers passages et `90` à l’arrivée. Refuser les valeurs inventées, les cellules vides et les autres tirets.

```sh
export PLAYWRIGHT_ROOT=/absolute/path/to/arcade-tests
export CHROME_BIN=/absolute/path/to/chromium
SOURCE=/absolute/path/to/assembled-checkout
COMPOSED=/absolute/path/to/gallery.html
RUN=$(mktemp -d /tmp/dd-preview.XXXXXXXX) || exit 1
STATUS=0
for MODE in workshop profile replay composed
do
  FILE="$SOURCE/$MODE-preview/index.html"
  if [ "$MODE" = composed ]; then FILE="$COMPOSED"; fi
  node preview-checks/smoke.mjs "$MODE" "$FILE" "$RUN/$MODE" || STATUS=1
done
test "$STATUS" -eq 0
```

For one mode, use the same Node command with its own new output path. Omit `CHROME_BIN` to use an already installed Playwright Chromium. Each case opens a fresh offline context, blocks network requests and WebSockets and reports errors. The script starts no server and never deletes evidence.

Review the overlapping `-forced.png`, `-forced-1.png` and subsequent viewport captures in order. Chromium can lose forced colours during full-page capture. Les captures en couleurs forcées se lisent de haut en bas, dans l’ordre des numéros.

| Case | Expected behaviour | Critères en français |
| --- | --- | --- |
| 1280 × 800 EN | Use Tab, Enter, Space, Home and arrows. Check skip link, focus order, outlines and focus after navigation. | Vérifier le lien d’évitement, l’ordre de tabulation, les contours et le focus après navigation. |
| 320 × 640 and 360 × 800 FR | Before any input, check that `fr-FR` opens in French and motion starts reduced only at 320. At 360 reduce motion from the page. Test touch, enlarged text and forced colours. | Dès l’ouverture avec `fr-FR`, vérifier le français et la réduction des animations à 320 uniquement. À 360, réduire les animations dans la page. Tester le tactile, le texte agrandi et les couleurs forcées. |
| Workshop · Atelier | Type Étoile without a full announcement per letter. Choose Lagoon, Wink and Beret and verify the live description. Switch languages, apply, edit and undo. Reload clears the guest look. | Saisir Étoile sans annonce complète à chaque lettre. Choisir Lagon, Clin d’œil et Béret et vérifier la description. Changer de langue, appliquer, saisir Brouillon puis choisir **Annuler les modifications**. Recharger pour retrouver Pip. |
| Profile · Profil | Zoé disappears after a guest reload and persists after explicit opt-in. Failed writes leave the edit visible with storage unconfirmed. Cancel then confirm Forget. Only the saved profile is removed. | Zoé disparaît au rechargement sans consentement. Après mémorisation, le pseudo reste. En cas d’échec, vérifier « Stockage non confirmé ». Annuler puis confirmer l’oubli. Seule la copie enregistrée disparaît. |
| Keyboard opt-in · Mémorisation au clavier | Test Save profile, then repeat as a fresh guest. Press Space then Enter on Remember without moving focus. The checkbox disappears and focus stays visible on Nickname or Save profile. | Tester **Enregistrer le profil**, puis recommencer en invité. Sur la case **Mémoriser**, appuyer sur Espace puis Entrée sans changer de cible. La case disparaît et le focus reste visible sur le pseudo ou le bouton d’enregistrement. |
| Replay · Rediffusion | Play, pause, resume, skip, replay. Test manual stills. Keep the scripted mock notice, four signed comparisons and eight fixed standings rows visible. | Lire, mettre en pause, reprendre, passer au résultat et revoir. Tester les images fixes. Vérifier la mention « Données fictives », quatre passages, les virgules décimales, le retard puis les trois avances et les huit places. |
| Composed · Ensemble | After Remember, re-enter Workshop and check **Save look** before changing settings. Reload and verify Zoé, Étoile and matching portraits in both editors. Forget keeps the tab usable until reload. Replay always shows Pip. | Après mémorisation, vérifier **Enregistrer** dans l’atelier avant tout réglage. Recharger puis comparer Zoé, Étoile et les portraits des deux vues. Après oubli, le profil reste dans l’onglet jusqu’au rechargement. La rediffusion reste celle de Pip. |
| Composed · `workshop-quota` | After opt-in, fail one Workshop save. Pip stays saved and Étoile remains a draft. Renew consent in Profile. The warning clears. Save Étoile and reload. | Après mémorisation, faire échouer un enregistrement dans l’atelier. Pip reste enregistré et Étoile reste en brouillon. Renouveler le consentement dans Profil. Vérifier que l’alerte disparaît, enregistrer Étoile et recharger. |
| Composed · `stale-profile` | Save Léa in another tab. The first tab must suggest reloading and keep its draft. Try saving there, then reload and verify Léa. | Enregistrer Léa dans un autre onglet. Le premier doit proposer de recharger la page et garder son brouillon. Tenter de l’enregistrer, puis recharger et retrouver Léa. |

Display preferences follow navigation and are reapplied after reload. Review PNGs, forced colours, accessibility snapshots and `report.json`. Check one named main heading per view, translated names and live messages, no overlap, clipping or hidden focus, targets ≥24 CSS px, recognisable faces and cues beyond colour. Contrast samples compare solid glyph interiors with the backdrop beneath them, including artwork. Inspect `REVIEW` entries, borders, icons and image legibility manually. Aim for 4.5:1 for normal text and 3:1 for large text.

Les réglages suivent la navigation et sont réappliqués après rechargement. Vérifier les captures, les noms accessibles, les annonces et le titre principal de chaque vue. Rechercher le texte coupé, les chevauchements, le focus masqué et les petites cibles. Contrôler les indices autres que la couleur et le contraste sur les illustrations. Les captures ne prouvent ni la lecture vocale ni le bon fonctionnement sur un téléphone réel.

Record revisions, file hashes, commands, evidence paths, errors and skipped checks. Require exit 0 for each Node command, all cases finished and closed, `browserClosed: true` and visual review before acceptance. Keep failures for review.

References include the [split times](../arcade/replay/view.js), [standings](../arcade/club/demo.js), [brief](../docs/project-brief.md), [accessibility baseline](../docs/implementation-baseline.md#presentation-and-accessibility), [replay guidance](../docs/monthly-championship.md#watching-an-official-attempt) and [UI checklist](../.agents/skills/verify-arcade-ui/features/accessibility.md).
