(() => {
  'use strict';

  // Two authored strips of illustration keys in milliseconds. No course data.
  const pip = [0, 17840, 34620, 50950, 68420];
  const ghost = [0, 17600, 34770, 51830, 69670];
  const gaps = ['0.000', '+0.240', '−0.150', '−0.880', '−1.250'];
  const duration = ghost[4];
  const speed = 4;
  const standings = [
    ['Brio', 65310, 96],
    ['Quill', 66180, 88],
    ['Saffron', 67940, 100],
    ['Pip', pip[4], 90],
    ['Marble', 69050, 72],
    ['Ziggy', 70760, 84],
    ['Onyx', 72230, 61],
    ['Wick', 74900, 78],
  ];
  const finishHealth = standings[3][2];
  const mounted = new WeakMap();

  const copy = {
    en: {
      title: 'Prism Grotto', kicker: 'Checkpoint replay', mock: 'Scripted replay · Mock data',
      scene: 'Pip on the upper lane and a translucent ghost below pass four equally spaced gates in a crystal cavern.',
      hp: 'HP', previous: 'Previous best', time: 'Time', rank: 'Rank', name: 'Pilot',
      finishHP: `${finishHealth} HP at finish`, missingHP: 'HP not recorded',
      start: 'Start', split: 'Split', finish: 'Finish', best: 'New personal best', gap: 'Gap',
      ahead: 'Ahead', behind: 'Behind', level: 'Even', lead: 'Pip takes the lead',
      standings: 'Standings', compare: 'Split comparison', gain: 'Biggest gain',
      interval: 'Split 2 to split 3', seconds: '0.730 s faster',
      play: 'Play', pause: 'Pause', resume: 'Resume', skip: 'Skip to result', replay: 'Replay',
      back: 'Previous split', next: 'Next split', reset: 'Back to start', static: 'Still frames',
      seek: 'Replay position', of: 'of',
      countdown: 'Countdown', upcoming: 'Next', waiting: 'Pip has finished. The ghost is still moving.',
    },
    fr: {
      title: 'Grotte des prismes', kicker: 'Rediffusion par passage', mock: 'Rediffusion scénarisée · Données fictives',
      scene: 'Dans une grotte de cristal, Pip en haut et son fantôme translucide en bas franchissent quatre portes équidistantes.',
      hp: 'PV', previous: 'Ancien record', time: 'Temps', rank: 'Rang', name: 'Pilote',
      finishHP: `${finishHealth} PV à l’arrivée`, missingHP: 'PV non enregistrés',
      start: 'Départ', split: 'Passage', finish: 'Arrivée', best: 'Nouveau record personnel', gap: 'Écart',
      ahead: 'En avance', behind: 'En retard', level: 'À égalité', lead: 'Pip prend la tête',
      standings: 'Classement', compare: 'Comparaison des temps', gain: 'Meilleur gain',
      interval: 'Du passage 2 au passage 3', seconds: '0,730 s de mieux',
      play: 'Lire', pause: 'Pause', resume: 'Reprendre', skip: 'Passer au résultat', replay: 'Revoir',
      back: 'Passage précédent', next: 'Passage suivant', reset: 'Retour au départ', static: 'Images fixes',
      seek: 'Position de lecture', of: 'sur',
      countdown: 'Compte à rebours', upcoming: 'À suivre', waiting: 'Pip a terminé. Le fantôme continue.',
    },
  };

  const paths = {
    play: 'M6 4v16l13-8Z', pause: 'M5 4h5v16H5zm9 0h5v16h-5z',
    back: 'M4 4h3v16H4zm16 0L8 12l12 8z', next: 'M17 4h3v16h-3zM4 4v16l12-8z',
    skip: 'M2 5v14l9-7zm10 0v14l9-7z',
    replay: 'M4 5 1 2v10h10L7 8a7 7 0 1 1-1 8H2A10.5 10.5 0 1 0 4 5Z',
    heart: 'M12 22 2 12C-4 4 6-2 12 5 18-2 28 4 22 12Z',
    star: 'm12 1 3.5 7 7.5 1-5.5 5.5 1.5 8-7-4-7 4 1.5-8L1 9l7.5-1Z',
    ghost: 'M4 21V10a8 8 0 0 1 16 0v11l-4-3-4 3-4-3ZM8 9v4h2V9Zm6 0v4h2V9Z',
    podium: 'M1 11h6v10H1zM9 3h6v18H9zm8 12h6v6h-6z',
    splits: 'M2 4h4v4H2zm7 0h13v4H9zM2 10h4v4H2zm7 0h13v4H9zM2 16h4v4H2zm7 0h13v4H9z',
  };

  function icon(key) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24"><path fill-rule="evenodd" d="${paths[key]}"/></svg>`;
  }

  function clock(ms, lang) {
    const minutes = Math.floor(ms / 60000);
    const seconds = String(Math.floor(ms / 1000) % 60).padStart(2, '0');
    return `0${minutes}:${seconds}${lang === 'fr' ? ',' : '.'}${String(ms % 1000).padStart(3, '0')}`;
  }

  function splitName(i, t) {
    return [t.start, `${t.split} 1`, `${t.split} 2`, `${t.split} 3`, t.finish][i];
  }

  function gap(i, t, lang) {
    const label = i === 0 ? t.level : i === 1 ? t.behind : t.ahead;
    const value = lang === 'fr' ? gaps[i].replace('.', ',') : gaps[i];
    return `<span class="dd-gap" data-behind="${i === 1}"><b>${value} s</b> ${label}</span>`;
  }

  function ribbon(name) {
    return `<div class="dd-lane dd-${name}" data-lane="${name}">
      <div class="dd-light"></div>
      ${[1, 2, 3, 4].map(i => `<i data-gem="${name}-${i}" style="left:${25 * i}%"></i>`).join('')}
      <img src="../arcade/art/pip.webp" alt="" width="1152" height="1152">
    </div>`;
  }

  function scene() {
    return `<div class="dd-scene">
      <div class="dd-legend">
        <span>${icon('star')} Pip <b>${icon('heart')} <span data-label="finishHP"></span></b></span>
        <span>${icon('ghost')}<span data-label="previous"></span></span>
      </div>
      <div class="dd-cave" role="img">
        <div class="dd-track" aria-hidden="true">
          ${[1, 2, 3, 4].map(i => `<div class="dd-gate" style="left:${25 * i}%" data-gate="${i}">
            <b>0${i}</b></div>`).join('')}
          ${ribbon('pip')}${ribbon('ghost')}
        </div>
        <strong class="dd-count" hidden></strong>
      </div>
    </div>`;
  }

  function tables(t, lang) {
    const hpLabel = `<small aria-hidden="true">${t.hp}</small>`;
    const missingHP = `<td aria-label="${t.missingHP}" title="${t.missingHP}">${hpLabel}—</td>`;
    const times = [1, 2, 3, 4].map(i => `
      <tr data-row="${i}">
        <th scope="row">${splitName(i, t)}${i === 2 ? `<small>${t.lead}</small>` : ''}</th>
        <td><small aria-hidden="true">Pip</small>${clock(pip[i], lang)}</td>
        <td><small aria-hidden="true">${t.previous}</small>${clock(ghost[i], lang)}</td>
        ${i === 4 ? `<td>${hpLabel}${finishHealth}</td>` : missingHP}
        <td><small aria-hidden="true">${t.gap}</small>${gap(i, t, lang)}</td>
      </tr>`).join('');
    const places = standings.map(([name, time, hp], i) => `
      <tr${i === 3 ? ' class="dd-highlight"' : ''}>
        <td><b>${i + 1}</b></td><th scope="row">${name}</th>
        <td>${clock(time, lang)}</td><td>${hp}</td>
      </tr>`).join('');
    return `<section class="dd-panel dd-comparison">
        <table>
          <caption>${icon('splits')}${t.compare}</caption>
          <thead><tr><th scope="col">${t.split}</th><th scope="col">Pip</th>
            <th scope="col">${t.previous}</th><th scope="col">${t.hp}</th><th scope="col">${t.gap}</th></tr></thead>
          <tbody>${times}</tbody>
        </table>
        <p class="dd-gain">${icon('star')} <b>${t.gain}</b> <span>${t.interval} · ${t.seconds}</span></p>
      </section>
      <section class="dd-panel dd-standings">
        <table>
          <caption>${icon('podium')}${t.standings}</caption>
          <thead><tr><th scope="col">${t.rank}</th><th scope="col">${t.name}</th>
            <th scope="col">${t.time}</th><th scope="col">${t.hp}</th></tr></thead>
          <tbody>${places}</tbody>
        </table>
      </section>`;
  }

  function controls() {
    return `<div class="dd-status" role="status" aria-atomic="true"></div>
      <div class="dd-controls">
        <div class="dd-progress">
          <span class="dd-elapsed"></span>
          <input type="range" min="0" max="${duration}" step="1" value="0" data-action="seek">
          <span class="dd-duration"></span>
          <b class="dd-rate"></b>
        </div>
        <div class="dd-actions">
          <button type="button" class="dd-primary"></button>
          <button type="button" data-action="back">${icon('back')}</button>
          <button type="button" data-action="next">${icon('next')}</button>
          <button type="button" data-action="skip"><span data-label="skip"></span>${icon('skip')}</button>
        </div>
      </div>`;
  }

  // Subtle easing within each quarter of the illustration. Each key lands exactly
  // on its labelled gate, including Pip's finish before the ghost catches up.
  function frame(keys, ms) {
    const index = keys.findLastIndex(time => time <= ms);
    if (index === 4) return { index, percent: 100 };
    const f = (ms - keys[index]) / (keys[index + 1] - keys[index]);
    const eased = 0.8 * f + 0.2 * f * f * (3 - 2 * f);
    return { index, percent: 25 * (index + eased) };
  }

  function mount(root, ctx) {
    mounted.get(root)?.destroy();
    root.innerHTML = `<div class="dd-replay">
      <div class="dd-sheet">
        <div><p data-label="kicker"></p><h1 data-label="title"></h1></div>
        <strong data-label="mock"></strong>
        <div class="dd-layout">
          <div class="dd-panel dd-player">${scene()}${controls()}</div>
          <div class="dd-tables"></div>
        </div>
      </div>
    </div>`;
    const view = root.firstElementChild;
    const get = selector => view.querySelector(selector);
    const slider = get('input');
    const primary = get('.dd-primary');
    const countdown = get('.dd-count');
    const elapsed = get('.dd-elapsed');
    const back = get('[data-action="back"]');
    const next = get('[data-action="next"]');
    const skip = get('[data-action="skip"]');
    const gates = [1, 2, 3, 4].map(i => get(`[data-gate="${i}"]`));
    const lanes = [['pip', pip], ['ghost', ghost]].map(([name, keys]) => ({
      keys, lane: get(`[data-lane="${name}"]`),
      gems: [1, 2, 3, 4].map(i => get(`[data-gem="${name}-${i}"]`)),
    }));

    let lang, t, reduced;
    let position = 0;
    let lastSplit = -1;
    let running = false;
    let request, lastTick;
    let destroyed = false;

    function snapshot(i) {
      lastSplit = i;
      const title = i === 4 ? t.best : splitName(i, t);
      const note = i === 4 ? `${t.rank} 4 / 8 · ${finishHealth} ${t.hp}` : i === 2 ? t.lead : t.gap;
      get('.dd-status').innerHTML = `
        <div><span>${title}</span><strong>${clock(pip[i], lang)}</strong></div>
        <div><span>${t.previous}</span><b>${clock(ghost[i], lang)}</b></div>
        <div><span>${note}</span>${gap(i, t, lang)}</div>`;
      gates.forEach((gate, n) => {
        gate.classList.toggle('dd-passed', n < i);
        get(`[data-row="${n + 1}"]`).classList.toggle('dd-highlight', n + 1 === i);
      });
    }

    // Keep the description valid throughout each interval, even on focus changes.
    // The native range value and visible clock still track every frame.
    function spokenPosition() {
      if (!running) return `${elapsed.textContent} ${t.of} ${clock(duration, lang)}`;
      if (position < 0) return t.countdown;
      if (lastSplit === 4) return t.waiting;
      return `${t.upcoming} · ${splitName(lastSplit + 1, t)}`;
    }

    function draw() {
      const ms = Math.max(0, Math.floor(position));
      countdown.hidden = position >= 0;
      if (!countdown.hidden) countdown.textContent = Math.ceil(-position / (speed * 500));
      for (const { lane, keys, gems } of lanes) {
        const { index, percent } = frame(keys, ms);
        lane.style.setProperty('--at', `${percent}%`);
        gems.forEach((gem, n) => {
          gem.classList.toggle('dd-lit', n < index);
          // A single halo, keyed to the same clock, freezes with Pause.
          const age = (ms - keys[n + 1]) / (speed * 550);
          gem.style.setProperty('--flare', reduced || age < 0 ? 0 : Math.max(0, 1 - age));
        });
        if (keys === pip && index !== lastSplit) snapshot(index);
      }
      elapsed.textContent = clock(ms, lang);
      slider.value = ms;
      const atStart = String(ms === 0);
      if (back.getAttribute('aria-disabled') !== atStart) back.setAttribute('aria-disabled', atStart);
      const spoken = spokenPosition();
      if (slider.getAttribute('aria-valuetext') !== spoken) slider.setAttribute('aria-valuetext', spoken);
      slider.style.setProperty('--progress', `${100 * ms / duration}%`);
    }

    function buttons() {
      const done = position === duration;
      const action = reduced ? 'reset' : running ? 'pause' : done ? 'replay' : position === 0 ? 'play' : 'resume';
      const glyph = { reset: 'replay', resume: 'play' }[action] || action;
      primary.dataset.action = action;
      primary.innerHTML = icon(glyph) + t[action];
      primary.setAttribute('aria-disabled', String(reduced && position === 0));
      next.setAttribute('aria-disabled', String(done));
      skip.setAttribute('aria-disabled', String(done));
    }

    function pause() {
      if (running) seek(position);
    }

    function seek(ms) {
      if (running) cancelAnimationFrame(request);
      running = false;
      position = ms;
      draw();
      buttons();
    }

    function tick(now) {
      if (!running) return;
      if (!view.isConnected || !view.getClientRects().length || document.hidden) return pause();
      position = Math.min(duration, position + Math.max(0, now - lastTick) * speed);
      lastTick = now;
      if (position === duration) return pause();
      draw();
      request = requestAnimationFrame(tick);
    }

    function play() {
      if (running || reduced || document.hidden) return;
      if (position === 0 || position === duration) position = -3 * 500 * speed;
      running = true;
      lastTick = performance.now();
      draw();
      buttons();
      request = requestAnimationFrame(tick);
    }

    function click(event) {
      const button = event.target.closest('button');
      if (!button || button.getAttribute('aria-disabled') === 'true') return;
      switch (button.dataset.action) {
        case 'play': case 'resume': case 'replay': play(); break;
        case 'pause': pause(); break;
        case 'reset': seek(0); break;
        case 'back': seek(pip.slice(0, 4).findLast(time => time < Math.floor(position))); break;
        case 'next': seek(pip.slice(1, 4).find(time => time > position) ?? duration); break;
        case 'skip': seek(duration); break;
      }
    }

    function refresh() {
      if (destroyed) return;
      lang = ctx.lang === 'fr' ? 'fr' : 'en';
      t = copy[lang];
      reduced = Boolean(ctx.reduced);
      if (reduced) {
        pause();
        position = Math.max(0, position);
      }
      view.lang = lang;
      view.classList.toggle('dd-large', Boolean(ctx.large));
      for (const node of view.querySelectorAll('[data-label]')) node.textContent = t[node.dataset.label];
      get('.dd-cave').setAttribute('aria-label', t.scene);
      get('.dd-tables').innerHTML = tables(t, lang);
      get('.dd-duration').textContent = clock(duration, lang);
      get('.dd-rate').textContent = reduced ? t.static : `${speed}×`;
      slider.setAttribute('aria-label', t.seek);
      for (const button of [back, next]) {
        button.title = t[button.dataset.action];
        button.setAttribute('aria-label', button.title);
      }
      lastSplit = -1;
      draw();
      buttons();
    }

    const scrub = () => seek(Number(slider.value));
    const visibility = () => { if (document.hidden) pause(); };
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      pause();
      view.removeEventListener('click', click);
      slider.removeEventListener('input', scrub);
      document.removeEventListener('visibilitychange', visibility);
      globalThis.removeEventListener('pagehide', pause);
      view.remove();
      mounted.delete(root);
    }

    view.addEventListener('click', click);
    slider.addEventListener('input', scrub);
    document.addEventListener('visibilitychange', visibility);
    globalThis.addEventListener('pagehide', pause);
    const api = { refresh, destroy, pause };
    mounted.set(root, api);
    refresh();
    return api;
  }

  globalThis.DDReplay = { mount };
})();
