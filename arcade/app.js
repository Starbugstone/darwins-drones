import { mount as mountReplay } from './replay/view.js';

const views = { replay: mountReplay, results: mountReplay };
let activeName = () => 'Pip';
if (new URLSearchParams(location.search).has('solo')) {
  for (const link of document.querySelectorAll('[data-optional]')) link.remove();
} else {
  for (const href of ['./tiles/style.css', './club/style.css']) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.append(link);
  }

  const [{ mount: mountTiles }, { mount: mountClub, activeName: clubName }] = await Promise.all([
    import('./tiles/view.js'),
    import('./club/view.js'),
  ]);
  views.tiles = mountTiles;
  views.standings = mountClub;
  views.profile = mountClub;
  activeName = clubName;
}

const copy = {
  en: {
    skip: 'Skip to content',
    navigation: 'Main navigation',
    arcade: 'Arcade',
    tiles: 'Studio',
    standings: 'Rankings',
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
    first: 'Prism',
    second: 'Grotto',
    watch: 'Watch replay',
    replay: 'Replay',
    results: 'Results',
    pilot: 'Pilot',
    rank: 'Rank',
    time: 'Best time',
    record: '01:08.420',
    gain: 'Time saved',
    saved: '1.250 s',
    previous: ' compared with 01:09.670',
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
    first: 'Grotte',
    second: 'des prismes',
    watch: 'Voir la rediffusion',
    replay: 'Rediffusion',
    results: 'Résultats',
    pilot: 'Pilote',
    rank: 'Rang',
    time: 'Meilleur temps',
    record: '01:08,420',
    gain: 'Temps gagné',
    saved: '1,250\u00a0s',
    previous: ' par rapport à 01:09,670',
    health: 'Vie',
    hp: 'PV',
  },
};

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

function updateNavigation(section) {
  const words = copy[preferences.lang];
  document.body.dataset.section = section;
  const title = section === 'home' ? words.first + ' ' + words.second : words[section];
  document.title = title + ' · Darwin’s Drones';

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
  updateNavigation(section);

  fields.lang.value = lang;
  fields.large.checked = large;
  if (motion.matches && focused === fields.reduced) fields.particles.focus();
  fields.reduced.checked = reduced;
  fields.reduced.disabled = motion.matches;
  fields.particles.checked = particles;
  dialog.querySelector('small').hidden = !motion.matches;

  const playerName = activeName();
  if (section === 'home') {
    root.append(home.content.cloneNode(true));
    root.querySelector('.cup-pilot dd').textContent = playerName;
  }
  translate(document, copy[lang]);
  if (section !== 'home') {
    // The root rem already scales all views. Avoid a second multiplier in the modules.
    const options = { lang, large: false, reduced, particles, section, playerName };
    if (section === 'replay' || section === 'results') {
      options.settingsDialog = dialog;
      options.replayState = replayState;
    }
    cleanup = views[section](root, options);
  }

  if (navigating) {
    focusHeading();
    window.scrollTo(0, 0);
  } else if (restore) {
    const same = focused.id && document.getElementById(focused.id);
    const next = same || root.querySelectorAll(controls)[index];
    next?.focus({ preventScroll: true });
    if (!root.contains(document.activeElement)) focusHeading();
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
