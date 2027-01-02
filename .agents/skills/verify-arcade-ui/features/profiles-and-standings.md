# Demo profiles and standings

Standings lists eight invented pilots. A visitor is the guest pilot Pip until they create a demo profile, which only puts another name and avatar on the same fixed result.

## Sub-features

- `club-board` lists the pilots and the visitor's row.
- `club-create` creates a private profile from fixed choices, or cancels.
- `club-privacy` previews what other players would see.
- `club-switch` changes profile or returns to guest.
- `club-remove` resets or deletes a profile, asking before it deletes.
- `club-tab` keeps profiles in this browser tab only.

## How to get to it (user POV)

- Choose `Standings` or `Profile` in the header, or open `/#standings` or `/#profile`.
- Choose `Choose a demo profile` on the result card. With a profile, the button reads `Manage profile`.
- Open the module's own page at `/club/index.html`, and choose `Standings` or `Profile` in its tabs.

## Driving it with arcade-verify

Preconditions: the baseline, with `arcade/club/`. The probe and smoke `composed` also need `arcade/tiles/`.

- **Read the board.** Run `"$V" probe "$RUN" profile`. The screen says `Demo only.` and lists eight pilots, including Pip.
- **Create a profile.** The same probe chooses `Fern`, then `Create profile`. The page announces `Fern is ready. The profile is private.` Cancelling a second profile returns focus to `Add a profile`.
- **Preview privacy.** The same probe turns on `Show my name on the demo board`. The preview changes from `Private player` to `Fern`.
- **Switch and keep.** The same probe adds `Luma` and switches back to `Fern`. `Delete Fern` puts focus on `Keep Fern`, which changes nothing.
- **Reload and open another tab.** Both profiles survive the reload. The second tab shows `Guest`.
- **Move between the screens.** The same probe uses the header's `Standings` link, then `Manage profile`. Neither screen repeats the header links as tabs.
- **Return to guest.** After `Browse as a guest`, Pip is back on the board and Fern is not.
- **Reset, delete and check both pages.** Run `"$V" smoke "$RUN" composed` and `"$V" smoke "$RUN" club`. They reset and delete Fern, and `Fern` can then be chosen again. Before deletion, `composed` checks for `Fern’s demo run` on home and `Profile · Fern` on the replay. The picture description still names Pip.
- **Proof.** Look at `probe-profile/delete-confirmation.png`, `probe-profile/kept-after-reload.png` and `probe-profile/another-tab-is-guest.png`.

## Gotchas

- There is nothing to type. A text, email or password field here is a defect.
- The visitor's own row always shows their name, even when private. The `Private player` label appears only in the preview.
- Before `Create profile`, the privacy note explains that the profile stays in this tab.
- Every profile has the same rank and time. Nothing is calculated.
- Only the module's own page has the `Standings` and `Profile` tabs. In the full arcade, the header replaces them.
