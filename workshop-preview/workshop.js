(() => {
  'use strict';

  const choices = {
    palette: ['sunrise', 'lagoon', 'orchid', 'mint'],
    accessory: ['none', 'beret', 'bow', 'crown'],
    expression: ['smile', 'wink', 'wow'],
  };
  const initial = { name: 'Pip', palette: 'sunrise', accessory: 'none', expression: 'smile' };
  const words = {
    en: {
      title: 'Workshop', preview: 'Preview', name: 'Name', palette: 'Colour palette',
      accessory: 'Accessory', expression: 'Expression',
      sunrise: 'Sunrise', lagoon: 'Lagoon', orchid: 'Orchid', mint: 'Mint',
      none: 'None', beret: 'Beret', bow: 'Bow', crown: 'Crown',
      smile: 'Smile', wink: 'Wink', wow: 'Surprise',
      apply: 'Apply look', save: 'Save look', undo: 'Undo edits',
      empty: 'Enter a name.', long: 'Choose a name of up to 24 characters.',
      invalid: 'Remove control or formatting characters, including the invisible joiners in some emoji.',
      ready: 'Original look', saved: 'Look saved', applied: 'Look applied',
      draft: 'Unsaved changes', pending: 'Changes to apply',
      failure: 'Couldn’t save this look',
      saveOptions: 'See Profile for on-device save options.',
      fallback: 'Choose “Apply look” to use it for this session only.',
      local: 'Saves on this device only.', memory: 'Reloading or closing this page clears the look.',
      session: 'This session only. See Profile for save options.',
    },
    fr: {
      title: 'Atelier', preview: 'Aperçu', name: 'Nom', palette: 'Palette de couleurs',
      accessory: 'Accessoire', expression: 'Expression',
      sunrise: 'Aurore', lagoon: 'Lagon', orchid: 'Orchidée', mint: 'Menthe',
      none: 'Aucun', beret: 'Béret', bow: 'Nœud', crown: 'Couronne',
      smile: 'Sourire', wink: 'Clin d’œil', wow: 'Surprise',
      apply: 'Appliquer', save: 'Enregistrer', undo: 'Annuler les modifications',
      empty: 'Saisissez un nom.', long: 'Choisissez un nom de 24 caractères maximum.',
      invalid: 'Retirez les caractères de contrôle ou de mise en forme, y compris les signes invisibles qui relient certains émojis.',
      ready: 'Style d’origine', saved: 'Style enregistré', applied: 'Style appliqué',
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

  // The committed copy is also the undo point. Only an explicit, successful
  // application advances it. The draft keeps the raw text and caret intact.
  function editor(store) {
    const profile = store?.read();
    let baseline = { ...(profile?.look ?? initial) };
    let applied = Boolean(profile?.look);
    let persistent = Boolean(profile?.persistent);
    let failed = false;
    const draft = { ...baseline };

    function state(lang) {
      const t = words[lang];
      const { name, count, error } = checkName(draft.name);
      const dirty = Object.keys(initial).some(key => draft[key] !== baseline[key]);
      const canSave = !error && (dirty || !applied);
      let status = t.ready;
      if (applied) status = persistent ? t.saved : t.applied;
      if (dirty) status = store ? t.draft : t.pending;
      let scope = !store ? t.memory : persistent ? t.local : t.session;
      if (failed) {
        status = t.failure;
        scope = persistent ? t.saveOptions : t.fallback + ' ' + t.saveOptions;
      }
      const displayName = error ? baseline.name : name;
      const identity = t.preview + ', ' + displayName + ', ';
      const appearance = Object.keys(choices).map(key => t[key] + ' · ' + t[draft[key]]).join(', ');
      return {
        dirty, canSave, count, failed, status, scope, identity, appearance,
        description: identity + appearance,
        action: store && persistent ? t.save : t.apply,
        error: error ? t[error] : '', displayName,
      };
    }

    function edit(key, value) {
      if (key !== 'name' && !choices[key]?.includes(value)) return;
      draft[key] = value;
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
      Object.assign(draft, baseline);
      failed = false;
    }

    function refreshScope() {
      if (!store) return;
      const next = store.read().persistent;
      // Profile can restore device storage without saving the Workshop draft.
      if (!persistent && next) failed = false;
      persistent = next;
    }

    return { draft, state, edit, save, undo, refreshScope };
  }

  const paths = {
    name: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM6 10h4m-5 5c0-3 6-3 6 0m3-5h4m-4 4h3',
    palette: 'M12 2a10 10 0 0 0 0 20c4 0 1.2-4.1 3-5.8C17 14.5 22 17 22 11c0-5-4.6-9-10-9ZM7 9h.3M12 6.7h.3M17 9h.3M6.5 14h.3',
    accessory: 'm12 2 2.9 6.6 7.1.8-5.3 4.9 1.5 7-6.2-3.6-6.2 3.6 1.5-7L2 9.4l7.1-.8Z',
    expression: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8.5 9v1.5m7-1.5v1.5M8 14a4.5 4.5 0 0 0 8 0',
    check: 'm4.5 12 5 5 10-10',
    undo: 'M9 5 3 11l6 6M4 11h10c5 0 7 3 7 8',
    edit: 'M4 15 16 3c1-1 6 3.5 5 5L9 20l-6 1ZM13 6l5 5',
  };
  function icon(key) {
    return `<svg class="dw-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
  }

  // Small illustrations stay legible even with the colours overridden.
  const accessories = {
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

  function artwork(group, value) {
    if (group === 'palette') return `<span aria-hidden="true" class="dw-swatch dw-${value}"></span>`;
    const eyes = value === 'wink'
      ? '<path d="M39 18q4-8 9 0" fill="none" stroke="#72ffff" stroke-width="3.5"/>'
      : '<ellipse cx="43" cy="17" rx="3.3" ry="5.5" fill="#72ffff"/>';
    const mouth = value === 'wow'
      ? '<ellipse cx="32" cy="26" rx="3.8" ry="4.6" fill="#ff8d8a"/>'
      : '<path d="M26 23q6 3 12 0-5 12-12 0Z" fill="#fc5975" stroke="#ffad86" stroke-width="1.5"/>';
    return `<svg aria-hidden="true" class="dw-art" viewBox="0 0 64 42">
      ${accessories[value] ?? `<rect x="3" y="3" width="58" height="36" rx="17" fill="#130f46" stroke="#7773d9" stroke-width="2"/>
        <ellipse cx="21" cy="17" rx="3.3" ry="5.5" fill="#72ffff"/>${eyes}${mouth}
        <path d="M14 25h4m28 0h4" stroke="#ff748e" stroke-width="3"/>`}
    </svg>`;
  }

  function group(key) {
    return `<fieldset>
      <legend><span class="dw-label">${icon(key)}<span data-word="${key}"></span></span></legend>
      <div class="dw-options dw-${key}">${choices[key].map(value => `
        <label class="dw-option">
          <input type="radio" name="${key}" value="${value}">
          ${artwork(key, value)}
          <span data-word="${value}"></span>
          <span class="dw-tick">${icon('check')}</span>
        </label>`).join('')}
      </div>
    </fieldset>`;
  }

  function useBadge({ isIntersecting, boundingClientRect }) {
    // Hidden views have an empty rectangle at the origin, even without scrolling.
    return !isIntersecting && boundingClientRect.height > 0 && boundingClientRect.bottom <= 0;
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
    const model = editor(ctx.store);
    const id = 'dw-' + ++instance;
    const view = document.createElement('div');
    view.className = 'dd-workshop';
    view.innerHTML = `
      <div class="dw-board">
        <figure class="dw-display">
          <h1 tabindex="-1"><span data-word="title"></span><i aria-hidden="true"></i></h1>
          <div class="dw-scene" aria-hidden="true">
            <div class="dw-halo"></div>
            <div class="dw-plinth"></div>
            <div class="dw-portrait" data-testid="portrait" aria-hidden="true"></div>
          </div>
          <figcaption class="dw-plate">
            <div class="dw-mini" aria-hidden="true"></div>
            <span class="dw-moniker" aria-hidden="true"><bdi data-testid="preview-name"></bdi></span>
            <span class="dw-sr" data-testid="description">
              <span class="dw-identity"></span><span class="dw-appearance" aria-live="polite" aria-atomic="true"></span>
            </span>
          </figcaption>
        </figure>

        <form class="dw-console" novalidate autocomplete="off">
          <div>
            <label class="dw-label" for="${id}-name">${icon('name')}<span data-word="name"></span></label>
            <div class="dw-input">
              <input id="${id}-name" name="name" type="text" dir="auto" required
                spellcheck="false" aria-describedby="${id}-error ${id}-count">
              <span id="${id}-count" data-testid="count"></span>
              ${icon('edit')}
            </div>
            <p class="dw-error" id="${id}-error" aria-live="polite"></p>
          </div>
          ${Object.keys(choices).map(group).join('')}
          <div class="dw-actions">
            <button type="button" data-action="undo-look">${icon('undo')}<span data-word="undo"></span></button>
            <button type="submit" data-action="save-look">${icon('check')}<span></span></button>
          </div>
          <p class="dw-feedback" role="status" aria-atomic="true">
            <strong data-testid="status"></strong> <span data-testid="scope"></span>
          </p>
        </form>
      </div>`;
    root.replaceChildren(view);
    const find = selector => view.querySelector(selector);
    const form = find('form');
    const name = find('[name="name"]');
    const save = find('[data-action="save-look"]');
    const undo = find('[data-action="undo-look"]');
    const portrait = find('.dw-portrait');
    const scene = find('.dw-scene');
    const plate = find('.dw-plate');
    const mini = find('.dw-mini');
    const radios = form.querySelectorAll('[type="radio"]');
    const labels = view.querySelectorAll('[data-word]');
    const setText = (node, text) => {
      if (node.textContent !== text) node.textContent = text;
    };

    let lastArt;
    function paint() {
      const state = model.state(ctx.lang);
      const look = model.draft;
      const art = [look.palette, look.accessory, look.expression].join('/');
      if (lastArt !== art) {
        portrait.innerHTML = globalThis.DDLook.render({ ...look, name: state.displayName });
        lastArt = art;
      }
      for (const radio of radios) radio.checked = radio.value === look[radio.name];
      if (name.value !== look.name) name.value = look.name;
      name.setAttribute('aria-invalid', String(Boolean(state.error)));
      setText(find('.dw-error'), state.error);
      setText(find('[data-testid="count"]'), state.count + '/24');
      setText(find('bdi'), state.displayName);
      // The input already speaks typing. Only the appearance is a live region.
      setText(find('.dw-identity'), state.identity);
      setText(find('.dw-appearance'), state.appearance);
      setText(find('[data-testid="status"]'), state.status);
      setText(find('[data-testid="scope"]'), state.scope);
      setText(save.querySelector('span'), state.action);
      // Keep focus on the last action, including after a keyboard save.
      undo.setAttribute('aria-disabled', String(!state.dirty));
      save.setAttribute('aria-disabled', String(!state.canSave));
      view.classList.toggle('dw-dirty', state.dirty);
      view.classList.toggle('dw-failed', state.failed);
    }

    function updateView() {
      view.lang = ctx.lang;
      view.classList.toggle('dw-large', ctx.large);
      view.classList.toggle('dw-reduced', ctx.reduced);
      for (const node of labels) setText(node, words[ctx.lang][node.dataset.word]);
      paint();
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
      paint();
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (model.state(ctx.lang).canSave) {
        model.save();
        paint();
      }
    });
    undo.addEventListener('click', () => {
      if (!model.state(ctx.lang).dirty) return;
      model.undo();
      paint();
    });

    // Keep the same portrait visible beside the name when the full-size
    // display has scrolled out of view. Its square stays in the layout.
    const observer = globalThis.IntersectionObserver && new IntersectionObserver(entries => {
      const slot = useBadge(entries.at(-1)) ? mini : scene;
      if (portrait.parentNode !== slot) slot.append(portrait);
    });
    observer?.observe(scene);
    updateView();
    return {
      refresh() {
        model.refreshScope();
        updateView();
      },
      destroy() {
        observer?.disconnect();
        observer?.takeRecords();
        view.remove();
      },
    };
  }

  globalThis.DDWorkshop = { mount };
  if (typeof module !== 'undefined' && module.exports) module.exports = { editor, choices, checkName, useBadge, optionScroll };
})();
