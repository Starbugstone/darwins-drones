const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

function gallery(hash = '', language) {
  const document = {};
  function element(localName = 'div') {
    return {
      localName, attrs: {}, events: {}, hidden: false,
      addEventListener(name, callback) { this.events[name] = callback; },
      setAttribute(key, value) { this.attrs[key] = value; },
      removeAttribute(key) { delete this.attrs[key]; },
      toggleAttribute(key, on) { this.attrs[key] = on; },
      focus() { document.activeElement = this; },
      closest(selector) {
        assert.equal(selector, '[hidden]');
        return this.hidden ? this : this.parentElement?.closest(selector);
      },
      scrollIntoView() {},
    };
  }
  const names = ['workshop', 'profile', 'replay'];
  const links = names.map(view => ({ ...element('a'), dataset: { view } }));
  const skip = element('a');
  const nav = { ...element('nav'), querySelectorAll: () => links };
  const buttons = { lang: element('button'), large: element('button'), reduced: element('button') };
  const settings = { ...element(), querySelector: selector => buttons[selector.split('"')[1]] };
  document.querySelector = selector => ({
    '.gallery-skip': skip, '.gallery-header nav': nav, '.gallery-settings': settings,
  })[selector];
  document.documentElement = element('html');
  const roots = {};
  document.getElementById = id => roots[id];
  const store = { persistent: false };
  let opens = 0;
  function module(name) {
    const actions = name === 'profile' ? {
      remember: { ...element('input'), parentElement: element('label') },
      save: element('button'), forget: element('button'),
    } : {};
    const root = roots[name] = {
      ...element(), ...actions, hidden: true, mounts: 0, refreshes: 0, pauses: 0,
      querySelector() { return this.heading; },
      querySelectorAll(selector) {
        const fields = this.input ? [this.input] : [];
        return selector.startsWith('h1') ? [this.heading, ...fields, ...Object.values(actions)] : fields;
      },
      contains(node) { return !!node && this.querySelectorAll('h1, input, button').includes(node); },
    };
    function render() {
      root.heading = element('h1');
      if (name !== 'replay') {
        root.persistent = store.persistent;
        root.input = {
          ...element('input'), value: '', setSelectionRange(start, end, direction) {
            this.selectionStart = start;
            this.selectionEnd = end;
            this.selectionDirection = direction;
          },
        };
      }
    }
    return {
      mount(target, ctx) {
        assert.equal(target, root);
        assert.equal(root.hidden, false);
        assert.equal(ctx.store, store);
        root.mounts++;
        root.ctx = ctx;
        render();
        return {
          refresh() { root.refreshes++; render(); root.afterRefresh?.(); },
          pause() { root.pauses++; root.playing = false; },
          destroy() { root.destroyed = true; },
        };
      },
    };
  }
  const window = { ...element(), scrollTo() {} };
  const motion = { ...element(), matches: false };
  const location = { hash };
  vm.runInNewContext(readFileSync(join(__dirname, 'shell.js'), 'utf8'), {
    window, document, location, navigator: { language }, matchMedia: () => motion,
    DDProfile: { ...module('profile'), openStore() { opens++; return store; } },
    DDWorkshop: module('workshop'), DDReplay: module('replay'),
  });
  function go(hash) {
    location.hash = hash;
    window.events.hashchange();
  }
  return { ...roots, store, go, links, motion, buttons, skip, document, window, opens: () => opens };
}

test('browser locale sets the initial language only', () => {
  for (const locale of ['fr', 'FR', 'fr-CA', 'FR-fr', 'fr_BE']) {
    const { document, workshop, buttons } = gallery('', locale);
    assert.equal(document.documentElement.lang, 'fr');
    assert.equal(document.title, 'Atelier · Darwin’s Drones');
    assert.equal(workshop.ctx.lang, 'fr');
    assert.equal(buttons.lang.textContent, 'English');
  }
  for (const locale of ['en-US', 'de-DE', 'frisian', undefined]) {
    assert.equal(gallery('', locale).workshop.ctx.lang, 'en');
  }
  const { buttons, go, profile, document } = gallery('#profile', 'fr-FR');
  buttons.large.events.click();
  buttons.reduced.events.click();
  buttons.lang.events.click();
  go('#workshop');
  go('#profile');
  assert.equal(document.title, 'Profile · Darwin’s Drones');
  assert.equal(profile.ctx.large, true);
  assert.equal(profile.ctx.reduced, true);
});

test('Workshop follows Remember and Forget on return without losing either draft', () => {
  const { workshop, profile, store, go, buttons, document } = gallery();
  workshop.input.value = 'Pipette';
  workshop.input.setSelectionRange(1, 5, 'backward');
  for (const remember of [true, false]) {
    go('#profile');
    store.persistent = remember;
    profile.input.value = 'Étoile';
    go('#workshop');
    assert.equal(workshop.persistent, remember);
    assert.equal(document.activeElement, workshop.heading);
    buttons.lang.events.click();
    assert.equal(workshop.input.value, 'Pipette');
    assert.equal(workshop.input.selectionDirection, 'backward');
    assert.equal(profile.input.value, 'Étoile');
  }
  assert.equal(workshop.mounts, 1);
});

test('profile storage changes, clear and page restore recheck only the visible editor', () => {
  const { workshop, profile, store, window, go, document } = gallery();
  store.persistent = true;
  go('#profile');
  profile.input.value = 'Draft';
  profile.input.focus();
  store.persistent = false;
  window.events.storage({ key: 'other' });
  assert.equal(profile.refreshes, 0);
  window.events.storage({ key: 'darwins-drones.profile.v1' });
  assert.equal(profile.persistent, false);
  assert.equal(document.activeElement, profile.input);
  assert.equal(profile.input.value, 'Draft');
  assert.equal(workshop.refreshes, 0);
  store.persistent = true;
  go('#workshop');
  assert.equal(workshop.persistent, true);
  store.persistent = false;
  window.events.storage({ key: null });
  assert.equal(workshop.persistent, false);
  window.events.pageshow({ persisted: true });
  assert.equal(workshop.refreshes, 3);
});

test('a storage conflict preserves Profile’s chosen focus and the nickname selection', () => {
  for (const [locale, from, to] of [['en', 'forget', 'input'], ['fr', 'remember', 'save']]) {
    const { profile, document, window } = gallery('#profile', locale);
    profile.input.value = 'Étoile';
    profile.input.setSelectionRange(1, 4, 'backward');
    profile[from].focus();
    profile.afterRefresh = () => {
      profile[to].focus();
      profile.forget.hidden = true;
      profile.remember.parentElement.hidden = true;
    };
    window.events.storage({ key: 'darwins-drones.profile.v1' });
    assert.equal(document.activeElement, profile[to]);
    const { value, selectionStart, selectionEnd, selectionDirection } = profile.input;
    assert.deepEqual([value, selectionStart, selectionEnd, selectionDirection], ['Étoile', 1, 4, 'backward']);
  }
});

test('a control hidden without a focus transfer falls back to the panel heading', () => {
  const { profile, document, window } = gallery('#profile');
  profile.remember.focus();
  profile.afterRefresh = () => { profile.remember.parentElement.hidden = true; };
  window.events.storage({ key: null });
  assert.equal(document.activeElement, profile.heading);
});

test('Replay refreshes for display changes only and stays paused on return', () => {
  const { replay, buttons, go, window } = gallery('#replay');
  replay.playing = true;
  window.events.storage({ key: 'darwins-drones.profile.v1' });
  assert.equal(replay.refreshes, 0);
  buttons.lang.events.click();
  buttons.large.events.click();
  assert.equal(replay.playing, true);
  go('#workshop');
  go('#replay');
  assert.equal(replay.playing, false);
  assert.equal(replay.pauses, 1);
  assert.equal(replay.refreshes, 2);
  assert.equal(replay.mounts, 1);
});

test('Workshop first, one shared store, replay paused, profile refreshed on return', () => {
  const { workshop, profile, replay, go, links, skip, document, window, opens } = gallery();
  assert.equal(workshop.mounts, 1);
  assert.equal(profile.mounts + replay.mounts, 0);
  assert.equal(document.activeElement, undefined);
  skip.events.click({ preventDefault() {} });
  assert.equal(document.activeElement, workshop.heading);
  go('#profile');
  go('#replay');
  assert.equal(document.activeElement, replay.heading);
  go('');
  assert.equal(replay.pauses, 1);
  assert.equal(replay.hidden, true);
  assert.equal(workshop.mounts, 1);
  go('#profile');
  assert.equal(profile.mounts, 1);
  assert.equal(profile.refreshes, 1);
  assert.equal(workshop.hidden, true);
  assert.equal(profile.hidden, false);
  assert.equal(profile.ctx, workshop.ctx);
  assert.equal(replay.ctx, workshop.ctx);
  assert.equal(opens(), 1);
  assert.deepEqual(links.map(link => link.attrs['aria-current']), [undefined, 'page', undefined]);
  window.events.pagehide({ persisted: false });
  assert.ok([workshop, profile, replay].every(root => root.destroyed));
});

test('settings refresh every visited panel and retain the draft, selection and focus', () => {
  const { document, go, buttons, profile, workshop, motion, links } = gallery('#profile');
  assert.equal(profile.mounts, 1);
  go('#workshop');
  go('#profile');
  profile.input.value = 'Étoile';
  profile.input.setSelectionRange(1, 4);
  profile.input.focus();
  motion.matches = true;
  motion.events.change();
  assert.equal(document.activeElement, profile.input);
  assert.equal(profile.input.value, 'Étoile');
  assert.deepEqual([profile.input.selectionStart, profile.input.selectionEnd], [1, 4]);
  assert.equal(buttons.reduced.attrs['aria-disabled'], 'true');
  buttons.reduced.events.click();
  assert.equal(profile.ctx.reduced, true);
  motion.matches = false;
  motion.events.change();
  assert.equal(profile.ctx.reduced, false);
  buttons.lang.focus();
  buttons.lang.events.click();
  assert.equal(document.activeElement, buttons.lang);
  assert.equal(document.documentElement.lang, 'fr');
  assert.equal(document.title, 'Profil · Darwin’s Drones');
  assert.deepEqual(links.map(link => link.textContent), ['Atelier', 'Profil', 'Rediffusion']);
  buttons.large.events.click();
  buttons.reduced.events.click();
  assert.equal(profile.ctx.large, true);
  assert.equal(workshop.ctx.reduced, true);
  assert.equal(workshop.refreshes, 5);
  assert.equal(profile.input.value, 'Étoile');
  buttons.lang.events.click();
  assert.equal(document.documentElement.lang, 'en');
});
