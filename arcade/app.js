import { mount as mountReplay, splitTimesLabel } from './replay/view.js';

async function optionalView(script, stylesheet) {
  let view;
  try {
    view = await import(script);
  } catch (error) {
    // A module can throw TypeError during evaluation too. Only skip an absent file.
    if (!(error instanceof TypeError)) throw error;
    const probe = await fetch(new URL(script, import.meta.url), { method: 'HEAD' });
    if (probe.status !== 404 && probe.status !== 410) throw error;
    return null;
  }

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = stylesheet;
  document.head.append(link);
  return view;
}

const solo = new URLSearchParams(location.search).has('solo');
const [tiles, club] = solo ? [] : await Promise.all([
  optionalView('./tiles/view.js', './tiles/style.css'),
  optionalView('./club/view.js', './club/style.css'),
]);
const views = { replay: mountReplay, results: mountReplay };
if (tiles) views.tiles = tiles.mount;
if (club) {
  views.standings = club.mount;
  views.profile = club.mount;
}
for (const link of document.querySelectorAll('[data-optional]')) {
  if (!Object.hasOwn(views, link.hash.slice(1))) link.remove();
}

const copy = {
  en: {
    skip: 'Skip to content',
    navigation: 'Main navigation',
    arcade: 'Arcade',
    tiles: 'Studio',
    standings: 'Standings',
    profile: 'Profile',
    settings: 'Settings',
    language: 'Language',
    large: 'Larger interface',
    reduced: 'Reduce motion',
    system: 'Enabled by your device',
    particles: 'Particles',
    close: 'Close settings',
    done: 'Done',
    cup: 'Monthly Cup',
    cave: 'Prism Grotto',
    runTitle: name => `${name}’s demo run`,
    watch: 'Watch replay',
    runResult: 'Run result',
    replay: 'Replay',
    results: 'Results',
    pilot: 'Pilot',
    rank: 'Rank',
    time: 'Personal best',
    record: '01:08.420',
    gain: 'Time saved',
    saved: '1.250 s',
    comparison: 'vs previous best',
    previous: ' compared with the previous best of 01:09.670',
    health: 'Health',
    hp: 'HP',
  },
  fr: {
    skip: 'Aller au contenu',
    navigation: 'Navigation principale',
    arcade: 'Arcade',
    tiles: 'Studio',
    standings: 'Classement',
    profile: 'Profil',
    settings: 'Paramètres',
    language: 'Langue',
    large: 'Interface agrandie',
    reduced: 'Réduire les animations',
    system: 'Activé sur votre appareil',
    particles: 'Particules',
    close: 'Fermer les paramètres',
    done: 'Terminé',
    cup: 'Coupe mensuelle',
    cave: 'Grotte des prismes',
    runTitle: name => `Course de démo de ${name}`,
    watch: 'Voir la rediffusion',
    runResult: 'Résultat',
    replay: 'Rediffusion',
    results: 'Résultats',
    pilot: 'Pilote',
    rank: 'Rang',
    time: 'Record perso',
    record: '01:08,420',
    gain: 'Temps gagné',
    saved: '1,250\u00a0s',
    comparison: 'sur l’ancien record',
    previous: ' par rapport à l’ancien record de 01:09,670',
    health: 'Vie',
    hp: 'PV',
  },
};

const gameTitle = document.title;
const root = document.querySelector('#arcade-main');
const home = document.querySelector('#arcade-home');
const dialog = document.querySelector('#settings');
const fields = dialog.querySelector('form').elements;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const storageKey = 'darwins-drones.arcade.settings';
const preferences = { lang: 'en', large: false, reduced: false, particles: true };

try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (saved?.lang === 'fr') preferences.lang = 'fr';
  for (const name of ['large', 'reduced', 'particles']) {
    if (typeof saved?.[name] === 'boolean') preferences[name] = saved[name];
  }
} catch {
  // Storage can be unavailable or contain an older format.
}

function translate(container, words) {
  for (const node of container.querySelectorAll('[data-copy]')) {
    node.textContent = words[node.dataset.copy];
  }
  for (const node of container.querySelectorAll('[data-label]')) {
    node.setAttribute('aria-label', words[node.dataset.label]);
  }
}

function updateNavigation(section, words = copy[preferences.lang]) {
  document.body.dataset.section = section;
  document.title = section === 'home' ? gameTitle : gameTitle + ' · ' + words[section];

  const active = section === 'replay' || section === 'results' ? 'home' : section;
  for (const link of document.querySelectorAll('.arcade-nav a')) {
    if (link.hash === '#' + active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function focusHeading() {
  const heading = root.querySelector('h1') ?? root.querySelector('h2, [role="heading"]') ?? root;
  if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

const controls = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';
let replayState = {};
let cleanup;

function render(navigating = false) {
  const route = location.hash.slice(1);
  const section = Object.hasOwn(views, route) ? route : 'home';
  const { lang, large, particles } = preferences;
  const reduced = motion.matches || preferences.reduced;
  const words = { ...copy[lang] };
  if (reduced) {
    words.watch = splitTimesLabel(lang);
    words.replay = words.watch;
  }
  const focused = document.activeElement;
  const restore = !navigating && root.contains(focused);
  const index = restore ? [...root.querySelectorAll(controls)].indexOf(focused) : -1;

  cleanup?.();
  cleanup = undefined;
  if (navigating) replayState = {};
  root.replaceChildren();
  document.documentElement.lang = lang;
  document.documentElement.toggleAttribute('data-large', large);
  document.body.toggleAttribute('data-reduced', reduced);
  document.body.toggleAttribute('data-particles', particles);
  updateNavigation(section, words);

  fields.lang.value = lang;
  fields.large.checked = large;
  if (motion.matches && focused === fields.reduced) fields.particles.focus();
  fields.reduced.checked = reduced;
  fields.reduced.disabled = motion.matches;
  fields.particles.checked = particles;
  dialog.querySelector('small').hidden = !motion.matches;

  const playerName = club?.activeName() ?? 'Pip';
  if (section === 'home') {
    root.append(home.content.cloneNode(true));
    root.querySelector('.cup-demo').textContent = words.runTitle(playerName);
    root.querySelector('.cup-pilot dd').textContent = playerName;
    club?.paintActiveAvatar?.(root.querySelector('.cup-portrait'));
  }
  translate(document, words);
  if (section !== 'home') {
    // The root rem already scales all views. Avoid a second multiplier in the modules.
    const options = { lang, large: false, reduced, particles, section, playerName };
    if (section === 'replay' || section === 'results') {
      options.settingsDialog = dialog;
      options.replayState = replayState;
    } else if (section === 'standings' || section === 'profile') {
      options.embedded = true;
      options.pipPortrait = './art/pip.webp';
    }
    cleanup = views[section](root, options);
  }

  if (navigating) {
    focusHeading();
    window.scrollTo(0, 0);
  } else if (restore) {
    const same = focused.id && document.getElementById(focused.id);
    const current = [...root.querySelectorAll(controls)];
    const next = same || (focused.matches('a[href]')
      ? current.find(control => control.href === focused.href)
      : current[index]);
    if (next?.localName === focused.localName) next.focus({ preventScroll: true });
    if (!root.contains(document.activeElement)) focusHeading();

    // A moved link or the heading replacing a missing control may be offscreen.
    if (!same && index >= 0 && document.activeElement !== current[index]) {
      document.activeElement.scrollIntoView({ block: 'nearest' });
    }
  }
}

// Club has already painted and focused its new section. Keep that view intact.
root.addEventListener('club-section', ({ detail }) => {
  const section = detail?.section;
  if (section !== 'standings' && section !== 'profile') return;
  if (document.body.dataset.section !== 'standings' && document.body.dataset.section !== 'profile') return;
  if (location.hash !== '#' + section) history.pushState(null, '', '#' + section);
  updateNavigation(section);
});

document.querySelector('.arcade-skip').addEventListener('click', () => root.focus());
document.querySelector('.arcade-gear').addEventListener('click', () => dialog.showModal());
dialog.addEventListener('change', ({ target }) => {
  preferences[target.name] = target === fields.lang ? target.value : target.checked;
  try {
    localStorage.setItem(storageKey, JSON.stringify(preferences));
  } catch {
    // Keep using these settings for this tab.
  }
  render();
});

motion.addEventListener('change', () => render());
window.addEventListener('hashchange', () => {
  if (dialog.open) dialog.close();
  render(true);
});

render();
