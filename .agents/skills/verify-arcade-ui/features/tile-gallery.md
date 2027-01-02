# Studio tile gallery

Studio shows six finished mosaics. A visitor puts one on the display board, inspects its tiles and samples the palette. Nothing can be edited.

## Sub-features

- `studio-pick` puts a mosaic on the board from the gallery, the title button or the arrows.
- `studio-tile` shows a tile in the close-up.
- `studio-keys` moves between tiles with the keyboard.
- `studio-zoom` zooms from 100% to 300% and back.
- `studio-spotlight` dims the drawings of other shapes, if the mosaic has a match.
- `studio-palette` samples a shape and colour.

## How to get to it (user POV)

- Choose `Studio` in the header, or open `/#tiles`.
- Open the module's own page at `/tiles/index.html`.

## Driving it with arcade-verify

Preconditions: the baseline, with `arcade/tiles/`. The probe and smoke `composed` also need `arcade/club/`.

- **Pick a mosaic.** Run `"$V" probe "$RUN" studio`. The introduction says `Display only`. `View mosaic` moves focus to the board title. `Next mosaic` shows and announces `Sunken Sun`. `Previous mosaic` twice wraps to `Moonglass Atrium`. A gallery card shows `Velvet Lagoon`.
- **Hear only current news.** The same probe checks that the title button, a gallery card and a tile each clear the previous announcement, such as `Moonglass Atrium is on the board.`
- **Inspect tiles.** The same probe clicks the first tile. The close-up reads `Row 1, column 1`. Left Arrow stays at the edge, and Control+End selects row 8, column 12.
- **Zoom.** The same probe chooses `Zoom in` until 300%, where the button is unavailable. At each level, the selected tile in row 8, column 12 stays whole inside the board's scroll area. At 300%, it also stays there when the window changes to 768×1024 and back to 1280×800. `Fit the whole mosaic` returns to 100%.
- **Sample a shape with no match.** The same probe turns on `Spotlight this shape`, then picks `Radiant sun`, which `Velvet Lagoon` does not use. The close-up reads `From the palette`, no tile is selected and the whole board stays visible.
- **Sample a shape with matches.** The same probe picks `Faceted star`. Only the drawings of other shapes fade.
- **Return by keyboard.** The same probe presses Shift+Tab until focus is back on the board. The focused tile is not a star, so its drawing is faded, but its focus ring is at full strength.
- **Check both pages.** Run `"$V" smoke "$RUN" composed` and `"$V" smoke "$RUN" tiles`.
- **Proof.** Look at `probe-studio/zoomed.png`, `probe-studio/spotlight-no-match.png`, `probe-studio/spotlight-keyboard-return.png` and `smoke-tiles/standalone-selected.png`.

## Gotchas

- `Prism Grotto` is the page title, a gallery card and a board title. Name the role you want.
- The buttons at the ends of the zoom range stay focusable, so check `aria-disabled` rather than `disabled`.
- Selected tiles always have a white outline. The cyan one shows focus.
- A full-page screenshot scrolls a zoomed board, so `zoomed.png` shows only the window.
- The mosaics are pictures, not playable levels.
