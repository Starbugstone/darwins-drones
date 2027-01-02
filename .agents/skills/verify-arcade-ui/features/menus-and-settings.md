# Menus and settings

The home screen introduces the Monthly Cup and links to every other screen. Settings change the language, text size, motion and particles everywhere.

## Sub-features

- `menu-nav` opens each screen from the header and marks the current one.
- `menu-history` follows Back and Forward.
- `menu-unknown` shows the home screen for an unknown address.
- `menu-skip` jumps past the header.
- `settings-apply` changes the interface at once.
- `settings-keep` keeps the choices after a reload.

## How to get to it (user POV)

- Open `/` or `/#home`, or choose `Arcade` or the logo in the header.
- As a guest, look for `Pip’s demo run` above the home actions. Choose `Run result` for one run.
- In the header, choose `Standings` for all eight pilots, `Studio` for the mosaics or `Profile` for a demo profile.
- Press Tab once on a fresh page for `Skip to content`.
- Choose the gear, named `Settings`, on any screen.

## Driving it with arcade-verify

Preconditions: the baseline.

- **Move around.** Run `"$V" probe "$RUN" shell`. Each header link opens its screen, focuses its heading, sets the tab title and becomes the current page. Back and Forward do the same. `#no-such-screen` shows the home screen.
- **Skip the header.** The same probe presses Tab, then Enter. Focus moves to the main area.
- **Keep settings.** The same probe turns `Particles` off, chooses `Français` and reloads. The page is still French, and both choices are still set.
- **Fit Settings on a phone.** The same probe opens Settings at 320 pixels in French with the larger interface. The panel must fit without sideways scrolling. Check `probe-shell/settings-320-fr-large.png` for cut or overlapping words. The probe turns on `Réduire les animations`, closes Settings with `Terminé` and follows `Temps de passage` to the table.
- **Use Settings by keyboard.** Run `"$V" smoke "$RUN" solo`. Settings opens on `Language`, `Larger interface` increases the text size, and Escape returns focus to the gear.
- **Check the full header.** Run `"$V" smoke "$RUN" composed`. The header shows `Arcade`, `Studio`, `Standings` and `Profile`, and all of them work on wide and narrow screens.
- **Proof.** Look at `probe-shell/home.png`, `probe-shell/settings-kept-after-reload.png` and `smoke-*/*-fr-large.png`.

## Gotchas

- Replay and Results keep `Arcade` marked as the current page. They have no header link.
- The logo repeats the `Arcade` link and is not clicked by any command. Click it by hand if you change it.
- `Reduce motion` is locked on when the device asks for reduced motion.
- Settings belong to one address and port, so a new run starts with the defaults.
