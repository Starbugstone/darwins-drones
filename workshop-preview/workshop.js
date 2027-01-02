(() => {
  'use strict';

  const colours = globalThis.DDColours;
  const choices = {
    palette: colours.palette,
    accessory: ['none', 'beret', 'bow', 'crown', 'sprout', 'daisy'],
    scarf: colours.scarf,
    badge: ['star', 'heart', 'bolt', 'gem'],
    expression: ['smile', 'wink', 'wow', 'grin'],
  };
  const initial = { name: 'Pip', palette: 'sunrise', accessory: 'none', expression: 'smile' };
  const words = {
    en: {
      title: 'Workshop', preview: 'Preview', expand: 'See the full-size robot', name: 'Name', palette: 'Colour palette',
      accessory: 'Accessory', expression: 'Expression',
      ...colours.en,
      none: 'None', beret: 'Beret', bow: 'Bow', crown: 'Crown',
      sprout: 'Sprout', daisy: 'Daisy',
      neckwear: 'Scarf',
      badge: 'Scarf pin', star: 'Star', heart: 'Heart', bolt: 'Bolt', gem: 'Gem',
      smile: 'Smile', wink: 'Wink', wow: 'Surprise', grin: 'Grin',
      scarf: 'Blue striped scarf', goggles: 'Flight goggles', laurel: 'Laurel wreath',
      apply: 'Apply look', save: 'Save look', undo: 'Undo edits',
      empty: 'Enter a name.', long: 'Choose a name of up to 24 characters.',
      invalid: 'Remove control or formatting characters, including the invisible joiners in some emoji.',
      ready: 'Original look', saved: 'Look saved', applied: 'Look applied',
      kept: 'Look kept in your profile',
      draft: 'Unsaved changes', pending: 'Changes to apply',
      failure: 'Couldn’t save this look',
      saveOptions: 'See Profile for on-device save options.',
      fallback: 'Choose “Apply look” to use it for this session only.',
      local: 'Saves on this device only.', memory: 'Reloading or closing this page clears the look.',
      session: 'This session only. See Profile for save options.',
    },
    fr: {
      title: 'Atelier', preview: 'Aperçu', expand: 'Voir le robot en grand', name: 'Nom', palette: 'Palette de couleurs',
      accessory: 'Accessoire', expression: 'Expression',
      ...colours.fr,
      none: 'Aucun', beret: 'Béret', bow: 'Nœud', crown: 'Couronne',
      sprout: 'Pousse', daisy: 'Marguerite',
      neckwear: 'Écharpe',
      badge: 'Broche', star: 'Étoile', heart: 'Cœur', bolt: 'Éclair', gem: 'Diamant',
      smile: 'Sourire', wink: 'Clin d’œil', wow: 'Surprise', grin: 'Rire',
      scarf: 'Écharpe bleue rayée', goggles: 'Lunettes de vol', laurel: 'Couronne de laurier',
      apply: 'Appliquer', save: 'Enregistrer', undo: 'Annuler les modifications',
      empty: 'Saisissez un nom.', long: 'Choisissez un nom de 24 caractères maximum.',
      invalid: 'Retirez les caractères de contrôle ou de mise en forme, y compris les signes invisibles qui relient certains émojis.',
      ready: 'Style d’origine', saved: 'Style enregistré', applied: 'Style appliqué',
      kept: 'Style gardé dans votre profil',
      draft: 'Modifications non enregistrées', pending: 'Modifications à appliquer',
      failure: 'Impossible d’enregistrer ce style',
      saveOptions: 'Dans Profil, consultez les options d’enregistrement sur cet appareil.',
      fallback: 'Choisissez « Appliquer » pour utiliser ce style pendant cette session uniquement.',
      local: 'Enregistrement sur cet appareil uniquement.', memory: 'Fermer ou recharger la page efface ce style.',
      session: 'Pour cette session uniquement. Consultez les options d’enregistrement dans Profil.',
    },
  };

  function checkName(raw) {
    const name = raw.trim().normalize('NFC');
    const count = [...name].length;
    let error = '';
    if (/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(raw)) error = 'invalid';
    else if (!count) error = 'empty';
    else if (count > 24) error = 'long';
    return { name, count, error };
  }

  function starterLook(look) {
    const shown = { ...look };
    for (const [key, [fallback, ...rest]] of Object.entries(choices)) {
      if (!(key in look) && !(key in initial)) continue;
      if (!rest.includes(look[key])) shown[key] = fallback;
    }
    return shown;
  }

  // The committed copy is also the undo point. Only an explicit, successful
  // application advances it. The draft keeps the raw text and caret intact.
  // The host decides which accessories were earned and how to show a saved
  // look that this player can't wear. The saved value itself stays put.
  function editor(store, { earned = () => [], shownLook = starterLook, defaultName = () => initial.name } = {}) {
    const profile = store?.read();
    let baseline = { ...(profile?.look ?? { ...initial, name: defaultName() }) };
    let named = false;
    let applied = Boolean(profile?.look);
    let persistent = Boolean(profile?.persistent);
    let failed = false;
    const draft = { ...baseline };
    const offered = (key, value) => choices[key]?.includes(value) || (key === 'accessory' && earned().includes(value));

    function state(lang) {
      const t = words[lang];
      const { name, count, error } = checkName(draft.name);
      const dirty = draft.name !== baseline.name || Object.entries(choices).some(([key, [fallback]]) =>
        (draft[key] ?? fallback) !== (baseline[key] ?? fallback));
      const canSave = !error && (dirty || !applied);
      let status = t.ready;
      // A host with a profile still has a bot to dress, so nothing is applied yet.
      if (applied) status = persistent ? t.saved : store ? t.kept : t.applied;
      if (dirty) status = store ? t.draft : t.pending;
      let scope = !store ? t.memory : persistent ? t.local : t.session;
      if (failed) {
        status = t.failure;
        scope = persistent ? t.saveOptions : t.fallback + ' ' + t.saveOptions;
      }
      const displayName = error ? baseline.name : name;
      const identity = t.preview + ', ' + displayName + ', ';
      const visible = shownLook({ ...draft });
      const appearance = Object.entries(choices).filter(([key]) => key !== 'scarf' || visible.accessory !== 'scarf')
        .map(([key, [fallback]]) => t[key === 'scarf' ? 'neckwear' : key] + ' · ' + t[visible[key] ?? fallback]).join(', ');
      return {
        dirty, canSave, count, failed, settled: applied && !dirty && !failed, status, scope, identity, appearance, visible,
        description: identity + appearance,
        action: store && persistent ? t.save : t.apply,
        error: error ? t[error] : '', displayName,
      };
    }

    function edit(key, value) {
      if (key !== 'name' && !offered(key, value)) return;
      if (key === 'name') named = true;
      if (!(key in initial) && value === choices[key][0]) delete draft[key];
      else draft[key] = value;
      failed = false;
    }

    function save() {
      const { name, error } = checkName(draft.name);
      if (error) return false;
      const look = { ...draft, name };
      if (store) {
        try {
          const result = store.saveLook({ ...look });
          persistent = result.persistent;
          failed = !result.ok;
        } catch {
          failed = true;
        }
        if (failed) return false;
      }
      baseline = look;
      draft.name = name;
      applied = true;
      return true;
    }

    function undo() {
      for (const key of Object.keys(choices)) delete draft[key];
      Object.assign(draft, baseline);
      named = false;
      failed = false;
    }

    function refreshScope() {
      if (!applied) {
        baseline.name = defaultName();
        if (!named) draft.name = baseline.name;
      }
      if (!store) return;
      const next = store.read().persistent;
      // Profile can restore device storage without saving the Workshop draft.
      if (!persistent && next) failed = false;
      persistent = next;
    }

    // An unsaved pick goes when the player no longer owns it.
    function refreshEarned() {
      if (!offered('accessory', draft.accessory)) draft.accessory = baseline.accessory;
    }

    return { draft, state, edit, save, undo, refreshScope, refreshEarned };
  }

  const paths = {
    scarf: 'M3 6q9 5 18 0v7q-9 5-18 0ZM12 15l4 7 6-2-4-6M7 8v6',
    badge: 'm4 8 4-5h8l4 5-8 13ZM4 8h16M9 8l3 13 3-13-3-5Z',
    name: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM6 10h4m-5 5c0-3 6-3 6 0m3-5h4m-4 4h3',
    palette: 'M12 2a10 10 0 0 0 0 20c4 0 1.2-4.1 3-5.8C17 14.5 22 17 22 11c0-5-4.6-9-10-9ZM7 9h.3M12 6.7h.3M17 9h.3M6.5 14h.3',
    accessory: 'm12 2 2.9 6.6 7.1.8-5.3 4.9 1.5 7-6.2-3.6-6.2 3.6 1.5-7L2 9.4l7.1-.8Z',
    expression: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8.5 9v1.5m7-1.5v1.5M8 14a4.5 4.5 0 0 0 8 0',
    expand: 'M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6M4 4l5 5m6 6 5 5',
    check: 'm4.5 12 5 5 10-10',
    undo: 'M9 5 3 11l6 6M4 11h10c5 0 7 3 7 8',
    edit: 'M4 15 16 3c1-1 6 3.5 5 5L9 20l-6 1ZM13 6l5 5',
  };
  function icon(key) {
    return `<svg class="dw-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
  }

  // Small illustrations stay legible even with the colours overridden.
  const accessories = {
    sprout: `<path d="M32 36Q32 17 20 12" stroke="#81f989" stroke-width="5" fill="none"/>
      <path d="M30 23Q12 28 7 6 31 3 30 23M33 26Q32 5 57 5 55 27 33 26" fill="#6edd74" stroke="#d7ff9a" stroke-width="2"/>
      <path d="M34 25 48 13M29 22 17 13" stroke="#16916a" stroke-width="2.5"/>`,
    daisy: `<g transform="translate(32 21)">${Array.from({ length: 8 }, (_, i) =>
      `<ellipse cy="-11" ry="9" rx="5.5" transform="rotate(${i * 45})" fill="#fff7dc" stroke="#e4b7f2"/>`).join('')}
      <circle r="8" fill="#ffb534" stroke="#fff491" stroke-width="2"/></g>`,
    star: '<path d="m32 3 6 12 14 2-10 10 2 13-12-6-12 6 2-13-10-10 14-2Z" fill="#ffc437" stroke="#fff593" stroke-width="2"/><path d="M32 5 27 17 15 18 32 23Z" fill="#fff491"/>',
    heart: '<path d="M32 38C-7 14 22-6 32 12 42-6 71 14 32 38Z" fill="#ff437e" stroke="#ffd0ca" stroke-width="3"/><path d="M18 16q0-5 5-5" stroke="white" fill="none" stroke-width="3"/>',
    bolt: '<path d="M31 3 15 24h13l-6 15 27-24H35l7-12Z" stroke="#fff5a2" stroke-width="2" fill="#ff953b"/>',
    gem: '<path d="M11 16 21 5h22l10 11-21 22Z" fill="#4ab7ff" stroke="#a1ffff" stroke-width="2"/><path d="M11 16h42M32 38l-8-22 8-11 8 11Z" fill="#82f9ff" stroke="#cdfaff" stroke-width="2"/>',
    none: '<g fill="none" stroke="#afc7f5" stroke-width="3"><circle cx="32" cy="21" r="16"/><path d="m21 32 22-22"/></g>',
    beret: `<g transform="rotate(-10 34 30)" fill="none">
      <path d="M11 25l2 11q20-4 41 0l3-11Z" fill="#4542b8" stroke="#241344" stroke-width="2"/>
      <path d="M14 33q20-4 39 0" stroke="#ffb951" stroke-width="2.5"/>
      <path d="M26 10q-1-5-5-6" stroke="#837dff" stroke-width="4"/>
      <path d="M12 30C-6 26 8 8 26 8c18 0 33 7 35 15q1 8-7 7-18-4-42 0Z" fill="#7069f7" stroke="#241344" stroke-width="2"/>
      <path d="M6 23q30 6 49-5 11 12-1 11-18-4-42 0-5-1-6-6Z" fill="#4542b8"/>
      <path d="M8 19q6-8 18-8" stroke="#cbcaff" stroke-width="2.5"/>
      <path d="M29 11q11 3 13 11" stroke="#9993ff" stroke-width="1.5"/>
      <path d="m17 17 2.5 4.5 5 1-4 3.5.8 5-4.3-2.5-4.6 2.3 1-5-3.8-3.6 5-.7Z" fill="#ffdb4b" stroke="#fff394"/></g>`,
    bow: `<path d="M32 18Q6-6 7 14L6 29q0 12 26-3 26 15 26 3l-1-15Q58-6 32 18Z" fill="#ff719e" stroke="#ffc2ce"/>
      <path d="M32 21 13 15l4 6-5 6 20-4 20 4-5-6 4-6Z" fill="#c52267"/>
      <rect x="25" y="13" width="14" height="17" rx="6" fill="#ffbe54" stroke="#ffec96"/>
      <path d="M29 19q0-3 4-3" stroke="#fff9cd" stroke-width="2"/>`,
    crown: `<path d="m7 12 14 9L32 5l11 16 14-9-5 22H12Z" fill="#ffbe42" stroke="#fff198" stroke-width="2"/>
      <path d="M12 30h40v6H12Z" fill="#ef8532"/><path d="M13 34h38" stroke="#ffdc61" stroke-width="4"/>
      <path d="m32 16 5 7-5 6-5-6Z" fill="#ff4778" stroke="#fff3ac"/>
      <g fill="#fff49c"><circle cx="7" cy="12" r="3"/><circle cx="57" cy="12" r="3"/><circle cx="32" cy="5" r="3"/></g>`,
  };

  Object.assign(accessories, {
    scarf: `<path d="M9 14q23 13 46 0l1 9q-24 13-48 0Z" fill="#27408c" stroke="#141c4b" stroke-width="2"/>
      <path d="M20 19l1 8m22-8-1 8" stroke="#5fe4ee" stroke-width="4"/><path d="M31 21v8" stroke="#fff1d2" stroke-width="4"/>
      <path d="M40 25l12-1 4 12-13 1Z" fill="#27408c" stroke="#141c4b" stroke-width="2"/><path d="m43 31 11-1" stroke="#5fe4ee" stroke-width="3"/>
      <circle cx="50" cy="38" r="3.5" fill="#fff1d2"/>`,
    goggles: `<path d="M3 19h58" stroke="#8a3f3f" stroke-width="7"/><path d="M28 20h8" stroke="#f2a52c" stroke-width="5"/>
      <g fill="#ff9a2b" stroke="#ffd06a" stroke-width="4"><circle cx="19" cy="21" r="11"/><circle cx="45" cy="21" r="11"/></g>
      <path d="M13 18q2-4 6-4m20 4q2-4 6-4" stroke="#fff3c9" stroke-width="2.5"/>`,
    laurel: `<g fill="#ffcf4d" stroke="#a96a12" stroke-width="1.2">${[-1, 1].map(side => [0, 1, 2, 3].map(i =>
      `<ellipse rx="7" ry="3.4" transform="translate(${32 + side * (12 + 5 * i - i * i * .4)} ${32 - 7.5 * i}) rotate(${side * (-28 - 17 * i)})"/>`).join('')).join('')}</g>
      <circle cx="32" cy="34" r="4" fill="#ff4778" stroke="#ffd9a0"/>`,
  });

  function artwork(group, value) {
    if (group === 'palette') {
      const [light, , base, accent] = colours.paint(value).portrait;
      return `<span aria-hidden="true" class="dw-swatch" style="--light:#${light};--base:#${base};--accent:#${accent}"></span>`;
    }
    if (group === 'scarf') {
      const base = colours.cloth(value).flight[2].toString(16).padStart(6, '0');
      return `<svg aria-hidden="true" class="dw-art" viewBox="0 0 64 42" stroke="#311954" stroke-width="2" fill="#${base}">
        <path d="M30 24Q47 27 51 18L60 35Q43 43 33 32Z"/><path d="M6 7Q28 19 54 7L56 22Q29 36 7 22Z"/>
        <path d="M11 12Q30 21 49 12M46 26l4 9m2-11 4 9" stroke="#fff6c4" stroke-width="2.5" fill="none"/></svg>`;
    }
    const eyes = value === 'wink' || value === 'grin'
      ? '<path d="M39 18q4-8 9 0" fill="none" stroke="#72ffff" stroke-width="3.5"/>'
      : '<ellipse cx="43" cy="17" rx="3.3" ry="5.5" fill="#72ffff"/>';
    const mouth = value === 'wow'
      ? '<ellipse cx="32" cy="26" rx="3.8" ry="4.6" fill="#ff8d8a"/>'
      : '<path d="M26 23q6 3 12 0-5 12-12 0Z" fill="#fc5975" stroke="#ffad86" stroke-width="1.5"/>';
    return `<svg aria-hidden="true" class="dw-art" viewBox="0 0 64 42">
      ${accessories[value] ?? `<rect x="3" y="3" width="58" height="36" rx="17" fill="#130f46" stroke="#7773d9" stroke-width="2"/>
        ${value === 'grin' ? '<path d="M16 18q4-8 9 0" fill="none" stroke="#72ffff" stroke-width="3.5"/>' :
          '<ellipse cx="21" cy="17" rx="3.3" ry="5.5" fill="#72ffff"/>'}${eyes}${mouth}
        <path d="M14 25h4m28 0h4" stroke="#ff748e" stroke-width="3"/>`}
    </svg>`;
  }

  function option(key, value) {
    return `
        <label class="dw-option">
          <input type="radio" name="${key}" value="${value}">
          ${artwork(key, value)}
          <span data-word="${value}"></span>
          <span class="dw-tick">${icon('check')}</span>
        </label>`;
  }

  function group(key) {
    return `<fieldset>
      <legend><span class="dw-label">${icon(key)}<span data-word="${key === 'scarf' ? 'neckwear' : key}"></span></span></legend>
      <div class="dw-options dw-${key}">${choices[key].map(value => option(key, value)).join('')}
      </div>
    </fieldset>${key === 'accessory' ? '<div class="dw-rewards"></div>' : ''}`;
  }

  // The eyes start about a third of the way down the stage. Bring the
  // robot beside the name before a player scrolling to the body picker loses them.
  const badgeAt = 2 / 3;
  function useBadge({ boundingClientRect: { height, bottom } }) {
    // Hidden views have an empty rectangle at the origin, even without scrolling.
    return height > 0 && bottom < badgeAt * height;
  }

  function optionScroll(option, plate, top, bottom) {
    // The label's 3px outline sits 3px outside it. Leave room for pixel rounding.
    const inset = 8;
    const stacked = option.left < plate.right && option.right > plate.left;
    const start = stacked ? Math.max(top, plate.bottom) : top;
    if (option.top < start + inset) return Math.floor(option.top - start - inset);
    return Math.max(0, Math.ceil(option.bottom + inset - bottom));
  }

  let instance = 0;
  function mount(root, ctx) {
    const earned = () => (ctx.earned ?? []).filter(value => Object.hasOwn(accessories, value));
    const model = editor(ctx.store, { earned, defaultName: ctx.defaultName, shownLook: look => (ctx.shownLook ?? starterLook)(look) });
    // A bot opens in its own outfit. Saving a reusable profile look remains optional.
    let original;
    function matchBot(reset) {
      if (!ctx.current) return;
      const bot = ctx.current();
      if (reset) original = { ...bot };
      for (const [key, [fallback]] of Object.entries(choices)) model.edit(key, bot[key] ?? fallback);
    }
    function canUndo() {
      if (!original) return model.state(ctx.lang).dirty;
      return ctx.editable() && Object.entries(choices).some(([key, [fallback]]) =>
        (model.draft[key] ?? fallback) !== (original[key] ?? fallback));
    }
    matchBot(true);
    const id = 'dw-' + ++instance;
    const view = document.createElement('div');
    view.className = 'dd-workshop';
    view.innerHTML = `
      <div class="dw-board">
        <figure class="dw-display">
          <h1 tabindex="-1"><span data-word="title"></span><i aria-hidden="true"></i></h1>
          <div class="dw-scene">
            <div class="dw-halo" aria-hidden="true"></div>
            <div class="dw-plinth" aria-hidden="true"></div>
            <div class="dw-portrait" data-testid="portrait" aria-hidden="true"><div class="dw-flat"></div></div>
          </div>
          <div class="dw-controls"></div>
          <figcaption class="dw-plate">
            <div class="dw-mini" aria-hidden="true"></div>
            <span class="dw-moniker" aria-hidden="true"><bdi data-testid="preview-name"></bdi></span>
            <button type="button" class="dw-expand" data-testid="full-robot">
              <span class="dw-sr" data-word="expand"></span>${icon('expand')}
            </button>
            <span class="dw-sr" data-testid="description">
              <span class="dw-identity"></span><span class="dw-appearance" aria-live="polite" aria-atomic="true"></span>
            </span>
          </figcaption>
        </figure>

        <form class="dw-console" novalidate autocomplete="off">
          <div class="dw-roster"></div>
          <div class="dw-profile-copy">
            <label class="dw-label" for="${id}-name">${icon('name')}<span data-word="name"></span></label>
            <div class="dw-input">
              <input id="${id}-name" name="name" type="text" dir="auto" required
                spellcheck="false" aria-describedby="${id}-error ${id}-count ${id}-note">
              <span id="${id}-count" data-testid="count"></span>
              ${icon('edit')}
            </div>
            <p class="dw-error" id="${id}-error" aria-live="polite"></p>
            <p class="dw-name-note" id="${id}-note"></p>
          </div>
          ${Object.keys(choices).map(group).join('')}
          <div class="dw-actions">
            <button type="button" data-action="undo-look">${icon('undo')}<span data-word="undo"></span></button>
            <button type="submit" data-action="save-look">${icon('check')}<span></span></button>
          </div>
          <p class="dw-feedback" role="status" aria-atomic="true">
            <strong data-testid="status"></strong> <span data-testid="scope"></span> <span class="dw-wearing"></span>
          </p>
          <div class="dw-wear"></div>
        </form>
      </div>`;
    root.replaceChildren(view);
    const find = selector => view.querySelector(selector);
    const form = find('form');
    const name = find('[name="name"]');
    const save = find('[data-action="save-look"]');
    const undo = find('[data-action="undo-look"]');
    if (ctx.current) form.insertBefore(find('.dw-profile-copy'), find('.dw-actions'));
    const portrait = find('.dw-portrait');
    const scene = find('.dw-scene');
    const plate = find('.dw-plate');
    const mini = find('.dw-mini');
    const flat = find('.dw-flat');
    const accessoryOptions = find('.dw-options.dw-accessory');
    const wearing = find('.dw-wearing');
    const wear = find('.dw-wear');
    const setText = (node, text) => {
      if (node.textContent !== text) node.textContent = text;
    };

    // Only earned rewards join the choices. They can come and go with the account.
    function paintEarned() {
      model.refreshEarned();
      const values = earned();
      for (const input of accessoryOptions.querySelectorAll('input')) {
        if (!choices.accessory.includes(input.value) && !values.includes(input.value)) input.closest('label').remove();
      }
      for (const value of values) {
        if (!accessoryOptions.querySelector(`[value="${value}"]`)) accessoryOptions.insertAdjacentHTML('beforeend', option('accessory', value));
      }
    }

    let lastArt;
    // `change` tells the host why the look differs: open, edit, undo or save.
    function paint(change) {
      const state = model.state(ctx.lang);
      const look = model.draft;
      const { palette, accessory, expression, scarf, badge, chassis } = state.visible;
      const art = [palette, accessory, expression, scarf, badge, chassis].join('/');
      if (lastArt !== art) {
        flat.innerHTML = globalThis.DDLook.render({ ...state.visible, name: state.displayName }, accessory);
        lastArt = art;
      }
      if (change) ctx.onLook?.(state.visible, change);
      for (const radio of form.querySelectorAll('[type="radio"]')) {
        radio.checked = radio.value === (look[radio.name] ?? choices[radio.name]?.[0]);
      }
      if (name.value !== look.name) name.value = look.name;
      name.setAttribute('aria-invalid', String(Boolean(state.error)));
      setText(find('.dw-error'), state.error);
      setText(find('[data-testid="count"]'), state.count + '/24');
      const displayName = ctx.current?.().name ?? state.displayName;
      setText(find('bdi'), displayName);
      plate.classList.toggle('dw-long', [...displayName].length > 8);
      // The input already speaks typing. Only the appearance is a live region.
      setText(find('.dw-identity'), ctx.current ? words[ctx.lang].preview + ', ' + displayName + ', ' : state.identity);
      setText(find('.dw-appearance'), state.appearance);
      const fr = ctx.lang === 'fr';
      const profileCopy = ctx.current && !state.error && !state.failed;
      setText(find('[data-testid="status"]'), profileCopy && state.dirty
        ? (fr ? 'Style du profil inchangé' : 'Profile look unchanged') : state.status);
      setText(find('[data-testid="scope"]'), state.scope);
      setText(save.querySelector('span'), ctx.current ? (fr ? 'Copier dans le profil' : 'Copy to profile') : state.action);
      // What the host says about the saved look waits while the player edits another.
      wearing.hidden = wear.hidden = !state.settled;
      // Keep focus on the last action, including after a keyboard save.
      undo.setAttribute('aria-disabled', String(!canUndo()));
      save.setAttribute('aria-disabled', String(!state.canSave));
      view.classList.toggle('dw-dirty', state.dirty);
      view.classList.toggle('dw-failed', state.failed);
    }

    function updateView() {
      view.lang = ctx.lang;
      view.classList.toggle('dw-large', ctx.large);
      view.classList.toggle('dw-reduced', ctx.reduced);
      paintEarned();
      for (const node of view.querySelectorAll('[data-word]')) setText(node, words[ctx.lang][node.dataset.word]);
      if (ctx.current) {
        setText(find('[data-word="title"]'), 'Garage');
        setText(find('[data-word="name"]'), ctx.lang === 'fr' ? 'Nom du profil local (facultatif)' : 'Local profile name (optional)');
      }
      paint('open');
    }

    // Native focus scrolling can stop at the invisible radio's inner edge.
    form.addEventListener('focusin', ({ target }) => {
      if (!target.matches('input[type="radio"]:focus-visible')) return;
      const option = target.closest('.dw-option').getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const delta = optionScroll(option, plate.getBoundingClientRect(), top, bottom);
      if (delta) window.scrollBy({ top: delta, behavior: 'instant' });
    });
    form.addEventListener('input', event => {
      const field = event.target;
      model.edit(field.name, field.value);
      if (ctx.current && field.name !== 'name') {
        const look = { ...ctx.current(), [field.name]: field.value };
        if (model.draft[field.name] === undefined) delete look[field.name];
        ctx.dress(look);
      }
      paint(field.name === 'name' ? undefined : 'edit');
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (model.state(ctx.lang).canSave) {
        paint(model.save() ? 'save' : undefined);
      }
    });
    undo.addEventListener('click', () => {
      if (!canUndo()) return;
      if (original) {
        ctx.dress(original);
        for (const [key, [fallback]] of Object.entries(choices)) model.edit(key, original[key] ?? fallback);
      } else model.undo();
      paint('undo');
    });

    // Move the live portrait, leaving its full-size square in the layout.
    const expand = find('.dw-expand');
    const stageControl = () => view.classList.contains('dw-live') ? find('.dw-pad') : find('h1');
    const observer = globalThis.IntersectionObserver && new IntersectionObserver(entries => {
      const slot = useBadge(entries.at(-1)) ? mini : scene;
      if (portrait.parentNode === slot) return;
      // Scrolling can hide the button while it still has keyboard focus.
      if (slot === scene && document.activeElement === expand) stageControl().focus({ preventScroll: true });
      slot.append(portrait);
    }, { threshold: badgeAt });
    observer?.observe(scene);
    expand.addEventListener('click', () => {
      const target = stageControl();
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    updateView();
    return {
      // Empty elements for a host that adds a turntable, a reward shelf and a bot to dress.
      places: {
        view, scene, portrait, controls: find('.dw-controls'), rewards: find('.dw-rewards'),
        roster: find('.dw-roster'), nameNote: find('.dw-name-note'), save, wearing, wear,
      },
      refresh(resetOutfit = false) {
        model.refreshScope();
        matchBot(resetOutfit);
        updateView();
      },
      destroy() {
        observer?.disconnect();
        observer?.takeRecords();
        view.remove();
      },
    };
  }

  const label = (lang, key) => words[lang][key];
  globalThis.DDWorkshop = { mount, artwork, label };
  if (typeof module !== 'undefined' && module.exports) module.exports = { editor, choices, checkName, useBadge, optionScroll };
})();
