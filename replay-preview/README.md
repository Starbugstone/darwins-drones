# Prism Grotto replay preview

Open [index.html](index.html) directly in a modern browser. Keep the adjacent
`arcade/art` and `arcade/fonts` folders in place. The preview needs no server,
network, storage, build or dependency installation.

The illustration always shows Pip and a ghost in the same decorative cave.
The four time pairs come from [the arcade replay](../arcade/replay/view.js).
The eight fictional results come from [the club demo](../arcade/club/demo.js)
at revision `ddea1215a0dbc2ccf245fa85b64701284d9231a4`. The preview holds
Pip at the only recorded value of 90 HP at every split. It never reads a
profile, submits a result or represents a course.

## Playback

Play starts a 1.5-second countdown. The two illustrations advance at 4×
between the evenly spaced numbers. Pip finishes at 01:08.420 in fourth place.
The ghost reaches the same marker at 01:09.670, when playback stops. A full
viewing takes about 18.92 seconds including the countdown. The elapsed clock
tracks both ribbons. The readout holds the most recent Pip split.

Tab to a button and use Enter or Space. The native range supports arrow keys
in milliseconds and Home and End. Seeking and stepping pause playback.
Previous and next visit the start, the three intermediate Pip splits and the
completed result. The split comparison and standings remain visible throughout.
Reduced motion provides manual stills with no countdown, pulses or animation.
The standalone page initially follows the browser language and motion preference.

## Embed

Load [replay.css](replay.css) and [replay.js](replay.js) as a stylesheet and a
classic script. The host page must resolve `../arcade/art/pip.webp` relative to
the document. The other art and font URLs in the stylesheet resolve relative
to that file. Supply an empty root. The viewer owns its contents, including
one h1. The host owns navigation, language and accessibility settings.

```js
const ctx = { lang: 'en', reduced: false, large: false };
const viewer = globalThis.DDReplay.mount(root, ctx);
ctx.lang = 'fr';
viewer.refresh();
viewer.pause();
viewer.destroy();
```

Mutate that same context and call `refresh()` after a settings change.
Language and text size preserve the active controls and playback position.
Turning on reduced motion pauses playback. Turning it off leaves playback
stopped. Call `pause()` before navigating away or covering the viewer and
`destroy()` on unmount. Hiding the document or player also stops playback.
A second mount on the same root cleans up the first one.

The main button uses `data-action` values `play`, `pause`, `resume`, `replay`
and, in static mode, `reset`. Other controls use `back`, `next`, `skip` and
`seek`. The slider spans 0 through 69670 ms. Unavailable buttons stay
focusable with `aria-disabled="true"`.

## Checks

From the repository root, run

```sh
node --check replay-preview/replay.js
node --check replay-preview/replay.test.cjs
node --test replay-preview/replay.test.cjs
```

The tests use a small event and clock harness. They check the fixed data,
script syntax, local references, timing, controls, refresh and teardown.
Browser checks still cover actual rendering, native focus, offline font loading,
and narrow or enlarged layouts in both languages.
