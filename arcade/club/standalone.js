// Plays the part of the parent app: owns the options, mounts the view, follows its section.
import { mount } from './view.js';

const root = document.querySelector('#club');
const options = document.querySelector('[data-options]');
let section = 'standings';

function show() {
  const { lang, large, reduced, particles } = options.elements;
  document.documentElement.lang = lang.value;
  mount(root, { lang: lang.value, large: large.checked, reduced: reduced.checked, particles: particles.checked, section });
}

options.addEventListener('change', show);
root.addEventListener('club-section', (event) => { section = event.detail.section; });
show();
