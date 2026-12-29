// Preview page only. The arcade shell calls mount() itself and does not load this file.
// Options can also start from the address, for example ?lang=fr&large=1&reduced=1&particles=0.
import { mount } from './view.js';

const main = document.querySelector('main');
const [lang, ...switches] = document.querySelectorAll('nav select, nav input');
const start = new URLSearchParams(location.search);

if (start.get('lang') === 'fr') lang.value = 'fr';
for (const input of switches) if (start.has(input.name)) input.checked = start.get(input.name) === '1';

function draw() {
  document.documentElement.lang = lang.value;
  mount(main, { lang: lang.value, ...Object.fromEntries(switches.map((input) => [input.name, input.checked])) });
}

document.querySelector('nav').addEventListener('change', draw);
draw();
