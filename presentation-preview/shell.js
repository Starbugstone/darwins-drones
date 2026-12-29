(() => {
  'use strict';

  const copy = {
    en: {
      workshop: 'Workshop', profile: 'Profile', replay: 'Replay',
      skip: 'Skip to content', nav: 'Main navigation', settings: 'Display and language',
      large: 'Larger text', reduced: 'Reduce motion', system: 'Motion reduced by device',
    },
    fr: {
      workshop: 'Atelier', profile: 'Profil', replay: 'Rediffusion',
      skip: 'Aller au contenu', nav: 'Navigation principale', settings: 'Affichage et langue',
      large: 'Texte agrandi', reduced: 'Moins d’animations', system: 'Animations réduites par l’appareil',
    },
  };
  const views = { workshop: DDWorkshop, profile: DDProfile, replay: DDReplay };
  const mounted = new Map();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const store = DDProfile.openStore();
  const lang = /^fr(?:[-_]|$)/i.test(globalThis.navigator?.language) ? 'fr' : 'en';
  const ctx = { lang, reduced: motion.matches, large: false, store };
  const skip = document.querySelector('.gallery-skip');
  const nav = document.querySelector('.gallery-header nav');
  const links = nav.querySelectorAll('[data-view]');
  const settings = document.querySelector('.gallery-settings');
  const language = settings.querySelector('[data-setting="lang"]');
  const large = settings.querySelector('[data-setting="large"]');
  const reduced = settings.querySelector('[data-setting="reduced"]');
  let manualReduction = false;
  let active;

  function updateHeader() {
    const labels = copy[ctx.lang];
    document.documentElement.lang = ctx.lang;
    document.documentElement.toggleAttribute('data-large', ctx.large);
    document.documentElement.toggleAttribute('data-reduced', ctx.reduced);
    document.title = labels[active] + ' · Darwin’s Drones';
    skip.textContent = labels.skip;
    nav.setAttribute('aria-label', labels.nav);
    for (const link of links) {
      link.textContent = labels[link.dataset.view];
      if (link.dataset.view === active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    settings.setAttribute('aria-label', labels.settings);
    language.lang = ctx.lang === 'en' ? 'fr' : 'en';
    language.textContent = language.lang === 'fr' ? 'Français' : 'English';
    large.textContent = labels.large;
    large.setAttribute('aria-pressed', String(ctx.large));
    reduced.textContent = motion.matches ? labels.system : labels.reduced;
    reduced.setAttribute('aria-pressed', String(ctx.reduced));
    reduced.setAttribute('aria-disabled', String(motion.matches));
  }

  function focusContent() {
    const heading = document.getElementById(active).querySelector('h1') ?? document.getElementById('gallery-content');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }

  function navigate() {
    const requested = location.hash.slice(1);
    const next = Object.hasOwn(views, requested) ? requested : 'workshop';
    const initial = !active;
    if (active === 'replay' && next !== active) mounted.get(active).pause();
    if (active) document.getElementById(active).hidden = true;
    active = next;
    const root = document.getElementById(active);
    root.hidden = false;
    updateHeader();
    if (!mounted.has(active)) mounted.set(active, views[active].mount(root, ctx));
    else refreshStorage();
    if (!initial) focusContent();
    window.scrollTo(0, 0);
  }

  // Both editors recheck this tab's store on refresh. Never import another tab's drafts.
  function refreshStorage() {
    if (active !== 'replay') refreshEditor(active);
  }

  function refreshEditor(name) {
    const panel = mounted.get(name);
    // A module may rebuild its form while translating. Keep drafts in the DOM only.
    const root = document.getElementById(name);
    const fields = 'input[type="text"], input:not([type]), textarea';
    const drafts = Array.from(root.querySelectorAll(fields), field => ({
      value: field.value, start: field.selectionStart, end: field.selectionEnd, direction: field.selectionDirection,
    }));
    const controls = 'h1, button, input, select, textarea, a[href], [tabindex]';
    const focused = document.activeElement;
    const index = root.contains(focused) ? [...root.querySelectorAll(controls)].indexOf(focused) : -1;
    panel.refresh();
    root.querySelectorAll(fields).forEach((field, i) => {
      const draft = drafts[i];
      if (!draft) return;
      if (field.value !== draft.value) field.value = draft.value;
      if (field.selectionStart !== draft.start || field.selectionEnd !== draft.end || field.selectionDirection !== draft.direction) {
        field.setSelectionRange(draft.start, draft.end, draft.direction);
      }
    });
    // Profile can move focus before hiding a control after a storage conflict.
    const current = document.activeElement;
    if (index >= 0 && (!root.contains(current) || current.closest('[hidden]'))) {
      const replacement = root.querySelectorAll(controls)[index];
      if (replacement?.localName === focused.localName && !replacement.closest('[hidden]')) {
        if (replacement.localName === 'h1') replacement.tabIndex = -1;
        replacement.focus({ preventScroll: true });
      } else focusContent();
    }
  }

  function refresh() {
    ctx.reduced = manualReduction || motion.matches;
    updateHeader();
    for (const [name, panel] of mounted) {
      if (name === 'replay') panel.refresh();
      else refreshEditor(name);
    }
  }

  language.addEventListener('click', () => {
    ctx.lang = language.lang;
    refresh();
  });
  large.addEventListener('click', () => {
    ctx.large = !ctx.large;
    refresh();
  });
  reduced.addEventListener('click', () => {
    if (motion.matches) return;
    manualReduction = !manualReduction;
    refresh();
  });
  motion.addEventListener('change', refresh);
  for (const link of links) {
    link.addEventListener('click', event => {
      if (link.dataset.view !== active || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      focusContent();
      window.scrollTo(0, 0);
    });
  }
  skip.addEventListener('click', event => {
    event.preventDefault();
    focusContent();
    document.activeElement.scrollIntoView({ block: 'start' });
  });
  window.addEventListener('hashchange', navigate);
  window.addEventListener('storage', event => {
    // A null key indicates a storage clear. Hidden editors catch up on entry.
    if (event.key === 'darwins-drones.profile.v1' || event.key === null) refreshStorage();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) refreshStorage();
  });
  window.addEventListener('pagehide', event => {
    mounted.get('replay')?.pause();
    if (!event.persisted) for (const panel of mounted.values()) panel.destroy();
  });
  navigate();
})();
