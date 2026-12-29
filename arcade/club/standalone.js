// Plays the part of the parent app: owns the options, mounts the view, follows its section.
import { mount } from './view.js';

const WORDS = {
  en: { title: 'Club demo', options: 'Preview options', language: 'Language', large: 'Large text', reduced: 'Reduced motion', particles: 'Particles' },
  fr: { title: 'Démo du club', options: 'Options d’aperçu', language: 'Langue', large: 'Grand texte', reduced: 'Animations réduites', particles: 'Particules' },
};

const root = document.querySelector('#club');
const options = document.querySelector('[data-options]');
let section = 'standings';

function show() {
  const { lang, large, reduced, particles } = options.elements;
  const words = WORDS[lang.value];
  document.documentElement.lang = lang.value;
  document.title = words.title;
  options.setAttribute('aria-label', words.options);
  for (const label of options.querySelectorAll('[data-text]')) label.textContent = words[label.dataset.text];
  mount(root, { lang: lang.value, large: large.checked, reduced: reduced.checked, particles: particles.checked, section });
}

options.addEventListener('change', show);
root.addEventListener('club-section', (event) => { section = event.detail.section; });
show();
