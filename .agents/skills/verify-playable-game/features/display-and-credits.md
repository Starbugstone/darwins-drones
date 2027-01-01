# Display, sound, language and credits

A player can switch language, enlarge text, reduce motion, stop the scenery, use 2D graphics and set the sound. The credits list the licences.

## Sub-features

- `display-language` switches between English and French.
- `display-text` enlarges the text.
- `display-health` hides the HP number and bar together. The portrait and event stay visible.
- `display-motion` reduces motion.
- `display-effects` stops the moving scenery and keeps the flight.
- `display-2d` replaces WebGL with 2D graphics, by choice or when WebGL is missing.
- `display-keep` keeps explicit choices after a reload.
- `sound` turns sound off and on for the whole game, which starts with it on, and sets its five volumes.
- `credits-read` opens the credits and each licence.

## How to get to it (user POV)

- Choose `EN` or `FR` in the header. On a phone choose `English` or `Français` in `Menu`. The first visit follows the browser's language.
- Open `Display settings`, the sliders button in the header. On a phone the same settings, the volumes, `Profile` and the credits are in `Menu`.
- Clear `Show health bar` in the same settings. Check Group and Compare.
- Choose `Animated effects` on the cave or under `Flight options` on a phone. Reduced motion hides it.
- Choose `Sound` below the cave, and `Sound settings` beside it. On a phone use `Sound` in the header and `Sound levels` in `Menu`.
- From Training choose `Credits and licenses` in `Display settings` or `Menu`. Profile opens with the credits expanded and focused.

## Driving it with game-verify

Preconditions: the baseline.

- **Keep choices.** Run `"$G" offline "$RUN" desktop`. French, larger text, hidden health and 2D survive a reload. If storage is blocked they still work in the tab.
- **Stop the scenery.** Run `"$G" web "$RUN" replay`. `Animated effects` changes a paused cave, and the pilots still move without it. With reduced motion, the button is hidden.
- **Set the sound.** Run `"$G" offline "$RUN" desktop`. Sound is on, waits for the first gesture and reports no trouble meanwhile. It starts only with playback, stops while the mixer is open and stops at the end of the flight. Once off, it stays off through a reload, in flight and in the Workshop, and opens no audio device. Turning it back on is kept in the same way. `replay` checks that training leaves it on.
- **Switch graphics during a run.** The desktop drive compares WebGL, 2D and WebGL again at one paused moment. The bot, camera, worker and save stay the same.
- **Use French on a phone.** Run `"$G" offline "$RUN" mobile`. It uses touch at 360 pixels and checks labels at 320.
- **Play without WebGL.** Run `"$G" offline "$RUN" fallback`. The status reads `WebGL unavailable. Using 2D graphics.` This drive turns WebGL off, so it says nothing about the default graphics.
- **Read credits on the web.** Run `"$G" web "$RUN" saves`. It checks three headings, opens the two font licences and checks that both fonts load. Use `offline` with `desktop` and `mobile` for focus and licence text at 320 pixels.
- **Proof.** Look at `desktop-graphics-auto.png`, `desktop-graphics-manual.png`, `desktop-sound-settings.png`, `mobile-graphics-settings.png`, `mobile-compact-comparison.png` and `fallback-group-playing.png`.

## Gotchas

- The web drives stay in English. Choose `FR` by hand if a change affects how web assets load.
- `Reduced motion` returns after a reload while the device asks for it. That is correct.
- The drives count sound sources and cannot hear them. Listen by hand after a sound change.
- Eight kinds of cave scenery exist, and a drive sees only those its random caves use. Look at the others by hand after a scenery change.
- Phone emulation is not a real phone, and these drives do not replace a screen reader.
- Captures cannot measure smoothness. Use the [performance test](../../../../frontend/verification/performance/README.md).
