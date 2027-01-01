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

Expect 3 Workshop, 9 Profile, 3 Replay and 13 composed cases. Run each storage failure separately at 1280 in English and 320 in French, in both Profile and the composed preview.

Compter 3 cas pour l’atelier, 9 pour le profil, 3 pour la rediffusion et 13 pour l’ensemble. Tester chaque panne de stockage séparément à 1280 en anglais et à 320 en français, dans le profil seul et dans la page assemblée.

Review the overlapping forced-colour captures in numbered order. Compare `-replay-forced.png` at the start with `-result-forced.png` at the finish. Check all four gate numbers and both rows of lit markers for visibility against the background.

Lire les captures en couleurs forcées de haut en bas, dans l’ordre des numéros. Comparer le départ et l’arrivée. Vérifier la lisibilité des quatre numéros et des deux rangées de repères allumés.

| Case | Expected behaviour | Critères en français |
| --- | --- | --- |
| 1280 × 800 EN | Use Tab, Enter, Space, Home and arrows. Check skip link, focus order, outlines and focus after navigation. | Vérifier le lien d’évitement, l’ordre de tabulation, les contours et le focus après navigation. |
| 320 × 640 and 360 × 800 FR | Before any input, check that `fr-FR` opens in French and motion starts reduced only at 320. At 360 reduce motion from the page. Test touch, enlarged text and forced colours. | Dès l’ouverture avec `fr-FR`, vérifier le français et la réduction des animations à 320 uniquement. À 360, réduire les animations dans la page. Tester le tactile, le texte agrandi et les couleurs forcées. |
| Workshop · Atelier | Type Étoile without a full announcement per letter. Choose Lagoon, Beret, Clover, Heart and Wink. Verify the live description. Switch languages, apply, edit and undo. Reload clears the guest look. | Saisir Étoile sans annonce complète à chaque lettre. Choisir Lagon, Béret, Trèfle, Cœur et Clin d’œil. Vérifier la description. Changer de langue, appliquer, saisir Brouillon puis choisir **Annuler les modifications**. Recharger pour retrouver Pip. |
| Phone portrait · Portrait sur téléphone | Enter 12 then 24 wide letters. Scroll down until the robot moves beside its name, then tap to bring it back. The name bar must keep its height. Focus must follow the portrait back to the stage. | Saisir 12 puis 24 lettres larges. Faire défiler la page pour placer le robot près de son nom, puis toucher le bandeau pour le ramener. Le bandeau doit garder la même hauteur. Le focus doit revenir sur la scène avec le robot. |
| Profile · Profil | Zoé disappears after a guest reload and persists after explicit opt-in. Cancel then confirm Forget. Only the saved profile is removed. | Zoé disparaît au rechargement sans consentement. Après mémorisation, le pseudo reste. Annuler puis confirmer l’oubli. Seule la copie enregistrée disparaît. |
| `storage-write-denied` | Block writes. Zoé stays visible with storage unconfirmed and disappears on reload. | Bloquer l’écriture. Zoé reste visible avec la mention « Stockage non confirmé » et disparaît au rechargement. |
| `storage-read-denied` | Save Zoé, then block reads on reload. Warn about losing unsaved edits. Trying to save Léa keeps the original copy intact. | Enregistrer Zoé, puis bloquer la lecture au rechargement. Signaler le risque de perdre les modifications. Tenter d’enregistrer Léa et vérifier que la copie de Zoé reste intacte. |
| `forget-failed` | Confirm Forget with removal blocked. Editing the nickname or look must leave the saved copy unchanged. Show the warning and require fresh consent. Opt in again and verify the edits after reload. | Confirmer l’oubli en bloquant la suppression. Modifier le pseudo ou le style sans écraser la copie. Vérifier l’alerte et la case décochée. Renouveler le consentement, puis recharger et retrouver les modifications. |
| Keyboard opt-in · Mémorisation au clavier | Test Save profile, then repeat as a fresh guest. Press Space then Enter on Remember without moving focus. The checkbox disappears and focus stays visible on Nickname or Save profile. | Tester **Enregistrer le profil**, puis recommencer en invité. Sur la case **Mémoriser**, appuyer sur Espace puis Entrée sans changer de cible. La case disparaît et le focus reste visible sur le pseudo ou le bouton d’enregistrement. |
| Profile and composed · `-conflict-focus.png` | Tab to **Forget saved profile** with a nickname draft. Save Léa in another tab. Before navigating, check that focus moves to **Nickname**, the draft remains intact and typing works immediately. | Dans le profil seul et la page assemblée, saisir un brouillon puis atteindre **Oublier le profil enregistré** avec Tab. Enregistrer Léa dans un autre onglet. Vérifier que le focus passe au **Pseudo**, que le brouillon reste intact et que la saisie fonctionne immédiatement. |
| Replay · Rediffusion | During playback between splits 1 and 2, press **Previous split**. Verify playback stops at 00:17.840. Resume, pause, resume, skip and replay. Test manual stills. Keep the mock notice, four comparisons and eight standings rows visible. | En lecture entre les passages 1 et 2, choisir **Passage précédent**. Vérifier l’arrêt à 00:17,840. Reprendre, mettre en pause, reprendre, passer au résultat et revoir. Tester les images fixes. Vérifier la mention « Données fictives », les quatre comparaisons et les huit places. |
| Composed · Ensemble | After Remember, re-enter Workshop and check **Save look** before changing settings. Reload and verify Zoé, Étoile and matching portraits in both editors. Forget keeps the tab usable until reload. Replay always shows Pip. | Après mémorisation, vérifier **Enregistrer** dans l’atelier avant tout réglage. Recharger puis comparer Zoé, Étoile et les portraits des deux vues. Après oubli, le profil reste dans l’onglet jusqu’au rechargement. La rediffusion reste celle de Pip. |
| Composed · `workshop-quota` | After opt-in, fail one Workshop save. Pip stays saved and Étoile remains a draft. Renew consent in Profile. The warning clears. Save Étoile and reload. | Après mémorisation, faire échouer un enregistrement dans l’atelier. Pip reste enregistré et Étoile reste en brouillon. Renouveler le consentement dans Profil. Vérifier que l’alerte disparaît, enregistrer Étoile et recharger. |
| Composed · `stale-profile` | Save Léa in another tab. The first tab must suggest reloading and keep its draft. Try saving there, then reload and verify Léa. | Enregistrer Léa dans un autre onglet. Le premier doit proposer de recharger la page et garder son brouillon. Tenter de l’enregistrer, puis recharger et retrouver Léa. |

Display preferences follow navigation and are reapplied after reload. Review PNGs, forced colours, accessibility snapshots and `report.json`. Check one named main heading per view, translated names and live messages, no overlap, clipping or hidden focus, targets ≥24 CSS px, recognisable faces and cues beyond colour. Contrast samples compare solid glyph interiors with the backdrop beneath them, including artwork. Inspect `REVIEW` entries, borders, icons and image legibility manually. Aim for 4.5:1 for normal text and 3:1 for large text.

Les réglages suivent la navigation et sont réappliqués après rechargement. Vérifier les captures, les noms accessibles, les annonces et le titre principal de chaque vue. Rechercher le texte coupé, les chevauchements, le focus masqué et les petites cibles. Contrôler les indices autres que la couleur et le contraste sur les illustrations. Les captures ne prouvent ni la lecture vocale ni le bon fonctionnement sur un téléphone réel.

Record revisions, file hashes, commands, evidence paths, errors and skipped checks. Require exit 0 for each Node command, all cases finished and closed, `browserClosed: true` and visual review before acceptance. Keep failures for review.

References include the [split times](../arcade/replay/view.js), [standings](../arcade/club/demo.js), [brief](../docs/project-brief.md), [accessibility baseline](../docs/implementation-baseline.md#presentation-and-accessibility), [replay guidance](../docs/monthly-championship.md#watching-an-official-attempt) and [UI checklist](../.agents/skills/verify-arcade-ui/features/accessibility.md).
