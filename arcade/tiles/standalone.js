// Preview page only. The arcade shell calls mount() itself and does not load this file.
// Options can also start from the address, for example ?lang=fr&large=1&reduced=1&particles=0.
import { COPY } from './copy.js';
import { mount } from './view.js';

const nav = document.querySelector('nav');
const main = document.querySelector('main');
const [lang, ...switches] = nav.querySelectorAll('select, input');
const start = new URLSearchParams(location.search);

if (start.get('lang') === 'fr') lang.value = 'fr';
for (const input of switches) if (start.has(input.name)) input.checked = start.get(input.name) === '1';

function draw() {
  const text = COPY[lang.value].preview;
  document.documentElement.lang = lang.value;
  document.title = text.title;
  nav.setAttribute('aria-label', text.options);
  for (const label of nav.querySelectorAll('[data-text]')) label.textContent = text[label.dataset.text];
  mount(main, { lang: lang.value, ...Object.fromEntries(switches.map((input) => [input.name, input.checked])) });
}

nav.addEventListener('change', draw);
draw();
