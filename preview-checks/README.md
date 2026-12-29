# Offline preview acceptance · Recette hors ligne

Check each standalone HTML source first. Repeat on the single composed HTML file using its own navigation and settings. Keep each result separate so integration regressions are identifiable. Use only the fictional guest and the four authored splits.

## Run · Exécution

From the repository root with Node 24, the installed Playwright 1.61.1 and Chromium, run once per file. Choose `workshop`, `profile`, `replay` or `composed`. Supply absolute paths. The evidence parent must exist and the final directory must be new.

```sh
export PLAYWRIGHT_ROOT=/absolute/path/to/arcade-tests
export CHROME_BIN=/absolute/path/to/chromium
MODE=workshop
FILE=/absolute/path/to/workshop.html
EVIDENCE="$(mktemp -d /tmp/dd-preview.XXXXXXXX)/$MODE"
node preview-checks/smoke.mjs "$MODE" "$FILE" "$EVIDENCE"
```

Omit `CHROME_BIN` for an already installed Playwright Chromium. No server, install or network access is needed. The script opens a fresh offline context per case, blocks external requests and WebSockets, and closes contexts and Chromium in `finally`. It never deletes evidence.

| Case | Expected behaviour | Critères en français |
| --- | --- | --- |
| 1280 × 800 EN | Complete every action by keyboard. Check Tab order, Enter, Space, arrows, focus after changes and visible outlines. | Tout faire au clavier. Vérifier l’ordre de tabulation, les flèches et le contour du focus après chaque changement. |
| 320 × 640 and 360 × 800 FR | Tap with enlarged text. Reduce motion through the device at 320 and the page at 360. Review forced colours too. | Toucher les commandes avec le texte agrandi. Réduire les animations dans le système à 320 et dans la page à 360. Vérifier les couleurs forcées. |
| Workshop · Atelier | Change palette, expression and accessory. Apply Étoile, edit again and revert. Check the portrait and applied name. | Changer palette, expression et accessoire. Appliquer Étoile, saisir Brouillon puis annuler. Retrouver Étoile et son apparence. |
| Profile · Profil | Start as a guest with Remember off. Opt in as Zoé and reload. Repeat with writes denied. Require a clear temporary-use warning and no false save claim. | Commencer en invité sans mémorisation. Mémoriser Zoé et recharger. Si le stockage échoue, signaler la durée réelle et vérifier que Zoé disparaît au rechargement. |
| Replay · Rediffusion | Play, pause, resume, skip, replay and skip again. Compare every time, previous best and signed gap. Reduced motion keeps the same table and still markers. | Lire, mettre en pause, reprendre, passer au résultat et revoir. Vérifier quatre passages, les virgules décimales, le retard puis les trois avances. Les repères restent fixes en mode réduit. |
| Composed · Ensemble | Opt in, apply the look, reload the same file, revisit each view. Check saved choices and portrait wherever shown. Standings must stay identical throughout. | Mémoriser le profil, appliquer le style puis recharger le même fichier. Vérifier le portrait et les choix dans chaque vue. Le classement fictif reste inchangé. |

**Review required · Contrôle visuel obligatoire**

Open the PNGs, forced-colour variants, accessibility snapshots and `report.json`. Check one named main heading per visible module, translated labels, meaningful live updates and a permanent fictional-data notice at each step. Look for clipped or overlapping content, obscured focus, targets below 24 CSS px and choices distinguished only by colour. Verify faces and silhouettes remain recognisable. Inspect text over artwork and all `REVIEW` entries manually. The script estimates contrast only on solid backgrounds (4.5:1 or 3:1 for large text).

Vérifier les captures et les noms accessibles dans les deux langues. Exiger un titre principal par vue, des annonces utiles et une mention permanente des données fictives. Rechercher les éléments coupés ou superposés, le focus masqué et les petites cibles. Contrôler le contraste sur les illustrations et les indices autres que la couleur. Les captures ne prouvent ni la lecture vocale ni le bon fonctionnement sur un téléphone réel.

Record the source and check revisions, file hash, command, evidence path, errors and skipped checks. Require exit 0, all runs finished and closed, `browserClosed: true` and visual review before acceptance. Keep the specific evidence directory for review. A failed or interrupted run stays unresolved.

**Provisional bindings.** Until the source revisions arrive, the checks assume inline `data-setting` controls, radio groups named `palette`, `expression` and `accessory`, a `revert-look` action, one profile standings table and four replay body rows. Confirm these against each source before interpreting failures. The split reference is [the existing replay](../arcade/replay/view.js). See the [brief](../docs/project-brief.md), [accessibility baseline](../docs/implementation-baseline.md#presentation-and-accessibility), [replay guidance](../docs/monthly-championship.md#watching-an-official-attempt) and [UI checklist](../.agents/skills/verify-arcade-ui/features/accessibility.md).
