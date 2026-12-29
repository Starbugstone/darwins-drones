"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
require("./profile.js");

const KEY = "darwins-drones.profile.v1";
const guest = { alias: "", look: null, persistent: false };
const look = { name: "Pip", palette: "lagoon", accessory: "bow", expression: "wink" };
const saved = { version: 1, alias: "Étoile", look };
const memory = { ok: true, persistent: false };
const stored = { ok: true, persistent: true };
const failed = { ok: false, persistent: false };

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
});

test("only exact looks are accepted and callers never hold a reference to the stored look", t => {
  fixture(t);
  const profile = openStore();
  const next = { ...look };
  profile.saveAlias("Étoile", true);
  profile.saveLook(next);
  next.name = "Changed";
  profile.read().look.palette = "Changed";
  for (const invalid of [null, 4, [], {}, { ...look, name: "Pep" }, { ...look, palette: "lime" },
    { ...look, accessory: "cap" }, { ...look, expression: "grin" }, { ...look, extra: true },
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
    { ...saved, look: { ...look, extra: 0 } }, { ...saved, look: { ...look, accessory: "hat" } },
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

test("failed writes do not enable automatic saving or lose the earlier copy", t => {
  const { values, storage } = fixture(t);
  const profile = openStore();
  const write = storage.setItem;
  storage.setItem = denied;
  assert.deepEqual(profile.saveAlias("Lune", true), failed);
  assert.equal(profile.status().warning, "writeFailed");
  storage.setItem = write;
  assert.deepEqual(profile.saveLook(look), memory);
  assert.equal(values.has(KEY), false);
  assert.deepEqual(profile.saveAlias("Lune", true), stored);
  storage.setItem = denied;
  const next = { ...look, palette: "mint", accessory: "beret" };
  assert.deepEqual(profile.saveLook(next), failed);
  assert.deepEqual(profile.read(), { alias: "Lune", look: next, persistent: false });
  assert.deepEqual(openStore().read(), { alias: "Lune", look, persistent: true });
  assert.equal(profile.status().canForget, true);
});

test("denied removal reports failure and a successful retry forgets only the local copy", t => {
  const { storage } = fixture(t, JSON.stringify(saved));
  const profile = openStore();
  const remove = storage.removeItem;
  storage.removeItem = denied;
  assert.deepEqual(profile.forget(), { ok: false, persistent: true });
  assert.equal(profile.status().warning, "removeFailed");
  assert.equal(openStore().read().persistent, true);
  storage.removeItem = remove;
  assert.deepEqual(profile.forget(), memory);
  assert.deepEqual(profile.read(), { alias: saved.alias, look, persistent: false });
  assert.deepEqual(profile.saveLook(look), memory);
  assert.deepEqual(openStore().read(), guest);
});

test("readback catches silent write and removal failures", t => {
  const { storage } = fixture(t);
  const write = storage.setItem;
  storage.setItem = () => {};
  const memoryProfile = openStore();
  assert.deepEqual(memoryProfile.saveAlias("Lune", true), failed);
  assert.equal(memoryProfile.status().warning, "writeFailed");
  storage.setItem = write;
  const profile = openStore();
  profile.saveAlias("Lune", true);
  storage.removeItem = () => {};
  assert.equal(profile.forget().ok, false);
  assert.equal(profile.status().warning, "removeFailed");
  assert.equal(openStore().read().alias, "Lune");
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
