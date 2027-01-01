"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const test = require("node:test");
const { runInNewContext } = require("node:vm");
require("../workshop-preview/colours.js");
require("./profile.js");

const KEY = "darwins-drones.profile.v1";
const guest = { alias: "", look: null, persistent: false };
const look = { name: "Pip", palette: "lagoon", accessory: "bow", expression: "wink" };
const saved = { version: 1, alias: "Étoile", look };
const memory = { ok: true, persistent: false };
const stored = { ok: true, persistent: true };
const failed = { ok: false, persistent: false };

// Exercise the standalone settings script without opening browser storage.
function standalone(language) {
  const html = readFileSync(require.resolve("./index.html"), "utf8");
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const labels = { language: {}, large: {}, reduced: {} };
  const lang = {};
  const reduced = Object.assign(new EventTarget(), {
    nextElementSibling: labels.reduced,
    setAttribute(key, value) { this[key] = value; }
  });
  const motion = Object.assign(new EventTarget(), { matches: true });
  const form = {
    elements: { lang, reduced, large: { checked: false } },
    setAttribute() {},
    addEventListener(type, handler) { this[type] = handler; }
  };
  const header = { classList: { toggle() {} }, querySelector: () => form };
  const document = {
    documentElement: {}, getElementById: id => labels[id],
    querySelector: selector => selector === "header" ? header : {}
  };
  const view = {};
  runInNewContext(script, {
    navigator: { language }, document, window: new EventTarget(), matchMedia: () => motion,
    DDProfile: {
      openStore() { return {}; },
      mount(root, ctx) {
        function refresh() { Object.assign(view, ctx); }
        refresh();
        return { refresh };
      }
    }
  });
  function device(matches) {
    motion.matches = matches;
    motion.dispatchEvent(new Event("change"));
  }
  return { view, labels, lang, reduced, form, device };
}

test("standalone selects French by primary language and uses the shared larger text labels", () => {
  for (const [locale, expected] of [["fr", "fr"], ["FR-ca", "fr"], ["frr", "en"], ["en-US", "en"]]) {
    const { view, labels } = standalone(locale);
    assert.equal(view.lang, expected, locale);
    assert.equal(labels.large.textContent, expected === "fr" ? "Texte agrandi" : "Larger text");
  }
});

test("standalone locks device motion reduction and restores the manual preference on release", () => {
  const { view, labels, lang, reduced, form, device } = standalone("fr");
  assert.equal(view.reduced, true);
  assert.equal(reduced.checked, true);
  assert.equal(reduced["aria-disabled"], "true");
  assert.equal(labels.reduced.textContent, "Animations réduites par l’appareil");
  assert.equal(reduced.dispatchEvent(new Event("click", { cancelable: true })), false);
  lang.value = "en";
  form.change({ target: lang });
  assert.equal(labels.reduced.textContent, "Motion reduced by device");
  device(false);
  assert.equal(view.reduced, false);
  assert.equal(reduced.checked, false);
  assert.equal(reduced["aria-disabled"], "false");
  assert.equal(reduced.dispatchEvent(new Event("click", { cancelable: true })), true);
  for (const manual of [true, false]) {
    reduced.checked = manual;
    form.change({ target: reduced });
    device(true);
    assert.equal(view.reduced, true);
    assert.equal(reduced.checked, true);
    device(false);
    assert.equal(view.reduced, manual);
    assert.equal(reduced.checked, manual);
  }
});

// No real browser data. Fail the test even if the store catches an unexpected access.
function fixture(t, raw = null) {
  const values = new Map([["other-key", "unrelated"]]);
  if (raw !== null) values.set(KEY, raw);
  const calls = [];
  const storage = {
    getItem(key) { calls.push(["get", key]); return values.get(key) ?? null; },
    setItem(key, value) { calls.push(["set", key]); values.set(key, value); },
    removeItem(key) { calls.push(["remove", key]); values.delete(key); }
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
    assert.ok(calls.every(([, key]) => key === KEY));
    assert.equal(values.get("other-key"), "unrelated");
  });
  return { values, calls, storage };
}

function denied() { throw new Error("storage denied"); }
const { openStore } = DDProfile;

test("the optional scarf and pin survive a v1 round trip without storing a bot or accepting getters", t => {
  fixture(t, JSON.stringify(saved));
  const profile = openStore();
  const next = { ...look, accessory: "sprout", expression: "grin", scarf: "clover", badge: "gem" };
  assert.deepEqual(profile.saveLook(next), stored);
  assert.deepEqual(openStore().read().look, next);
  for (const extra of [{ chassis: "racer" }, { scarf: "" }, { badge: "<img>" }]) {
    assert.equal(profile.saveLook({ ...next, ...extra }).ok, false);
  }
  assert.equal(profile.saveLook({ ...next, get badge() { throw new Error("read"); } }).ok, false);
  assert.deepEqual(openStore().read().look, next);
});

test("fresh guests are anonymous, with no writes until explicit consent", t => {
  const { calls } = fixture(t);
  const profile = openStore();
  assert.deepEqual(profile.read(), guest);
  assert.deepEqual(profile.saveAlias("Lune", "true"), memory);
  assert.deepEqual(profile.saveLook(look), memory);
  assert.deepEqual(profile.read(), { alias: "Lune", look, persistent: false });
  assert.deepEqual(openStore().read(), guest);
  assert.deepEqual(calls, [["get", KEY], ["get", KEY]]);
});

test("consent saves just the version, normalized nickname and current look across reloads", t => {
  const { values } = fixture(t);
  const profile = openStore();
  profile.saveLook(look);
  assert.deepEqual(profile.saveAlias("  E\u0301toile  ", true), stored);
  assert.deepEqual(JSON.parse(values.get(KEY)), saved);
  const next = openStore();
  assert.deepEqual(next.read(), { alias: saved.alias, look, persistent: true });
  const changed = { ...look, palette: "orchid", expression: "wow", accessory: "crown" };
  assert.deepEqual(next.saveLook(changed), stored);
  assert.deepEqual(openStore().read(), { alias: saved.alias, look: changed, persistent: true });
  assert.deepEqual(next.saveAlias(""), stored);
  assert.deepEqual(openStore().read(), { alias: "", look: changed, persistent: true });
});

test("alias accepts 24 normalized Unicode code points and refuses controls or bad input", t => {
  fixture(t);
  const profile = openStore();
  const valid = "🐝".repeat(23) + "é";
  assert.deepEqual(profile.saveAlias("🐝".repeat(23) + "e\u0301", true), stored);
  for (const bad of [valid + "!", "    ", null, 2, {}, [], "a\u0000", "\tPip", "a\r", "x\u0085", "\uD800",
    "a\u2028", "\u061cx", "x\u200e", "\u200f", "\u202d", "x\u202e", "\u2066", "\u2069"]) {
    assert.deepEqual(profile.saveAlias(bad), { ok: false, persistent: true });
    assert.equal(profile.read().alias, valid);
  }
  assert.equal(openStore().read().alias, valid);
  assert.deepEqual(profile.saveAlias("<b>Jo</b>"), stored);
  assert.equal(profile.read().alias, "<b>Jo</b>");
  assert.deepEqual(profile.saveAlias("👩\u200D🎨"), stored);
  assert.equal(openStore().read().alias, "👩\u200D🎨");
});

test("Zoé can save and reload Étoile independently of her guest nickname", t => {
  fixture(t);
  const profile = openStore();
  const character = { name: "Étoile", palette: "lagoon", accessory: "beret", expression: "wink" };
  assert.deepEqual(profile.saveAlias("Zoé", true), stored);
  assert.deepEqual(profile.saveLook(character), stored);
  const next = openStore();
  assert.deepEqual(next.read(), { alias: "Zoé", look: character, persistent: true });
  assert.deepEqual(next.saveAlias(""), stored);
  assert.deepEqual(openStore().read(), { alias: "", look: character, persistent: true });
});

test("character names trim and normalize before counting without changing the caller", t => {
  fixture(t);
  const profile = openStore();
  const input = Object.freeze({ ...look, name: "  " + "🐝".repeat(23) + "e\u0301  " });
  assert.deepEqual(profile.saveLook(input), memory);
  assert.equal(profile.read().look.name, "🐝".repeat(23) + "é");
  assert.deepEqual(openStore().read(), guest);
  assert.deepEqual(profile.saveAlias("Zoé", true), stored);
  assert.deepEqual(openStore().read(), profile.read());
  for (const name of ["É", "W".repeat(24), "<b>Étoile</b>"]) {
    assert.deepEqual(profile.saveLook({ ...look, name }), stored);
    assert.equal(openStore().read().look.name, name);
  }
});

// Simulate the form handlers without browser layout or native keyboard events.
function mountProfile(t, store) {
  const nodes = new Map();
  function node(selector) {
    if (!nodes.has(selector)) nodes.set(selector, {
      classList: { toggle() {} }, dataset: {}, style: { setProperty(key, value) { this[key] = value; } }, listeners: {},
      addEventListener(type, listener) { this.listeners[type] = listener; },
      focus() { document.activeElement = this; }
    });
    return nodes.get(selector);
  }
  const attributes = new Map();
  const alias = Object.assign(node("alias"), {
    hasAttribute: key => attributes.has(key),
    setAttribute: (key, value) => attributes.set(key, value),
    removeAttribute: key => attributes.delete(key)
  });
  const remember = node("remember");
  remember.parentElement = {};
  const forget = node("[data-action=forget-profile]");
  const cancel = node("[data-action=keep-profile]");
  // As in a browser: only a dialog that is still modal gives the focus back.
  const question = Object.assign(node("dialog"), {
    open: false, modal: false,
    showModal() { this.open = this.modal = true; cancel.focus(); },
    close() {
      const { modal } = this;
      this.open = this.modal = false;
      if (modal) forget.focus();
    },
    matches(selector) { assert.equal(selector, ":modal"); return this.modal; }
  });
  node("form").elements = { alias, remember };
  const words = ["ask", "loss", "cancel", "confirm"].map(copy => Object.assign(node("copy " + copy), { dataset: { copy } }));
  const panel = { ...node("panel"), querySelector: node, querySelectorAll: () => words };
  globalThis.document = { createElement: () => panel };
  globalThis.DDLook = { render: look => `<span>${look.name}</span>` };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.DDLook;
  });
  const ctx = { store, lang: "en", large: true, reduced: true };
  const view = DDProfile.mount({ replaceChildren() {} }, ctx);
  const submit = () => node("form").listeners.submit({ preventDefault() {} });
  const asked = () => words.map(({ textContent }) => textContent);
  return { node, alias, remember, ctx, view, submit, forget, cancel, question, asked };
}

test("the summary keeps the full 24-character label separate from the nickname and portrait HTML", t => {
  fixture(t);
  const store = openStore();
  store.saveAlias("Zoé", true);
  const { node, view } = mountProfile(t, store);
  assert.equal(node(".dp-caption bdi").textContent, "Pip");
  for (const name of ["Étoile", "W".repeat(24), "<b>Étoile</b>"]) {
    store.saveLook({ ...look, name });
    view.refresh();
    assert.equal(node(".dp-id bdi").textContent, "Zoé");
    assert.equal(node(".dp-caption bdi").textContent, name);
    assert.equal(node(".dp-portrait").innerHTML.includes(name), false);
  }
});

test("a returning guest must opt in again after a failed write, including a failed retry", t => {
  const { storage, values } = fixture(t, JSON.stringify(saved));
  const store = openStore();
  const { node, alias, remember, ctx, view, submit } = mountProfile(t, store);
  const write = storage.setItem;
  storage.setItem = denied;
  alias.value = "Zoé";
  submit();
  assert.equal(remember.parentElement.hidden, false);
  assert.equal(remember.checked, false);
  const status = node("[role=status]");
  assert.match(status.textContent, /^Couldn’t confirm the save\..*Remember me in this browser.*Save profile/);
  ctx.lang = "fr";
  view.refresh();
  assert.match(status.textContent, /^Enregistrement non confirmé\..*Mémoriser mon profil dans ce navigateur.*Enregistrer le profil/);

  remember.focus();
  remember.checked = true;
  submit();
  assert.equal(document.activeElement, remember);
  assert.equal(remember.checked, false);
  storage.setItem = write;
  const next = { ...look, name: "Nimbus" };
  assert.deepEqual(store.saveLook(next), memory);
  submit();
  assert.equal(values.get(KEY), JSON.stringify(saved));
  assert.equal(store.read().persistent, false);

  remember.checked = true;
  submit();
  assert.equal(remember.parentElement.hidden, true);
  assert.equal(document.activeElement, node("[data-action=save-profile]"));
  assert.equal(store.status().warning, "");
  assert.deepEqual(openStore().read(), { alias: "Zoé", look: next, persistent: true });
  assert.deepEqual(store.saveLook(look), stored);
  assert.deepEqual(openStore().read().look, look);
});

test("hiding Remember leaves focus alone when the nickname field has focus", t => {
  fixture(t);
  const { alias, remember, submit } = mountProfile(t, openStore());
  remember.checked = true;
  alias.focus();
  submit();
  assert.equal(remember.parentElement.hidden, true);
  assert.equal(document.activeElement, alias);
});

for (const control of ["Forget", "Remember"]) {
  test("a conflict moves focus before hiding " + control + " and preserves the draft", t => {
    const { values } = fixture(t, control === "Forget" ? JSON.stringify(saved) : null);
    const store = openStore();
    const { node, alias, remember, ctx, view, submit } = mountProfile(t, store);
    const forget = node("[data-action=forget-profile]");
    const focused = control === "Forget" ? forget : remember;
    const container = focused === forget ? forget : remember.parentElement;
    const destination = focused === forget ? alias : node("[data-action=save-profile]");
    const focus = destination.focus.bind(destination);
    destination.focus = () => {
      assert.equal(container.hidden, false);
      focus();
    };
    alias.value = "  Zoé  ";
    focused.focus();
    if (focused === remember) remember.checked = true;
    const other = JSON.stringify({ ...saved, alias: "Lune" });
    values.set(KEY, other);
    view.refresh();
    assert.equal(document.activeElement, destination);
    assert.equal(forget.hidden, true);
    assert.equal(remember.parentElement.hidden, true);
    assert.equal(remember.checked, false);
    const status = node("[role=status]");
    assert.match(status.textContent, /another tab.*Reloading discards unsaved edits in this tab.*latest saved copy/);
    ctx.lang = "fr";
    view.refresh();
    assert.match(status.textContent, /autre onglet.*Recharger la page efface les modifications non enregistrées de cet onglet.*dernière copie enregistrée/);
    assert.equal(alias.value, "  Zoé  ");
    submit();
    assert.equal(store.read().alias, "Zoé");
    assert.deepEqual(store.forget(), failed);
    assert.equal(values.get(KEY), other);
  });
}

test("storage access warnings explain the cost of reloading in both languages", t => {
  fixture(t).storage.getItem = denied;
  const { node, ctx, view } = mountProfile(t, openStore());
  const status = node("[role=status]");
  assert.match(status.textContent, /Reloading discards unsaved edits in this tab/);
  ctx.lang = "fr";
  view.refresh();
  assert.match(status.textContent, /rechargez la page, vous perdrez les modifications non enregistrées de cet onglet/);
});

test("keyboard focus reveals the entire Remember label without animation or moving focus", t => {
  fixture(t);
  const { node, remember } = mountProfile(t, openStore());
  const focusIn = node("form").listeners.focusin;
  const calls = [];
  remember.parentElement.scrollIntoView = options => calls.push(options);
  remember.focus();
  remember.matches = selector => selector === ":focus-visible";
  focusIn({ target: remember });
  assert.deepEqual(calls, [{ block: "nearest", inline: "nearest", behavior: "instant" }]);
  assert.equal(document.activeElement, remember);
  remember.matches = () => false;
  focusIn({ target: remember });
  assert.equal(calls.length, 1);
});

test("spaces-only guidance explains anonymity in both languages and wow displays as Surprise", t => {
  fixture(t);
  const store = openStore();
  store.saveLook({ ...look, expression: "wow" });
  const { node, alias, ctx, view, submit } = mountProfile(t, store);
  alias.value = "   ";
  submit();
  assert.match(node(".dp-error").textContent, /empty to stay anonymous/);
  assert.equal(node(".dp-expression").textContent, "Surprise");
  ctx.lang = "fr";
  view.refresh();
  assert.match(node(".dp-error").textContent, /vide pour rester anonyme/);
  assert.equal(node(".dp-expression").textContent, "Surprise");
});

test("invalid character names fail on save and reload without overwriting storage", t => {
  const { values } = fixture(t, JSON.stringify(saved));
  const profile = openStore();
  for (const name of ["", "   ", null, 2, [], {}, "🐝".repeat(25), "Pip\n", "\tPip", "a\u0000",
    "x\u0085", "\uD800", "a\u2028", "a\u2029", "\u061cx", "x\u200e", "x\u202e", "\u2066x",
    "\uFEFFPip", "Pi\u00ADp", "P\u200Bip", "P\u200Dip", "P\u2060ip", "P\u{E0001}ip"]) {
    assert.deepEqual(profile.saveLook({ ...look, name }), { ok: false, persistent: true });
    assert.deepEqual(profile.read(), { alias: saved.alias, look, persistent: true });
    assert.equal(values.get(KEY), JSON.stringify(saved));
    const raw = JSON.stringify({ ...saved, look: { ...look, name } });
    values.set(KEY, raw);
    assert.deepEqual(openStore().read(), guest);
    assert.equal(values.get(KEY), raw);
    values.set(KEY, JSON.stringify(saved));
  }
});

test("the profile remembers every paint and scarf independently and names them in both languages", t => {
  fixture(t, JSON.stringify(saved));
  const store = openStore();
  const { node, ctx, view } = mountProfile(t, store);
  const swatches = new Set();
  for (const palette of DDColours.palette) {
    for (const scarf of DDColours.scarf) {
      const current = { ...look, palette, scarf, badge: "gem" };
      assert.deepEqual(store.saveLook(current), stored);
      assert.deepEqual(openStore().read().look, current);
      for (const lang of ["en", "fr"]) {
        ctx.lang = lang;
        view.refresh();
        assert.equal(node("section").dataset.palette, palette);
        assert.equal(node(".dp-palette").textContent, DDColours[lang][palette]);
        assert.equal(node(".dp-scarf").textContent, DDColours[lang][scarf]);
        swatches.add(node("section").style["--dp-base"]);
      }
    }
  }
  assert.equal(swatches.size, 16);
});

test("the guest profile shows starters while alias edits and refreshes preserve opaque choices", t => {
  fixture(t);
  const store = openStore();
  const raw = { ...look, palette: "aurora-2", accessory: "scarf" };
  assert.deepEqual(store.saveLook(raw), memory);
  assert.deepEqual(store.saveAlias("Lune", true), stored);
  const { node, ctx, view } = mountProfile(t, store);
  assert.equal(node("section").dataset.palette, "sunrise");
  assert.equal(node(".dp-expression").textContent, "Wink");
  assert.equal(node(".dp-accessory").textContent, "None");
  ctx.shownLook = saved => ({ ...saved, palette: "sunrise" });
  view.refresh();
  assert.equal(node(".dp-accessory").textContent, "Blue striped scarf");
  ctx.lang = "fr";
  view.refresh();
  assert.equal(node(".dp-accessory").textContent, "Écharpe bleue rayée");
  delete ctx.shownLook;
  view.refresh();
  assert.equal(node(".dp-accessory").textContent, "Aucun");
  assert.deepEqual(store.saveAlias("Nova"), stored);
  assert.deepEqual(openStore().read(), { alias: "Nova", look: raw, persistent: true });
  const future = { ...raw, expression: "x".repeat(40), accessory: "constructor" };
  assert.deepEqual(store.saveLook(future), stored);
  view.refresh();
  assert.equal(node(".dp-expression").textContent, "Sourire");
  assert.equal(node(".dp-accessory").textContent, "Aucun");
  assert.deepEqual(openStore().read().look, future);
});

test("only exact looks are accepted and callers never hold a reference to the stored look", t => {
  fixture(t);
  const profile = openStore();
  const next = { ...look };
  profile.saveAlias("Étoile", true);
  profile.saveLook(next);
  next.name = "Changed";
  profile.read().look.palette = "Changed";
  for (const invalid of [null, 4, [], {}, { ...look, palette: "Lime" },
    { ...look, accessory: "cap!" }, { ...look, expression: "grin\n" }, { ...look, extra: true },
    ...["", "é", "2scarf", "-cap", "a".repeat(41), "accessory:scarf", "a b"].map(accessory => ({ ...look, accessory })),
    { ...look, palette: ["mint"] }, { ...look, [Symbol()]: true }, { name: "Pip", palette: "sunrise" },
    { ...look, get palette() { throw new Error("not a data field"); } }]) {
    assert.deepEqual(profile.saveLook(invalid), { ok: false, persistent: true });
  }
  assert.deepEqual(profile.read(), { alias: "Étoile", look, persistent: true });
  assert.deepEqual(openStore().read(), profile.read());
});

test("invalid or unknown records stay intact until explicitly forgotten", t => {
  const { values } = fixture(t);
  for (const raw of ["", "broken", "x".repeat(1025), "null", "[]", ...[
    { ...saved, version: 2 }, { ...saved, version: "1" }, { ...saved, extra: true },
    { ...saved, alias: null }, { ...saved, alias: " Tabs " }, { ...saved, alias: "e\u0301" },
    { ...saved, alias: "\u202e" }, { ...saved, alias: "a".repeat(25) },
    { ...saved, look: { ...look, name: "  Pip" } }, { ...saved, look: { ...look, name: "E\u0301toile" } },
    { ...saved, look: { ...look, extra: 0 } }, { ...saved, look: { ...look, accessory: "hat!" } },
    { version: 1, alias: "" }
  ].map(row => JSON.stringify(row))]) {
    values.set(KEY, raw);
    const profile = openStore();
    assert.deepEqual(profile.read(), guest);
    assert.equal(profile.status().warning, "invalid");
    assert.deepEqual(profile.saveLook(look), memory);
    assert.deepEqual(profile.saveAlias("Lune", true), failed);
    assert.equal(values.get(KEY), raw);
    assert.deepEqual(profile.forget(), memory);
    assert.equal(values.has(KEY), false);
    assert.deepEqual(profile.saveAlias("Lune", true), stored);
  }
});

test("storage access or initial read denied still allows in-memory edits", t => {
  const { values, storage } = fixture(t);
  storage.getItem = denied;
  const deniedRead = openStore();
  Object.defineProperty(globalThis, "localStorage", { get: denied, configurable: true });
  for (const profile of [deniedRead, openStore()]) {
    assert.deepEqual(profile.read(), guest);
    assert.equal(profile.status().warning, "unavailable");
    assert.deepEqual(profile.saveAlias("Lune", true), failed);
    assert.deepEqual(profile.saveLook(look), memory);
    assert.deepEqual(profile.read(), { alias: "Lune", look, persistent: false });
    assert.deepEqual(profile.forget(), failed);
  }
  assert.equal(values.has(KEY), false);
});

test("a failed nickname save keeps the nickname in memory without enabling automatic saving", t => {
  const { values, storage } = fixture(t);
  const profile = openStore();
  const write = storage.setItem;
  storage.setItem = denied;
  assert.deepEqual(profile.saveAlias("Lune", true), failed);
  assert.equal(profile.read().alias, "Lune");
  assert.equal(profile.status().warning, "writeFailed");
  storage.setItem = write;
  assert.deepEqual(profile.saveLook(look), memory);
  assert.equal(values.has(KEY), false);
  assert.deepEqual(profile.saveAlias("Lune", true), stored);
  assert.deepEqual(openStore().read(), { alias: "Lune", look, persistent: true });
});

for (const failure of ["denied", "silent", "stale"]) {
  test("a " + failure + " write leaves the Workshop draft out of the profile until explicit Apply", t => {
    const { values, storage } = fixture(t);
    const profile = openStore();
    const accepted = { ...look, name: "Étoile" };
    const draft = { ...look, name: "Nimbus", palette: "mint", accessory: "beret" };
    assert.deepEqual(profile.saveAlias("Zoé", true), stored);
    assert.deepEqual(profile.saveLook(accepted), stored);
    const write = storage.setItem;
    if (failure === "denied") storage.setItem = denied;
    if (failure === "silent") storage.setItem = () => {};
    if (failure === "stale") openStore().saveLook({ ...look, name: "Lune" });
    const before = values.get(KEY);

    assert.deepEqual(profile.saveLook(draft), failed);
    assert.deepEqual(profile.read(), { alias: "Zoé", look: accepted, persistent: false });
    const warning = failure === "stale" ? "changed" : "writeFailed";
    assert.deepEqual(profile.status(), { warning, canForget: failure !== "stale" });
    assert.equal(values.get(KEY), before);

    storage.setItem = write;
    assert.deepEqual(profile.saveLook(draft), memory);
    assert.deepEqual(profile.read(), { alias: "Zoé", look: draft, persistent: false });
    assert.equal(profile.status().warning, warning);
    assert.equal(values.get(KEY), before);
    assert.equal(openStore().read().look.name, failure === "stale" ? "Lune" : "Étoile");
  });
}

for (const failure of ["throwing", "silent"]) {
  test(failure + " removal stops writes immediately and allows a safe retry", t => {
    const raw = JSON.stringify(saved);
    const { storage, values, calls } = fixture(t, raw);
    const profile = openStore();
    const remove = storage.removeItem;
    storage.removeItem = failure === "throwing" ? denied : () => {};
    assert.deepEqual(profile.forget(), failed);
    assert.deepEqual(profile.status(), { warning: "removeFailed", canForget: true });
    const next = { ...look, name: "Nimbus" };
    assert.deepEqual(profile.saveAlias("Lune"), memory);
    assert.deepEqual(profile.saveLook(next), memory);
    assert.deepEqual(profile.read(), { alias: "Lune", look: next, persistent: false });
    assert.equal(profile.status().warning, "removeFailed");
    assert.equal(calls.some(([operation]) => operation === "set"), false);
    assert.equal(values.get(KEY), raw);

    storage.removeItem = remove;
    assert.deepEqual(profile.forget(), memory);
    assert.equal(values.has(KEY), false);
    assert.deepEqual(profile.status(), { warning: "", canForget: false });
    assert.deepEqual(profile.read(), { alias: "Lune", look: next, persistent: false });
    assert.deepEqual(profile.saveAlias("Zoé"), memory);
    assert.deepEqual(openStore().read(), guest);
    assert.deepEqual(profile.saveAlias("Zoé", true), stored);
    assert.deepEqual(openStore().read(), { alias: "Zoé", look: next, persistent: true });
  });
}

test("Forget asks in the player's language and says what stays, with Cancel first", t => {
  const { values } = fixture(t, JSON.stringify(saved));
  const { cancel, forget, question, ctx, view, asked } = mountProfile(t, openStore());
  assert.deepEqual(asked(), ["Forget saved profile?",
    "Your nickname, character name and look will be removed from this browser. They’ll stay in this tab until you reload or close it.",
    "Cancel", "Forget profile"]);
  forget.listeners.click();
  assert.equal(question.modal, true);
  assert.equal(document.activeElement, cancel);
  // Changing the language keeps the question open.
  ctx.lang = "fr";
  view.refresh();
  assert.equal(question.modal, true);
  assert.deepEqual(asked(), ["Oublier le profil enregistré ?",
    "Votre pseudo, le nom et le style de votre personnage seront supprimés de ce navigateur. Ils resteront dans cet onglet jusqu’à sa fermeture ou au rechargement de la page.",
    "Annuler", "Oublier le profil"]);
  cancel.listeners.click();
  assert.equal(question.open, false);
  assert.equal(document.activeElement, forget);
  assert.equal(values.get(KEY), JSON.stringify(saved));
});

test("the question closes, and nothing is removed, once its page is left or another tab changes the profile", t => {
  const { values } = fixture(t, JSON.stringify(saved));
  const { alias, forget, question, view } = mountProfile(t, openStore());
  forget.listeners.click();
  // Back takes the page out of the document. The browser leaves the dialog open there, but no longer modal.
  question.modal = false;
  view.refresh();
  assert.equal(question.open, false);
  assert.equal(values.get(KEY), JSON.stringify(saved));

  forget.listeners.click();
  const newer = JSON.stringify({ ...saved, alias: "Lune" });
  values.set(KEY, newer);
  view.refresh();
  assert.equal(question.open, false);
  assert.equal(forget.hidden, true);
  assert.equal(document.activeElement, alias);
  assert.equal(values.get(KEY), newer);
});

test("only confirmation stops automatic saves and failed removal explains how to retry", t => {
  const { storage, values } = fixture(t, JSON.stringify(saved));
  const store = openStore();
  const { node, alias, remember, ctx, view, submit, forget, cancel, question } = mountProfile(t, store);
  const status = node("[role=status]");
  alias.value = "Zoé";
  forget.listeners.click();
  cancel.listeners.click();
  assert.equal(store.read().persistent, true);

  storage.removeItem = denied;
  forget.listeners.click();
  assert.equal(store.read().persistent, true);
  node("[data-action=confirm-forget]").listeners.click();
  assert.equal(question.open, false);
  assert.equal(document.activeElement, forget);
  assert.equal(forget.hidden, false);
  assert.equal(remember.parentElement.hidden, false);
  assert.equal(remember.checked, false);
  assert.equal(alias.value, "Zoé");
  assert.match(status.textContent, /Automatic saving is off.*Forget saved profile/);
  ctx.lang = "fr";
  view.refresh();
  assert.match(status.textContent, /automatique est désactivé.*Oublier le profil enregistré/);
  submit();
  assert.equal(values.get(KEY), JSON.stringify(saved));
  remember.checked = true;
  submit();
  assert.deepEqual(openStore().read(), { alias: "Zoé", look, persistent: true });
  assert.equal(store.status().warning, "");
});

test("readback catches a silent write failure", t => {
  const { storage } = fixture(t);
  storage.setItem = () => {};
  const memoryProfile = openStore();
  assert.deepEqual(memoryProfile.saveAlias("Lune", true), failed);
  assert.equal(memoryProfile.status().warning, "writeFailed");
});

test("a failed removal never authorizes replacing an unreadable copy", t => {
  const { storage, values } = fixture(t, "unreadable");
  const profile = openStore();
  storage.removeItem = denied;
  assert.deepEqual(profile.forget(), failed);
  assert.equal(profile.status().warning, "removeFailed");
  assert.deepEqual(profile.saveAlias("Lune", true), failed);
  assert.equal(values.get(KEY), "unreadable");
});

test("a removal retry cannot erase a newer copy from another tab", t => {
  const { storage, values } = fixture(t, JSON.stringify(saved));
  const profile = openStore();
  const remove = storage.removeItem;
  storage.removeItem = denied;
  assert.deepEqual(profile.forget(), failed);
  storage.removeItem = remove;
  const newer = JSON.stringify({ ...saved, alias: "Lune" });
  values.set(KEY, newer);
  assert.deepEqual(profile.forget(), failed);
  assert.deepEqual(profile.status(), { warning: "changed", canForget: false });
  assert.deepEqual(profile.saveAlias("Zoé", true), failed);
  assert.equal(values.get(KEY), newer);
});

test("losing access mid-session gives a warning and stops automatic writes", t => {
  const { storage, values } = fixture(t, JSON.stringify(saved));
  const profile = openStore();
  storage.getItem = denied;
  assert.deepEqual(profile.read(), { alias: saved.alias, look, persistent: false });
  assert.equal(profile.status().warning, "unavailable");
  assert.deepEqual(profile.saveLook({ ...look, accessory: "none" }), memory);
  assert.deepEqual(profile.forget(), failed);
  assert.equal(profile.status().warning, "removeFailed");
  assert.equal(values.get(KEY), JSON.stringify(saved));
});

test("stale tabs cannot overwrite, delete, or resurrect another tab’s copy", t => {
  fixture(t);
  const first = openStore();
  const staleGuest = openStore();
  first.saveAlias("Lune", true);
  assert.deepEqual(staleGuest.saveAlias("Soleil", true), failed);
  assert.equal(staleGuest.status().warning, "changed");
  const staleEdit = openStore();
  const staleRemoval = openStore();
  first.saveLook(look);
  assert.deepEqual(staleEdit.saveAlias("Mars"), failed);
  assert.deepEqual(staleRemoval.forget(), failed);
  assert.deepEqual(openStore().read(), { alias: "Lune", look, persistent: true });
  const staleLook = openStore();
  first.forget();
  assert.deepEqual(staleLook.saveLook(look), failed);
  assert.equal(staleLook.status().warning, "changed");
  assert.deepEqual(openStore().read(), guest);
});
