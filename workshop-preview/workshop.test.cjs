const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
require('./colours.js');
const { editor, choices, checkName, useBadge, optionScroll } = require('./workshop.js');

const pip = { name: 'Pip', palette: 'sunrise', accessory: 'none', expression: 'smile' };
const custom = { name: 'Étoile', palette: 'orchid', accessory: 'beret', expression: 'wink' };

test('switching bodies suggests a name until the player types or saves one', () => {
  let bot = 'Miso';
  const model = editor(undefined, { defaultName: () => bot });
  assert.equal(model.draft.name, bot);
  bot = 'Zip';
  model.refreshScope();
  assert.equal(model.draft.name, 'Zip');
  assert.equal(model.state('en').dirty, false);
  model.edit('name', 'Comet');
  bot = 'Luma';
  model.refreshScope();
  assert.equal(model.draft.name, 'Comet');
  model.undo();
  assert.equal(model.draft.name, 'Luma');
  assert.equal(model.save(), true);
  bot = 'Pip';
  model.refreshScope();
  assert.equal(model.draft.name, 'Luma');
});

test('standalone uses the primary locale and restores manual motion choices after device changes', () => {
  const html = readFileSync(require.resolve('./index.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const locales = [['de-DE', 'en'], ['fr', 'fr'], ['FR-CA', 'fr'], ['fr_FR', 'fr'], ['frr', 'en']];
  for (const [language, expected] of locales) {
    const lang = { setAttribute() {} };
    const reduced = Object.assign(new EventTarget(), { nextElementSibling: {}, setAttribute() {} });
    const large = { checked: false, nextElementSibling: {} };
    const motion = Object.assign(new EventTarget(), { matches: true });
    let change, ctx;
    const settings = { addEventListener(type, fn) { change = fn; } };
    const controls = {
      '[name="lang"]': lang, '[name="reduced"]': reduced, '[name="large"]': large,
      '.dw-settings': settings,
    };
    runInNewContext(script, {
      navigator: { language, languages: [language, 'fr'] },
      document: { documentElement: {}, body: { classList: { toggle() {} } }, querySelector: key => controls[key] },
      matchMedia: () => motion,
      DDWorkshop: { mount(root, options) { ctx = options; return { refresh() {} }; } },
    });
    assert.equal(ctx.lang, expected, language);
    assert.equal(ctx.reduced, true);
    assert.equal(reduced.dispatchEvent(new Event('click', { cancelable: true })), false);
    const chosen = expected === 'en' ? 'fr' : 'en';
    lang.value = chosen;
    change({ target: lang });
    motion.matches = false;
    motion.dispatchEvent(new Event('change'));
    assert.equal(reduced.checked, false);
    reduced.checked = true;
    change({ target: reduced });
    for (const matches of [true, false]) {
      motion.matches = matches;
      motion.dispatchEvent(new Event('change'));
      assert.equal(ctx.lang, chosen);
      assert.equal(ctx.reduced, true);
      assert.equal(reduced.checked, true);
    }
    reduced.checked = false;
    change({ target: reduced });
    assert.equal(ctx.reduced, false);
  }
});

test('standalone edits preview immediately and undo returns to the last application', () => {
  const view = editor();
  assert.deepEqual(view.draft, pip);
  assert.match(view.state('en').scope, /reload/i);
  for (const [key, value] of Object.entries(custom)) view.edit(key, value);
  assert.equal(view.state('en').dirty, true);
  assert.match(view.state('en').description, /Étoile.*Orchid.*Beret.*Wink/);
  assert.equal(view.save(), true);
  assert.equal(view.state('en').canSave, false);
  assert.equal(view.state('fr').status, 'Style appliqué');
  view.edit('accessory', 'none');
  view.edit('name', '');
  view.undo();
  assert.deepEqual(view.draft, custom);
  assert.equal(view.state('en').dirty, false);
  assert.deepEqual(editor().draft, pip);
});

test('locale changes preserve raw text, choice, validation and dirty state', () => {
  const view = editor();
  const raw = '  E\u0301toile  ';
  view.edit('name', raw);
  view.edit('accessory', 'bow');
  assert.match(view.state('fr').description, /Étoile.*Nœud/);
  assert.match(view.state('en').description, /Étoile.*Bow/);
  assert.equal(view.draft.name, raw);
  assert.equal(view.state('fr').dirty, true);
  view.edit('name', ' ');
  assert.equal(view.state('fr').error, 'Saisissez un nom.');
  assert.equal(view.state('en').error, 'Enter a name.');
  assert.equal(view.state('en').canSave, false);
  assert.equal(view.save(), false);
  view.undo();
  assert.deepEqual(view.draft, pip);
});

test('every option has a distinct description in each language', () => {
  const view = editor();
  for (const lang of ['en', 'fr']) {
    const descriptions = new Set();
    for (const palette of choices.palette) {
      for (const accessory of choices.accessory) {
        for (const expression of choices.expression) {
          view.edit('palette', palette);
          view.edit('accessory', accessory);
          view.edit('expression', expression);
          for (const scarf of choices.scarf) {
            for (const badge of choices.badge) {
              view.edit('scarf', scarf);
              view.edit('badge', badge);
              const { description } = view.state(lang);
              assert.doesNotMatch(description, /undefined/);
              descriptions.add(description);
            }
          }
        }
      }
    }
    assert.equal(descriptions.size, 16 * 6 * 4 * 8 * 4);
  }
});

test('a scarf and pin can be changed and undone independently of the hat', () => {
  const view = editor();
  view.edit('scarf', 'clover');
  view.edit('badge', 'heart');
  view.undo();
  assert.deepEqual(view.draft, pip);
  view.edit('accessory', 'daisy');
  view.edit('scarf', 'violet');
  view.edit('badge', 'bolt');
  assert.ok(view.save());
  view.edit('scarf', 'raspberry');
  view.edit('badge', 'star');
  assert.deepEqual(view.draft, { ...pip, accessory: 'daisy' });
  view.undo();
  assert.deepEqual(view.draft, { ...pip, accessory: 'daisy', scarf: 'violet', badge: 'bolt' });
});

test('typing changes the accessible name without changing the live appearance text', () => {
  for (const lang of ['en', 'fr']) {
    const view = editor();
    const initial = view.state(lang).appearance;
    for (const name of ['É', 'Ét', 'Étoile']) {
      view.edit('name', name);
      const state = view.state(lang);
      assert.ok(state.identity.includes(name));
      assert.equal(state.appearance, initial);
      assert.equal(state.description, state.identity + state.appearance);
    }
    view.edit('expression', 'wow');
    assert.match(view.state(lang).appearance, /Surprise/);
    view.undo();
    assert.equal(view.state(lang).appearance, initial);
  }
});

test('moves the portrait beside the picker when the eyes would scroll off the top', () => {
  const entry = (height, bottom, isIntersecting = false) => ({
    boundingClientRect: { height, bottom }, isIntersecting,
  });
  assert.equal(useBadge(entry(300, -1)), true);
  assert.equal(useBadge(entry(0, 0)), false);
  assert.equal(useBadge(entry(300, 200, true)), false);
  assert.equal(useBadge(entry(300, 199, true)), true);
  assert.equal(useBadge(entry(300, 80, true)), true);
  assert.equal(useBadge(entry(300, 860, true)), false);
  assert.equal(useBadge(entry(300, 1200)), false);
});

test('keyboard scroll clears the whole radio outline and stops once visible', () => {
  const plate = { left: 11, right: 309, bottom: 90 };
  // French 320 × 640, enlarged text, Tab from Aucun to Sourire.
  const smile = { left: 29, right: 291, top: 583.21875, bottom: 641.34375 };
  const delta = optionScroll(smile, plate, 0, 640);
  assert.ok(delta > 0 && smile.bottom + 6 - delta <= 640);
  const visible = { ...smile, top: smile.top - delta, bottom: smile.bottom - delta };
  assert.equal(optionScroll(visible, plate, 0, 640), 0);

  const palette = { left: 29, right: 154, top: 71.5, bottom: 162 };
  const reverse = optionScroll(palette, plate, 0, 640);
  assert.ok(reverse < 0 && palette.top - 6 - reverse >= plate.bottom);
  const desktop = { left: 710, right: 824, top: 180, bottom: 260 };
  assert.equal(optionScroll(desktop, { left: 40, right: 640, bottom: 740 }, 0, 800), 0);
});

test('name limits count Unicode code points after NFC and trimming', () => {
  const raw = ' E\u0301' + '🌟'.repeat(23) + ' ';
  assert.deepEqual(checkName(raw), { name: raw.trim().normalize('NFC'), count: 24, error: '' });
  assert.equal(checkName(raw + 'a').error, 'long');
  assert.equal(checkName('   ').error, 'empty');
  assert.equal(checkName('Œ').error, '');
  assert.equal(checkName('<b>Petit & grand</b>').error, '');
  for (const unsafe of ['\n', '\x00', '\x7f', '\u061c', '\u200f', '\u202e', '\u2066', '\u2069']) {
    assert.equal(checkName(unsafe + 'Pip').error, 'invalid');
  }
});

test('name errors explain invisible format characters without rejecting ordinary emoji', () => {
  const view = editor();
  view.edit('name', 'Pip 🌟');
  assert.equal(view.state('en').error, '');
  view.edit('name', 'Pip 👩\u200d🎨');
  assert.match(view.state('en').error, /formatting.*joiners.*emoji/);
  assert.match(view.state('fr').error, /mise en forme.*invisibles.*émojis/);
  assert.equal(view.save(), false);
});

test('shared profile is untouched by preview, undo, validation and future drafts', () => {
  const profile = { alias: 'A', look: { ...custom }, persistent: true };
  const writes = [];
  const view = editor({
    read: () => profile,
    saveLook(look) {
      writes.push(look);
      return { ok: true, persistent: true };
    },
  });
  assert.deepEqual(view.draft, custom);
  view.edit('name', 'A\u202e');
  assert.equal(view.save(), false);
  view.edit('palette', 'mint');
  assert.deepEqual(profile.look, custom);
  view.undo();
  assert.deepEqual(view.draft, custom);
  assert.equal(writes.length, 0);
  view.edit('name', '  Le\u0301o ');
  assert.equal(view.save(), true);
  view.edit('name', 'Milo');
  assert.deepEqual(writes, [{ ...custom, name: 'Léo' }]);
  assert.equal(view.state('en').status, 'Unsaved changes');
  view.undo();
  assert.equal(view.draft.name, 'Léo');
  assert.equal(view.state('fr').status, 'Style enregistré');
});

test('save failure keeps edits and undo point, retry uses actual session scope', () => {
  const results = [{ ok: false, persistent: true }, new Error('unavailable'), { ok: true, persistent: false }];
  const view = editor({
    read: () => ({ alias: '', look: null, persistent: true }),
    saveLook() {
      const result = results.shift();
      if (result instanceof Error) throw result;
      return result;
    },
  });
  view.edit('expression', 'wow');
  assert.equal(view.save(), false);
  assert.equal(view.state('fr').failed, true);
  assert.equal(view.state('en').action, 'Save look');
  assert.match(view.state('en').scope, /Profile.*on-device/);
  assert.match(view.state('fr').scope, /Profil.*appareil/);
  assert.equal(view.draft.expression, 'wow');
  view.undo();
  assert.deepEqual(view.draft, pip);
  view.edit('palette', 'lagoon');
  assert.equal(view.save(), false);
  assert.equal(view.state('en').canSave, true);
  assert.equal(view.save(), true);
  assert.equal(view.state('en').status, 'Look kept in your profile');
  assert.match(view.state('en').scope, /session.*Profile/);
  assert.match(view.state('fr').scope, /session.*Profil/);
  assert.equal(view.state('fr').dirty, false);
});

test('failed default save offers Profile help and waits for explicit session application', () => {
  const writes = [];
  const view = editor({
    read: () => ({ alias: '', look: null, persistent: true }),
    saveLook(look) {
      writes.push(look);
      return { ok: writes.length > 1, persistent: false };
    },
  });
  assert.equal(view.save(), false);
  const en = view.state('en');
  const fr = view.state('fr');
  assert.equal(en.dirty, false);
  assert.equal(en.canSave, true);
  assert.equal(en.action, 'Apply look');
  assert.equal(fr.action, 'Appliquer');
  assert.match(en.status, /Couldn’t save this look/);
  assert.match(fr.status, /Impossible d’enregistrer ce style/);
  assert.match(en.scope, /Apply look.*session only.*Profile.*on-device/);
  assert.match(fr.scope, /Appliquer.*session uniquement.*Profil.*appareil/);
  assert.deepEqual(writes, [pip]);
  assert.equal(view.save(), true);
  assert.deepEqual(writes, [pip, pip]);
  assert.equal(view.state('fr').status, 'Style gardé dans votre profil');
  assert.equal(view.state('en').canSave, false);
});

test('the host can speak about the saved look only while that look is on screen', () => {
  const results = [{ ok: true, persistent: false }, { ok: false, persistent: false }, { ok: true, persistent: false }];
  const view = editor({ read: () => ({ alias: '', look: null, persistent: false }), saveLook: () => results.shift() });
  const settled = () => view.state('en').settled;
  assert.equal(settled(), false);
  view.edit('accessory', 'beret');
  assert.equal(settled(), false);
  assert.equal(view.save(), true);
  assert.equal(settled(), true);
  view.edit('name', 'Nova');
  assert.equal(settled(), false);
  view.undo();
  assert.equal(settled(), true);
  view.edit('palette', 'mint');
  assert.equal(view.save(), false);
  assert.equal(settled(), false);
  assert.equal(view.save(), true);
  assert.equal(settled(), true);
});

test('returning from Profile refreshes storage scope without replacing an unfinished look', () => {
  const profile = { alias: 'A', look: { ...custom }, persistent: false };
  const view = editor({ read: () => profile });
  assert.match(view.state('fr').scope, /session.*Profil/);
  view.edit('accessory', 'crown');
  profile.persistent = true;
  view.refreshScope();
  assert.equal(view.state('en').action, 'Save look');
  assert.match(view.state('fr').scope, /appareil/);
  assert.equal(view.state('fr').dirty, true);
  assert.equal(view.draft.accessory, 'crown');
  view.undo();
  assert.deepEqual(view.draft, custom);
});

test('Profile storage recovery clears the failure but leaves the draft unsaved', () => {
  const profile = { alias: 'A', look: { ...custom }, persistent: true };
  let writes = 0;
  const view = editor({
    read: () => profile,
    saveLook() {
      writes++;
      profile.persistent = false;
      return { ok: false, persistent: false };
    },
  });
  view.edit('accessory', 'crown');
  assert.equal(view.save(), false);
  view.refreshScope();
  assert.equal(view.state('fr').failed, true);
  assert.equal(view.state('fr').action, 'Appliquer');

  profile.persistent = true;
  view.refreshScope();
  assert.equal(view.state('en').failed, false);
  assert.equal(view.state('en').status, 'Unsaved changes');
  assert.equal(view.state('fr').status, 'Modifications non enregistrées');
  assert.equal(view.state('fr').action, 'Enregistrer');
  assert.equal(view.state('fr').canSave, true);
  assert.equal(view.draft.accessory, 'crown');
  assert.equal(writes, 1);
  view.undo();
  assert.deepEqual(view.draft, custom);
});

test('without a host, a rewarded or unknown look is drawn as a starter and kept as it was', () => {
  const saved = { name: 'Nova', palette: 'aurora-2', accessory: 'scarf', expression: 'wink' };
  const writes = [];
  const store = {
    read: () => ({ alias: '', look: saved, persistent: true }),
    saveLook(look) { writes.push(look); return { ok: true, persistent: true }; },
  };
  const view = editor(store);
  assert.deepEqual(view.state('en').visible, { ...saved, palette: 'sunrise', accessory: 'none' });
  assert.match(view.state('en').description, /Sunrise.*None.*Wink/);
  assert.equal(view.state('en').dirty, false);
  view.edit('accessory', 'scarf');
  view.edit('accessory', 'goggles');
  assert.equal(view.state('en').dirty, false);
  view.edit('name', 'Vega');
  assert.equal(view.save(), true);
  assert.deepEqual(writes, [{ ...saved, name: 'Vega' }]);
});

test('an earned accessory can be chosen only while the host says it is owned', () => {
  let earned = [];
  const shownLook = look => earned.includes(look.accessory) || choices.accessory.includes(look.accessory)
    ? look : { ...look, accessory: 'none' };
  const view = editor(undefined, { earned: () => earned, shownLook });
  view.edit('accessory', 'scarf');
  assert.equal(view.draft.accessory, 'none');
  earned = ['scarf'];
  view.edit('accessory', 'scarf');
  assert.match(view.state('en').description, /Blue striped scarf/);
  assert.match(view.state('fr').description, /Écharpe bleue rayée/);

  // Signing out takes back an unsaved pick. A saved one stays, unseen.
  earned = [];
  view.refreshEarned();
  assert.deepEqual(view.draft, pip);
  earned = ['scarf'];
  view.edit('accessory', 'scarf');
  assert.equal(view.save(), true);
  earned = [];
  view.refreshEarned();
  assert.equal(view.draft.accessory, 'scarf');
  assert.equal(view.state('en').visible.accessory, 'none');
  assert.equal(view.state('en').dirty, false);
  earned = ['scarf'];
  view.refreshEarned();
  assert.equal(view.state('en').visible.accessory, 'scarf');
});
