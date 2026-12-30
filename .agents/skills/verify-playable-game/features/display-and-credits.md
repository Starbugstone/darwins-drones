# Display, language and credits

A player can switch language, enlarge text, reduce motion and use 2D graphics. The footer lists credits and licences.

## Sub-features

- `display-language` switches between English and French.
- `display-text` enlarges the text.
- `display-motion` reduces motion.
- `display-2d` replaces WebGL with 2D graphics, by choice or when WebGL is missing.
- `display-keep` keeps explicit choices after a reload.
- `credits-read` opens the credits and each licence.

## How to get to it (user POV)

- Choose `EN` or `FR` in the header. The first visit follows the browser's language.
- Open `Display settings`, the sliders button in the header.
- Open `Credits and licenses` at the bottom of the page.

## Driving it with game-verify

Preconditions: the baseline.

- **Keep choices.** Run `"$G" offline "$RUN" desktop`. French, larger text and 2D survive a reload. If storage is blocked they still work in the tab.
- **Switch graphics during a run.** The same drive compares WebGL, 2D and WebGL again at one paused moment. The bot, camera, worker and save stay the same.
- **Use French on a phone.** Run `"$G" offline "$RUN" mobile`. It uses touch at 360 pixels and checks labels at 320.
- **Play without WebGL.** Run `"$G" offline "$RUN" fallback`. The status reads `WebGL unavailable. Using 2D graphics.` This drive turns WebGL off, so it says nothing about the default graphics.
- **Read credits on the web.** Run `"$G" web "$RUN" saves`. Three groups open and both fonts load.
- **Proof.** Look at `desktop-graphics-auto.png`, `desktop-graphics-manual.png`, `mobile-graphics-settings.png`, `mobile-compact-comparison.png` and `fallback-group-playing.png`.

## Gotchas

- The web drives stay in English. Choose `FR` by hand if a change affects how web assets load.
- `Reduced motion` returns after a reload while the device asks for it. That is correct.
- Phone emulation is not a real phone, and these drives do not replace a screen reader.
- Captures cannot measure smoothness. Use the [performance test](../../../../frontend/verification/performance/README.md).
