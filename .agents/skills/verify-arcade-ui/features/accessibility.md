# Keyboard, contrast and mobile

Every screen should work by keyboard, stay readable and fit a phone 320 pixels wide.

## Sub-features

- `a11y-keyboard` reaches every control with Tab and shows where focus is.
- `a11y-contrast` keeps text readable over the artwork.
- `a11y-mobile` avoids sideways scrolling and tiny targets.
- `a11y-motion` stops continuous animation when motion is reduced.
- `a11y-forced` remains usable with the system's high-contrast colours.

## How to get to it (user POV)

- Open any screen on a phone or in a narrow window.
- Navigate with Tab, Enter, Space, Escape and the arrow keys.
- Turn on reduced motion or high contrast on the device, or `Reduce motion` in Settings.

## Driving it with arcade-verify

Preconditions: the baseline. Without both `arcade/tiles/` and `arcade/club/`, the reduced-motion check covers only home, `Split times` and the cup result.

- **Check every screen.** Run `"$V" probe "$RUN" a11y`. It visits each screen at 320 and 1280 pixels with reduced motion. It fails if the page scrolls sideways, lacks a single main heading, has a target under 24 pixels or an unnamed control, or if Tab misses a control, hides it or shows no focus outline.
- **Measure contrast.** The same probe compares selected text with the pixels behind it. Large text needs 3:1 and other text 4.5:1. Look for `FAIL` and `REVIEW` in `probe-a11y/report.txt`.
- **Check motion, large text and French.** Run `"$V" smoke "$RUN" composed`, or `solo` for a partial UI. Its narrow pass is 360 pixels wide and fails on continuous animation.
- **Review by eye.** Open the `*-forced-colors.png` files. Text, borders and the current page must remain clear.
- **Proof.** Keep `report.txt` with the screenshots for both widths.

## Gotchas

- `REVIEW` means the text was too small to measure. Judge it from the screenshot.
- The contrast check covers solid text in English with reduced motion. It skips the gradient home title, icons, borders and the Settings panel, so check those by eye.
- The Tab check does not open Settings. Smoke covers its keyboard use, and probe `shell` captures it at 320 pixels.
- These checks do not replace a screen reader or a real phone. Do not claim either.
