// The club: fictional standings and a demo profile that stays in this tab.
//   mount(root, { lang: 'en' | 'fr', large, reduced, particles, section: 'standings' | 'profile' })
// Mounting again replaces the previous view. The root emits a bubbling "club-section" event
// ({ detail: { section } }) when the player changes section here, so the parent can follow.
// Optional pipPortrait: path of a local picture for Pip, the guest example.
// Optional embedded: true leaves out the section tabs, for a parent whose own nav has both.
//   activeName() gives the name to show elsewhere: the profile in use, or Pip for a guest.
//   paintActiveAvatar(host) does the same for a portrait. Call both each time you draw.

import { avatar, bar, grotto, icon } from './art.js';
import { COPY } from './copy.js';
import { AVATARS, FIRST_AVATAR, GUEST_EXAMPLE, HANDLES, RIVALS, RUN, activeProfile, freeHandles, openStore } from './demo.js';

let store = null;
// What each root was showing, so that a remount for a language or motion change keeps an
// unfinished form. Memory only: a draft is never stored.
const sessions = new WeakMap();

const cx = (...names) => names.filter(Boolean).join(' ');

function identity(profile) {
  return profile
    ? { name: HANDLES[profile.handle], avatar: profile.avatar }
    : GUEST_EXAMPLE;
}

/** The portrait next to a result. The guest's can be swapped for the parent's own picture. */
const face = (profile, tone) => (profile
  ? avatar(profile.avatar, tone)
  : `<span class="c-pip" data-pip>${avatar(GUEST_EXAMPLE.avatar, tone)}</span>`);

/** Only a plain path on this site: no scheme, no host, no markup. */
const localPicture = (path) => (typeof path === 'string' && /^(?!\/\/)[\w./-]+\.(?:avif|jpe?g|png|webp)$/.test(path) ? path : null);

function showPicture(spot, path) {
  const drawing = spot.firstElementChild;
  const frame = document.createElement('span');
  const picture = document.createElement('img');
  frame.className = 'c-ava c-frame';
  picture.alt = '';
  picture.addEventListener('error', () => spot.replaceChildren(drawing));
  picture.src = path;
  frame.append(picture);
  spot.replaceChildren(frame);
}

export function activeName() {
  store ??= openStore();
  return identity(activeProfile(store.state)).name;
}

/** Puts the avatar of the profile in use inside `host`. A guest leaves `host` as it is. */
export function paintActiveAvatar(host) {
  store ??= openStore();
  const profile = activeProfile(store.state);
  if (host && profile) host.innerHTML = avatar(profile.avatar);
}

function topBar(t, { section, profile, embedded }) {
  const link = (id, glyph) =>
    `<button type="button" class="c-tab" data-act="go" data-value="${id}"${section === id ? ' aria-current="page"' : ''}>${icon(glyph)}${t[id]}</button>`;
  const me = profile
    ? `${avatar(profile.avatar)}<span><strong>${HANDLES[profile.handle]}</strong>
        <small>${icon(profile.shown ? 'eye' : 'lock')}${profile.shown ? t.shownState : t.privateState}</small></span>`
    : `${avatar('hidden', 'slate')}<span><strong>${t.guest}</strong><small>${t.noProfile}</small></span>`;
  const tabs = `<nav class="c-tabs" aria-label="${t.sections}">${link('standings', 'board')}${link('profile', 'person')}</nav>`;
  return `${embedded ? '' : tabs}<p class="c-me">${me}</p>`;
}

const heading = (t, kind, title) =>
  `<h1 tabindex="-1"><span class="c-kind">${kind}</span><span class="c-vh">${t.colon}</span>${title}</h1>`;

function podium() {
  const step = (rank) => {
    const rival = RIVALS.find((entry) => entry.rank === rank);
    return `<div class="c-step c-step-${rank}">${avatar(rival.avatar, rival.tone)}<span class="c-step-name">${rival.name}</span><span class="c-step-block">${rank}</span></div>`;
  };
  // The table below carries the same three results for assistive technology.
  return `<div class="c-podium" aria-hidden="true">${step(2)}${step(1)}${step(3)}</div>`;
}

function runCard(t, profile) {
  const me = identity(profile);
  let note = t.runGuest;
  if (profile) note = profile.shown ? t.runShown(me.name) : t.runPrivate;
  return `<section class="c-panel c-run" aria-labelledby="pgc-run">
    <div class="c-run-top">${face(profile)}<h2 id="pgc-run">${t.runTitle(me.name)}</h2></div>
    <dl class="c-facts">
      <div class="c-fact-time"><dt>${t.time}</dt><dd>${t.number(RUN.time)}</dd></div>
      <div class="c-fact-row"><dt>${t.rank}</dt><dd>${RUN.rank}</dd></div>
      <div class="c-fact-row"><dt>${t.previous}</dt><dd>${t.number(RUN.previous)}</dd></div>
      <div><dt>${t.healthLeft}</dt><dd>${t.health(RUN.health)}${bar(RUN.health)}</dd></div>
    </dl>
    <p class="c-gain">${icon('faster')}<span>${t.gain(t.number(RUN.gain))}</span></p>
    <p class="c-soft">${note}</p>
    <button type="button" class="${cx('c-btn', !profile && 'c-btn-main')}" data-act="go" data-value="profile">${profile ? t.manage : t.choose}</button>
  </section>`;
}

function board(t, profile) {
  const mine = { ...RUN, name: identity(profile).name, mine: true };
  const rows = [...RIVALS, mine].sort((a, b) => a.rank - b.rank).map((row) => `
    <tr role="row"${row.mine ? ' class="is-mine"' : ''}>
      <td role="cell" class="c-cell-rank"><span class="c-medal c-medal-${row.rank}">${row.rank}</span></td>
      <th role="rowheader" scope="row"><span class="c-pilot">${row.mine ? face(profile) : avatar(row.avatar, row.tone)}<span>${row.name}${row.mine ? ` <span class="c-tag">${profile ? t.you : t.demoPlayer}</span>` : ''}</span></span></th>
      <td role="cell" class="c-cell-time">${t.number(row.time)}</td>
      <td role="cell" class="c-cell-health"><span>${t.health(row.health)}</span>${bar(row.health)}</td>
    </tr>`).join('');
  return `<section class="c-panel" aria-labelledby="pgc-board">
    <h2 id="pgc-board">${t.allPilots}</h2>
    <table class="c-table" role="table">
      <caption>${t.tableNote}</caption>
      <thead role="rowgroup"><tr role="row">${[t.rank, t.pilot, t.time, t.healthColumn].map((name) => `<th role="columnheader" scope="col">${name}</th>`).join('')}</tr></thead>
      <tbody role="rowgroup">${rows}</tbody>
    </table>
  </section>`;
}

function standings(t, { profile, particles }) {
  return {
    hero: `<header class="c-hero">${grotto(particles)}
      <div class="c-hero-text">${heading(t, t.boardKind, t.grotto)}<p>${t.boardLead(identity(profile).name)}</p></div>
      ${podium()}
    </header>`,
    body: `<div class="c-grid">${runCard(t, profile)}${board(t, profile)}</div>`,
  };
}

function badge(t, { name, avatar: face, shown }, preview) {
  return `<p class="c-badge-top"><span>${t.badge}</span>${preview ? `<span class="c-tag">${t.preview}</span>` : ''}</p>
    ${avatar(face)}
    <p class="c-badge-name">${name}</p>
    <p class="c-badge-state">${icon(shown ? 'eye' : 'lock')}${shown ? t.shownState : t.privateState}</p>
    <dl class="c-badge-facts"><div><dt>${t.rank}</dt><dd>${RUN.rank}</dd></div><div><dt>${t.time}</dt><dd>${t.number(RUN.time)}</dd></div></dl>`;
}

function guestBadge(t) {
  return `${avatar('hidden', 'slate')}<p class="c-badge-name">${t.guest}</p><p class="c-badge-state">${t.noProfile}</p>`;
}

function avatarTiles(t, name, chosen) {
  return `<div class="c-tiles">${AVATARS.map((id) => `<label class="c-tile">
    <input type="radio" name="${name}" value="${id}"${id === chosen ? ' checked' : ''}>
    ${avatar(id)}<span>${t.avatars[id]}</span><span class="c-tick">${icon('check')}</span></label>`).join('')}</div>`;
}

function createForm(t, { state, draft, adding }) {
  const free = freeHandles(state);
  const names = Object.entries(HANDLES).map(([id, name]) => {
    const taken = !free.includes(id);
    return `<label class="c-tile c-tile-name"><input type="radio" name="pgc-handle" value="${id}"${id === draft.handle ? ' checked' : ''}${taken ? ' disabled' : ''}>
      <span>${name}${taken ? ` <small>${t.taken}</small>` : ''}</span><span class="c-tick">${icon('check')}</span></label>`;
  }).join('');
  return `<form class="c-panel c-form" aria-labelledby="pgc-create">
    <h2 id="pgc-create">${t.createTitle}</h2>
    <fieldset><legend>${t.name}</legend><div class="c-tiles c-tiles-names">${names}</div></fieldset>
    <fieldset><legend>${t.avatar}</legend>${avatarTiles(t, 'pgc-face', draft.avatar)}</fieldset>
    <p class="c-soft c-line">${icon('lock')}<span>${t.startsPrivate}</span></p>
    <div class="c-actions"><button type="submit" class="c-btn c-btn-main">${t.create}</button>${adding ? `<button type="button" class="c-btn" data-act="cancel">${t.cancel}</button>` : ''}</div>
  </form>`;
}

function switcher(t, { state, profile }) {
  const items = state.profiles.map((entry) => `<li><button type="button" class="c-who" data-act="switch" data-value="${entry.handle}"${entry === profile ? ' aria-current="true"' : ''}>
      ${avatar(entry.avatar)}<span>${HANDLES[entry.handle]}</span>${entry === profile ? `<span class="c-tag">${t.inUse}</span>` : ''}</button></li>`).join('');
  const add = freeHandles(state).length ? `<button type="button" class="c-btn" data-act="add">${icon('plus')}${t.add}</button>` : '';
  return `<section class="c-panel" aria-labelledby="pgc-switch"><h2 id="pgc-switch">${profile ? t.switchTitle : t.pickTitle}</h2>
    <ul class="c-whos">${items}</ul>
    ${profile ? `<div class="c-actions">${add}<button type="button" class="c-btn" data-act="guest">${t.goGuest}</button></div>` : ''}
  </section>`;
}

function seenBy(t, profile) {
  const { name } = identity(profile);
  return `<span class="c-medal">${RUN.rank}</span>${profile.shown ? avatar(profile.avatar) : avatar('hidden', 'slate')}<strong>${profile.shown ? name : t.privatePlayer}</strong><span class="c-seen-time">${t.number(RUN.time)}</span>`;
}

// A remount always closes the confirmation, and the parent then restores focus by id, or by
// position without one. Keep shares its id with the first Delete, and the last Delete takes
// that button's place, so both lead back to the button that only asks.
function care(t, name, confirming) {
  const actions = confirming
    ? `<div class="c-confirm" role="group" aria-labelledby="pgc-confirm"><p id="pgc-confirm">${t.confirm(name)}</p>
        <div class="c-actions"><button type="button" class="c-btn" id="pgc-ask" data-act="keep">${t.keep(name)}</button><button type="button" class="c-btn c-btn-danger" data-act="delete">${t.remove(name)}</button></div></div>`
    : `<div class="c-actions"><button type="button" class="c-btn" data-act="reset">${t.reset(name)}</button><button type="button" class="c-btn c-btn-danger" id="pgc-ask" data-act="ask">${t.remove(name)}</button></div>`;
  return `<section class="c-panel" aria-labelledby="pgc-care"><h2 id="pgc-care">${t.careTitle}</h2><p class="c-soft">${t.careText}</p>${actions}</section>`;
}

function profilePage(t, view) {
  const { profile, state, draft, confirming, particles } = view;
  const creating = !profile || view.adding;
  // A guest who already saved every name can only pick one of them again.
  const full = !freeHandles(state).length && !profile;
  let lead = creating ? t.leadGuest : t.leadActive;
  if (full) lead = t.leadFull;
  const hero = `<header class="c-hero c-hero-slim">${grotto(particles)}
    <div class="c-hero-text">${heading(t, t.profileKind, t.profileTitle)}<p>${lead}</p></div></header>`;
  let card = guestBadge(t);
  if (!creating) card = badge(t, { ...identity(profile), shown: profile.shown }, false);
  else if (!full) card = badge(t, { name: HANDLES[draft.handle], avatar: draft.avatar }, true);
  const panels = creating
    ? `${state.profiles.length && !profile ? switcher(t, view) : ''}${full ? '' : createForm(t, view)}`
    : `${switcher(t, view)}
      <form class="c-panel" aria-labelledby="pgc-face"><fieldset><legend><h2 id="pgc-face">${t.avatar}</h2></legend>${avatarTiles(t, 'pgc-wear', profile.avatar)}</fieldset></form>
      <section class="c-panel" aria-labelledby="pgc-privacy"><h2 id="pgc-privacy">${t.privacy}</h2>
        <label class="c-switch"><input type="checkbox" role="switch" name="pgc-shown" aria-describedby="pgc-hint"${profile.shown ? ' checked' : ''}><span class="c-track"></span><span>${t.showName}</span></label>
        <p class="c-soft" id="pgc-hint">${t.showHint}</p>
        <h3>${t.seenTitle}</h3><p class="c-seen" data-part="seen">${seenBy(t, profile)}</p></section>
      ${care(t, HANDLES[profile.handle], confirming)}`;
  return { hero, body: `<div class="c-grid"><div class="c-badge" data-part="badge">${card}</div><div class="c-stack">${panels}</div></div>` };
}

export function mount(root, { lang, large = false, reduced = false, particles = true, section, pipPortrait, embedded = false } = {}) {
  store ??= openStore();
  const language = lang === 'fr' ? 'fr' : 'en';
  const t = COPY[language];
  const portrait = localPicture(pipPortrait);
  const target = section === 'profile' ? 'profile' : 'standings';
  const before = sessions.get(root);
  // A half-finished form carries over. A delete confirmation has to be asked for again.
  const ui = before?.section === target
    ? { ...before, confirming: false }
    : { section: target, adding: false, confirming: false, draft: null };
  sessions.set(root, ui);
  const box = document.createElement('div');
  box.className = cx('pg-club', large && 'is-large', reduced && 'is-still');
  box.lang = language;
  box.innerHTML = `<div class="c-wrap"><div class="c-top" data-part="top"></div>
    <p class="c-notice">${icon('info')}<span><strong>${t.notice}</strong> ${t.noticeMore}</span></p>
    <div data-part="hero"></div>
    <div class="c-say"><p class="c-toast" role="status" data-part="toast"></p></div>
    <div data-part="page"></div></div>`;
  const part = (name) => box.querySelector(`[data-part="${name}"]`);

  const view = () => {
    const { state } = store;
    // The draft always points at a name that is still free.
    const free = freeHandles(state);
    if (!ui.draft || !free.includes(ui.draft.handle)) ui.draft = { handle: free[0], avatar: ui.draft?.avatar ?? FIRST_AVATAR };
    return { ...ui, state, profile: activeProfile(state), particles, embedded };
  };
  const paint = (focus) => {
    const now = view();
    part('top').innerHTML = topBar(t, now);
    const { hero, body } = now.section === 'profile' ? profilePage(t, now) : standings(t, now);
    part('hero').innerHTML = hero;
    part('page').innerHTML = body;
    if (portrait) for (const spot of box.querySelectorAll('[data-pip]')) showPicture(spot, portrait);
    if (focus) box.querySelector(focus)?.focus();
  };

  // Feedback stays until the next action or edit, which would make it stale.
  const say = (text) => { part('toast').textContent = text; };

  const go = (next) => {
    if (next === ui.section) return;
    Object.assign(ui, { section: next, adding: false, confirming: false, draft: null });
    paint('h1');
    root.dispatchEvent(new CustomEvent('club-section', { bubbles: true, detail: { section: next } }));
  };

  const clicks = {
    go,
    add() { Object.assign(ui, { adding: true, confirming: false, draft: null }); paint('h1'); },
    cancel() { Object.assign(ui, { adding: false, draft: null }); paint('[data-act="add"]'); },
    switch(handle) {
      const wasGuest = !store.state.active;
      store.send({ type: 'switch', handle });
      ui.confirming = false;
      paint(wasGuest ? 'h1' : `[data-act="switch"][data-value="${handle}"]`);
      say(t.switched(activeName()));
    },
    guest() {
      store.send({ type: 'guest' });
      Object.assign(ui, { confirming: false, draft: null });
      paint('h1');
      say(t.nowGuest);
    },
    ask() { ui.confirming = true; paint('[data-act="keep"]'); },
    keep() { ui.confirming = false; paint('[data-act="ask"]'); },
    reset() { store.send({ type: 'reset' }); paint('h1'); say(t.wasReset(activeName())); },
    delete() {
      const name = activeName();
      store.send({ type: 'delete' });
      Object.assign(ui, { confirming: false, draft: null });
      paint('h1');
      say(t.removed(name));
    },
  };

  box.addEventListener('click', (event) => {
    const button = event.target.closest('[data-act]');
    if (!button) return;
    say('');
    clicks[button.dataset.act](button.dataset.value);
  });

  // Choices repaint only what depends on them, so the control being used keeps its focus.
  box.addEventListener('change', ({ target }) => {
    say('');
    if (target.name === 'pgc-handle') ui.draft.handle = target.value;
    else if (target.name === 'pgc-face') ui.draft.avatar = target.value;
    else if (target.name === 'pgc-wear') store.send({ type: 'avatar', avatar: target.value });
    else if (target.name === 'pgc-shown') store.send({ type: 'shown', shown: target.checked });
    const now = view();
    if (!now.profile || now.adding) {
      part('badge').innerHTML = badge(t, { name: HANDLES[now.draft.handle], avatar: now.draft.avatar }, true);
      return;
    }
    part('top').innerHTML = topBar(t, now);
    part('badge').innerHTML = badge(t, { ...identity(now.profile), shown: now.profile.shown }, false);
    part('seen').innerHTML = seenBy(t, now.profile);
    const mine = box.querySelector('.c-who[aria-current] .c-ava');
    if (mine) mine.outerHTML = avatar(now.profile.avatar);
  });

  box.addEventListener('submit', (event) => {
    event.preventDefault();
    const { profile, adding, draft } = view();
    if (profile && !adding) return;
    store.send({ type: 'create', ...draft });
    Object.assign(ui, { adding: false, draft: null });
    paint('h1');
    say(t.created(activeName()));
  });

  paint();
  root.replaceChildren(box);
}
