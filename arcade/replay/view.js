const copy = {
  en: {
    title: 'Prism Grotto', replay: 'Cup replay', results: 'Cup result', mock: 'Mock data',
    scene: 'Pip, an amber star bunny, floats above a glowing row of diamonds.',
    health: '90 HP', pause: 'Pause', resume: 'Resume', skip: 'Skip to result',
    again: 'Replay', home: 'Arcade home', rank: 'Rank', record: 'New personal best!',
    previous: 'Previous best', times: 'Split times', split: 'Split', finish: 'Finish',
    difference: 'Difference', faster: 'faster', slower: 'slower', versus: 'vs',
  },
  fr: {
    title: 'Grotte de prisme', replay: 'Rediffusion de la coupe', results: 'Résultat de la coupe',
    scene: 'Pip, un lapin étoilé couleur d’ambre, flotte au-dessus de losanges lumineux.',
    mock: 'Données fictives', health: '90 PV', pause: 'Pause', resume: 'Reprendre',
    skip: 'Passer au résultat', again: 'Revoir', home: 'Accueil de l’arcade', rank: 'Rang',
    record: 'Nouveau record personnel !', previous: 'Ancien record', times: 'Temps de passage',
    split: 'Passage', finish: 'Arrivée', difference: 'Écart', faster: 'd’avance',
    slower: 'de retard', versus: 'contre',
  },
};

// Each card compares Pip with the same fictional previous best.
const splits = [
  { time: '00:17.840', previous: '00:17.600', gap: '+0.240' },
  { time: '00:34.620', previous: '00:34.770', gap: '−0.150' },
  { time: '00:50.950', previous: '00:51.830', gap: '−0.880' },
  { time: '01:08.420', previous: '01:09.670', gap: '−1.250' },
];
const cardDuration = 3500;
const mounted = new WeakMap();
const pip = new URL('../art/pip.webp', import.meta.url);

const icons = {
  star: 'M12 0l3.6 7.7L24 9l-6.1 6 1.5 8.5-7.4-4-7.4 4L6.1 15 0 9l8.4-1.3Z',
  heart: 'M12 22 2 12C-4 4 6-2 12 5 18-2 28 4 22 12Z',
  pause: 'M5 3h5v18H5zm9 0h5v18h-5z',
  resume: 'M5 2v20l16-10Z',
  skip: 'M3 4v16l13-8Zm14 0h4v16h-4Z',
  again: 'M4.6 5.4 1 2v10h10L7 8a7 7 0 1 1-1 8H2a10.5 10.5 0 1 0 2.6-10.6Z',
  home: 'M1 11 12 1l11 10-2.6 2.6L19 12.3V22h-5v-7h-4v7H5v-9.7l-1.4 1.3Z',
};

function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="${icons[name]}"/></svg>`;
}

function cardsFor(lang, text) {
  const format = value => lang === 'fr' ? value.replace('.', ',') : value;
  return splits.map(({ time, previous, gap }, index) => {
    const slower = gap.startsWith('+');
    return {
      name: index === splits.length - 1 ? text.finish : `${text.split} ${index + 1}`,
      time: format(time),
      previous: format(previous),
      difference: `<span class="pc-gap${slower ? ' pc-slower' : ''}">
        <b>${format(gap)} s</b> ${slower ? text.slower : text.faster}</span>`,
    };
  });
}

function splitTable(cards, text) {
  return `
    <table class="pc-times">
      <caption>${text.times}</caption>
      <thead>
        <tr><th scope="col">${text.split}</th><th scope="col">Pip</th>
          <th scope="col" class="pc-wide">${text.previous}</th><th scope="col">${text.difference}</th></tr>
      </thead>
      <tbody>
        ${cards.map(card => `
          <tr>
            <th scope="row">${card.name}</th>
            <td>${card.time}<span class="pc-narrow">${text.versus} ${card.previous}</span></td>
            <td class="pc-wide">${card.previous}</td>
            <td>${card.difference}</td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

function scene(text, particles, result) {
  return `
    <div class="pc-scene">
      <div class="pc-lane"></div>
      <div class="pc-portrait">
        ${particles ? '<div class="pc-sparkles"></div>' : ''}
        <img src="${pip}" alt="${text.scene}" width="640" height="640">
      </div>
      ${particles && result ? '<div class="pc-confetti"></div>' : ''}
    </div>
    <div class="pc-name">${icon('star')} Pip <span>${icon('heart')} ${text.health}</span></div>`;
}

function finish(card, text) {
  return `
    <div class="pc-finish">
      <div class="pc-medal">${text.rank} <strong>4</strong></div>
      <div class="pc-record">
        <p>${text.record}</p>
        <strong class="pc-time">${card.time}</strong>
        ${card.difference}
        <p class="pc-previous">${text.previous} <b>${card.previous}</b></p>
      </div>
    </div>`;
}

function score(cards, index, text) {
  const card = cards[index];
  return `
    <div class="pc-steps" aria-hidden="true">
      ${cards.map((_, step) => `<i class="${step <= index ? 'pc-lit' : ''}"></i>`).join('')}
    </div>
    <div class="pc-card">
      <div>
        <p>${card.name}</p>
        <strong class="pc-time">${card.time}</strong>
      </div>
      <div>
        ${card.difference}
        <p class="pc-previous">${text.previous} <b>${card.previous}</b></p>
      </div>
    </div>`;
}

function actions(text, result, reduced) {
  if (result) {
    return `
      <a class="pc-action pc-primary" href="#replay">${icon('again')}${text.again}</a>
      <a class="pc-action" href="#home">${icon('home')}${text.home}</a>`;
  }
  return `
    ${reduced ? '' : `<button class="pc-action pc-primary" type="button">${icon('pause')}${text.pause}</button>`}
    <a class="pc-action${reduced ? ' pc-primary' : ''}" href="#results">${text.skip}${icon('skip')}</a>`;
}

function play(view, cards, text) {
  const panel = view.querySelector('.pc-score');
  const button = view.querySelector('button');
  const skip = view.querySelector('[href="#results"]');
  let index = 0;
  let remaining = cardDuration;
  let started;
  let timer;

  function schedule() {
    started = performance.now();
    timer = setTimeout(() => {
      if (index === cards.length - 1) {
        skip.click();
        return;
      }
      panel.innerHTML = score(cards, ++index, text);
      remaining = cardDuration;
      schedule();
    }, remaining);
  }

  function toggle() {
    const paused = view.classList.toggle('pc-paused');
    if (paused) {
      clearTimeout(timer);
      remaining = Math.max(0, remaining - (performance.now() - started));
    } else {
      schedule();
    }
    const label = paused ? 'resume' : 'pause';
    button.innerHTML = icon(label) + text[label];
  }

  button.addEventListener('click', toggle);
  schedule();
  return () => {
    clearTimeout(timer);
    button.removeEventListener('click', toggle);
  };
}

export function mount(root, { lang, large, reduced, particles, section }) {
  mounted.get(root)?.();
  const text = copy[lang];
  const cards = cardsFor(lang, text);
  const result = section === 'results';
  const animated = !result && !reduced;
  root.innerHTML = `
    <div class="prism-cup${large ? ' pc-large' : ''}${reduced ? ' pc-static' : ''}${result ? ' pc-result' : ''}" lang="${lang}">
      <header class="pc-heading">
        <h1><span class="pc-kicker">${text[section]}</span> <strong>${text.title}</strong></h1>
        <span class="pc-flag">${text.mock}</span>
      </header>
      <div class="pc-frame">
        <div class="pc-stage">
          ${scene(text, particles, result)}
          ${result ? finish(cards.at(-1), text) : ''}
        </div>
        <div class="pc-bar">
          ${animated ? `<div class="pc-score" role="status" aria-atomic="true">${score(cards, 0, text)}</div>` : ''}
          <div class="pc-actions">${actions(text, result, reduced)}</div>
        </div>
        ${animated ? '' : splitTable(cards, text)}
      </div>
    </div>`;

  const view = root.firstElementChild;
  const stop = animated ? play(view, cards, text) : null;
  function cleanup() {
    stop?.();
    view.remove();
    if (mounted.get(root) === cleanup) mounted.delete(root);
  }
  mounted.set(root, cleanup);
  return cleanup;
}
