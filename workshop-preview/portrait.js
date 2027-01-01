// The four bodies share Pip's face and the 1152 × 1152 portrait frame.
(() => {
  'use strict';

  // From the sunlit edge to the deepest shade. The scarf, pin and paw prints
  // keep their own colours so they read across all four looks.
  const palettes = {
    sunrise: ['fff3af', 'ffcb5b', 'ff9331', 'e2540d', '942129'],
    lagoon:  ['caffff', '45ebff', '0eaeff', '1952d9', '2b166e'],
    orchid:  ['ffe2ff', 'ee96ff', 'c65af7', '842cce', '481679'],
    mint:    ['e2ffbc', '78ffbd', '25deae', '009491', '114375'],
  };
  let instance = 0;

  // Only game callers pass the accessory approved for display. A saved
  // look on its own (including in the standalone previews) gets starters.
  function render(look, allowedAccessory) {
    const reward = allowedAccessory === look?.accessory ? allowedAccessory : undefined;
    const knit = reward === 'scarf';
    const key = look?.palette;
    const tones = typeof key === 'string' && Object.hasOwn(palettes, key)
      ? palettes[key] : palettes.sunrise;
    const wink = look?.expression === 'wink';
    const grin = look?.expression === 'grin';
    const wow = look?.expression === 'wow';
    const ink = '#241344';
    const prefix = 'dd-pip-' + ++instance + '-';
    const defs = [];

    function gradient(type, attributes, colors) {
      const id = prefix + defs.length;
      const stops = colors.map((color, i) =>
        `<stop offset="${i / (colors.length - 1)}" stop-color="#${color}"/>`
      ).join('');
      defs.push(`<${type} id="${id}" ${attributes}>${stops}</${type}>`);
      return `url(#${id})`;
    }
    const linear = (...colors) => gradient('linearGradient', 'x2="0" y2="1"', colors);
    const radial = (x, y, r, ...colors) =>
      gradient('radialGradient', `cx="${x}" cy="${y}" r="${r}"`, colors);

    const honey = radial(.38, -.12, 1.16, ...tones);
    const cheek = radial(.44, -.12, 1.13, ...tones);
    const inside = radial(.4, 0, 1, 'ffc196', 'ff7a66', 'ec3c58');
    const berry = radial(.55, -.08, 1.1, 'ffb49a', 'ff476b', 'ee084b', 'a60049', '570747');
    const cloth = knit ? radial(.55, -.08, 1.1, '4597ca', '285890', '132e60', '0a1643')
      : look?.scarf === 'clover' ? radial(.55, -.08, 1.1, 'd5ffb3', '30e59f', '00a786', '074267')
      : look?.scarf === 'violet' ? radial(.55, -.08, 1.1, 'ffe1ff', 'c48bff', '834aea', '3b197c')
      : look?.scarf === 'honey' ? radial(.55, -.08, 1.1, 'ffffab', 'ffcc30', 'eb7309', '982947') : berry;
    const gold = linear('ffffbf', 'ffdb4b', 'ffae14', 'eb6910');
    const ice = linear('ecffff', '6efffa', '35eaff', '518aff');
    const glass = radial(.48, .54, .62, '040333', '100747', '20106b', '573097');
    const shine = linear('ffffff', 'fff5d5', 'ffcb87');
    const pink = linear('ff98a0', 'ff496d', 'eb2b63');
    const glow = radial(.5, .5, .5, '06edffb0', '00c8ff55', '009dff00');
    const glint = (x, y, s, color = '#fffce1') =>
      `<path transform="translate(${x} ${y}) scale(${s})" fill="${color}"
        d="M0-32C5-8 7-6 23 0 7 6 5 8 0 32-5 8-7 6-23 0-7-6-5-8 0-32Z"/>`;

    function star(x, y, size, angle) {
      return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${size})">
        <path fill="${gold}" stroke="#8a3041" stroke-width="9"
          d="M-11-68Q0-90 11-68L30-37 66-31Q87-27 72-10L46 17 51 54Q53 76 33 67L0 51-33 67Q-53 76-51 54L-46 17-72-10Q-87-27-66-31L-30-37Z"/>
        <path fill="#fff394" d="M0-72 26-30 69-22 0 4-69-22-26-30Z"/>
        <path fill="#ffc52d" d="M0-72V4L26-30ZM0 4 41 16 45 63Z"/>
        <path fill="#ffe569" d="M0 4-45 63-41 16Z"/>
        <path fill="#fff" d="M-58-20Q-38-31-23-23T-58-20"/>
        <path fill="none" stroke="#fff9cd" stroke-width="5" d="M-22-33-5-65Q0-74 5-65"/>
      </g>`;
    }

    function pin() {
      const shape = look?.badge === 'heart'
        ? `<path fill="${pink}" d="M0 72C-149-17-48-104 0-48 48-104 149-17 0 72Z"/>
           <path stroke="white" fill="none" d="M-54-16Q-52-43-30-42"/>`
        : look?.badge === 'bolt'
        ? `<path fill="${gold}" d="M-12-79H47L11-20H69L-40 83-16 13H-64Z"/>
           <path fill="#fff394" stroke="none" d="M-7-68H26L-25 3H-47Z"/>`
        : look?.badge === 'gem'
        ? `<path fill="${ice}" d="M-80-21-46-63H46L80-21 0 77Z"/>
           <path stroke="#bfffff" stroke-width="7" fill="#42a7fe" d="M-73-21H73M0 68-34-21 0-56 34-21Z"/>` : '';
      return shape ? `<g transform="translate(568 851) rotate(-14)" stroke="${ink}" stroke-width="10">
        ${shape}${glint(37, -40, .7, 'white')}</g>` : star(568, 851, .96, -14);
    }

    function antennae() {
      let ear;
      if (look?.chassis === 'scout') {
        ear = `<circle r="141" fill="${honey}" stroke="${ink}" stroke-width="13"/>
          <circle r="102" fill="${glass}" stroke="#fff3cd" stroke-width="8"/>
          <circle r="81" fill="#25bfad" stroke="#80ffec" stroke-width="9"/>
          <circle cy="3" r="52" fill="${ice}" stroke="#167389" stroke-width="10"/>
          <path stroke="white" stroke-width="12" d="M-27-6Q-20-30 6-27"/>`;
      } else if (look?.chassis === 'racer') {
        ear = `<path fill="${honey}" stroke="${ink}" stroke-width="14" d="M-133 104Q-43-90 188-198 202-203 195-174L98 150Z"/>
          <path fill="${glass}" stroke="#fff4b1" stroke-width="9" d="M-73 98Q6-40 143-132L63 121Z"/>
          <path stroke="#ff6f68" stroke-width="24" d="M-19 53 89-62 55 58M-41 110 67 28 51 115"/>`;
      } else if (look?.chassis === 'acrobat') {
        ear = [-18, 19, 57].map((angle, i) => `<g transform="translate(-36 121) rotate(${angle})">
          <path stroke="${ink}" stroke-width="13" fill="${honey}" d="M-49 14C-137-310 109-354 54-59Q43 1 0 39Z"/>
          <path fill="${i === 1 ? ice : pink}" stroke="#ffcded" stroke-width="9" d="M-12-22Q-85-231 2-217 52-167-12-22Z"/>
          <ellipse cx="-23" cy="-180" rx="8" ry="15" fill="white"/></g>`).join('');
      } else return pipEars;
      return `<g transform="translate(225 305) scale(-.91 .95) rotate(3)">${ear}</g>
        <g transform="translate(688 263) rotate(8)">${ear}</g>`;
    }

    const pipEars = `
      <path fill="${honey}" stroke="${ink}" stroke-width="12"
        d="M283 404C230 285 233 240 186 187 107 99 180 38 257 61 364 91 352 251 379 367Z"/>
      <path fill="${inside}" stroke="#${tones[0]}" stroke-width="9"
        d="M171 92C202 51 275 85 298 143 320 198 317 332 294 337 268 343 244 246 220 205 201 172 142 132 171 92Z"/>
      <path fill="none" stroke="#fff" stroke-width="10" opacity=".6" d="M215 66Q292 58 324 152"/>
      <path fill="none" stroke="#bfffff" stroke-width="10" d="M160 137C178 182 212 180 246 294"/>
      <path fill="${honey}" stroke="${ink}" stroke-width="12"
        d="M516 351C541 188 623 104 747 105 831 106 870 208 847 291 830 352 774 276 744 266 712 255 671 307 637 369Z"/>
      <path fill="${inside}" stroke="#${tones[0]}" stroke-width="9"
        d="M572 280C572 188 655 124 732 128 798 131 825 202 825 267 825 318 767 233 723 234 658 235 573 335 572 280Z"/>
      <path fill="none" stroke="#fff" opacity=".78" stroke-width="9" d="M637 137Q712 93 771 117"/>
      <path fill="none" stroke="#baffff" stroke-width="10" d="M819 150Q865 225 844 289"/>`;

    function pom(x, y) {
      return `<g transform="translate(${x} ${y})">
        <circle r="49" fill="${shine}" stroke="${ink}" stroke-width="11"/>
        <path stroke="#fff" stroke-width="10" d="M-31-9Q-25-27-4-31M-13 0Q-7-12 9-16"/>
        <path stroke="#e9b875" stroke-width="9" d="M1 30Q24 29 31 7"/>
      </g>`;
    }

    const scarf = `
      <path stroke="${ink}" stroke-width="12" fill="${cloth}"
        d="M690 790C815 716 847 796 997 759L1046 717C910 757 977 635 817 652L687 700Z"/>${knit ? `
      <path fill="${ice}" d="M832 651Q867 696 853 760L890 765Q905 699 870 655Z"/>
      <path fill="${shine}" d="M909 672Q931 710 924 767L949 766Q957 727 935 696Z"/>
      ${pom(1026, 742)}` : `
      <path fill="#ffb84d" d="M921 710Q945 752 959 765L980 761Q940 730 938 718ZM952 725L991 758 1002 750 965 727Z"/>`}
      <path stroke="${ink}" stroke-width="12" fill="${cloth}"
        d="M732 624C789 538 883 529 939 560 988 588 1013 509 1076 494 1121 639 1000 719 922 690 859 667 825 638 745 703Z"/>${knit ? `
      <path fill="${ice}" d="M848 549Q823 600 830 658L875 669Q862 607 891 548ZM971 568Q978 624 1009 675L1047 640Q1014 598 1010 543Z"/>
      <path fill="${shine}" d="M917 555Q894 624 912 686L943 693Q923 635 946 564Z"/>
      <path stroke="#83daff" stroke-width="8" d="M803 570Q847 538 897 554"/>
      ${pom(1060, 532)}` : `
      <path fill="#ffb951" d="M998 549L1015 534Q1034 575 1071 610L1055 636Q1023 601 998 549ZM1024 526L1034 519Q1057 554 1084 578L1081 594Q1043 559 1024 526Z"/>
      <path fill="none" stroke="#ffb9ac" stroke-width="9" opacity=".72" d="M814 563Q874 534 934 566"/>
      <path fill="#ffd7b1" d="M1037 528Q1054 512 1070 509 1064 520 1037 528"/>`}
      <path fill="${cheek}" stroke="${ink}" stroke-width="12"
        d="M371 865Q349 1019 525 1003 683 988 657 839Z"/>
      <path fill="${glass}" stroke="${ink}" stroke-width="9" d="M403 966Q487 923 650 932 632 990 521 1004 440 1011 403 966Z"/>
      <ellipse cx="535" cy="989" rx="83" ry="15" transform="rotate(-8 535 989)" fill="${ice}"/>
      <g transform="rotate(-8 539 1047)">
        <ellipse cx="539" cy="1050" rx="91" ry="20" stroke="#2f53c6" stroke-width="16"/>
        <ellipse cx="539" cy="1044" rx="91" ry="20" stroke="${ice}" stroke-width="13"/>
      </g>
      ${glint(510, 1063, .92)}
      <path stroke="${ink}" stroke-width="12" fill="${cloth}"
        d="M375 803C340 805 332 842 350 859 340 940 548 894 641 870 709 899 762 820 687 757Z"/>${knit ? `
      <path stroke="${ice}" stroke-width="24" d="M359 847Q492 870 712 818"/>
      <path stroke="${shine}" stroke-width="13" d="M372 877Q501 899 693 845"/>` : `
      <path fill="#6c0646" d="M350 855Q412 860 504 843L543 859Q401 857 350 855"/>
      <path fill="none" stroke="#ffa4b1" stroke-width="11" opacity=".83" d="M362 836Q370 825 405 824"/>`}`;

    const faceShape = 'M143 601C136 489 238 435 398 414 560 392 638 425 648 551 662 674 577 726 413 750 219 777 150 727 143 601Z';
    const head = `
      <path fill="${cheek}" stroke="${ink}" stroke-width="13"
        d="M110 617C95 464 215 354 406 331 624 303 771 364 803 564 829 732 699 797 516 802 362 808 337 863 206 790 144 756 115 693 110 617Z"/>
      <path fill="#fff" opacity=".52" d="M362 347Q510 312 599 359Q481 337 362 347"/>
      <ellipse cx="257" cy="402" rx="24" ry="7" fill="${shine}" transform="rotate(-20 257 402)"/>
      <circle cx="298" cy="389" r="7" fill="${shine}"/>
      <path fill="#b9ffff" d="M162 455Q96 602 175 756C96 690 98 539 162 455M643 355Q758 386 794 557C755 454 674 420 643 355"/>
      <path fill="none" stroke="white" opacity=".8" stroke-width="9" d="M677 380Q748 422 770 492"/>
      <path fill="#ffcff5" opacity=".35" d="M606 774Q738 733 786 653 755 739 606 774"/>
      <path d="${faceShape}" stroke="#${tones[1]}" stroke-width="30"/>
      <path d="${faceShape}" stroke="#${tones[4]}" stroke-width="18" transform="translate(0 -3)"/>
      <path d="${faceShape}" fill="${glass}" stroke="#180834" stroke-width="8"/>
      <path fill="#a986ff" opacity=".21" d="M236 727C348 749 533 704 609 656 540 736 324 767 236 727"/>
      <path fill="#cdc8ff" d="M198 505C236 459 313 453 278 470 245 487 190 517 198 505"/>
      <ellipse cx="304" cy="458" rx="8" ry="6" fill="#cccaff" transform="rotate(-24 304 458)"/>
      ${glint(700, 484, 1.1, shine)}
      <circle cx="700" cy="440" r="8" fill="${shine}"/>
      <circle cx="705" cy="527" r="5" fill="${shine}"/>`;

    function eye(x, y, tilt, closed) {
      return `<g transform="translate(${x} ${y}) rotate(${tilt})">
        <ellipse rx="94" ry="${closed ? 70 : 119}" fill="${glow}"/>
        ${grin ? `
          <path stroke="#11bfff" opacity=".24" stroke-width="46" d="M-47 10Q-4-78 47 10"/>
          <path stroke="${ice}" stroke-width="29" d="M-47 10Q-4-78 47 10"/>
        ` : closed ? `
          <path stroke="#11bfff" opacity=".24" stroke-width="40" d="M37-26Q-11-18-43 13 4 3 39 24"/>
          <path stroke="${ice}" stroke-width="24" d="M37-26Q-11-18-43 13 4 3 39 24"/>
          ${glint(75, -44, .8)}
        ` : `
          <g transform="scale(${wow ? '1.46 1.12' : '1'})">
            <rect x="-34" y="-62" width="68" height="124" rx="34" ry="55" fill="${ice}"/>
            <ellipse cx="-11" cy="-29" rx="12" ry="15" fill="white"/>
            ${wow ? glint(13, 17, .7, '#fff') : ''}
          </g>
        `}
      </g>`;
    }

    function blush(x, y) {
      return `<g transform="translate(${x} ${y}) rotate(-11)">
        <ellipse rx="34" ry="19" fill="${pink}"/>
        <path stroke="#ffc2a3" stroke-width="6" d="M-5-7-10 5M10-7 5 5"/>
      </g>`;
    }
    const expression = `
      ${eye(254, 576, -3, false)}
      ${eye(489, 542, -9, wink)}
      ${blush(221, 668)}${blush(566, 620)}
      <g transform="translate(375 631) rotate(-12)">
        ${wow ? `
          <ellipse rx="35" ry="45" fill="#390535" stroke="#ff986f" stroke-width="12"/>
          <path fill="${pink}" d="M-24 21Q-9 5 24 18C17 44-12 47-24 21"/>
        ` : grin ? `
          <path fill="#430732" stroke="#ff956e" stroke-width="12" d="M-72-19Q0 3 72-19 58 61 0 63T-72-19Z"/>
          <path fill="${pink}" d="M-40 30Q-3 7 44 29 10 84-40 30Z"/>
        ` : wink ? `
          <path fill="#430732" stroke="#ff956e" stroke-width="11"
            d="M-59-14Q-22 8 57-30C45 54-31 63-59-14Z"/>
          <path fill="${pink}" stroke="#ffaf93" stroke-width="4"
            d="M-14 17Q7 6 44 5C52 60 7 70-14 17Z"/>
          <path stroke="#c11854" stroke-width="5" d="M19 11 22 24"/>
        ` : `
          <path fill="#4a0735" stroke="#ff976b" stroke-width="11"
            d="M-56-22Q-3-7 56-23C52 9 29 38 1 38S-49 10-56-22Z"/>
          <path fill="${pink}" d="M-31 12Q-10-1 35 6C20 37-13 43-31 12"/>
        `}
      </g>`;

    function paw(x, y, angle, side) {
      const rim = look?.chassis === 'scout'
        ? `<ellipse cy="-5" rx="128" ry="93" fill="#36dfb8" stroke="${ink}" stroke-width="13"/>`
        : look?.chassis === 'racer'
        ? `<path fill="${glass}" stroke="${ink}" stroke-width="11" d="M-86-52V62Q0 106 86 62V-52Z"/>
           <path stroke="#ff805f" stroke-width="16" d="M-76 53Q0 89 76 53"/>`
        : look?.chassis === 'acrobat'
        ? `<path fill="${pink}" stroke="${ink}" stroke-width="10" transform="scale(${side} 1)" d="M46 8Q182 65 155-97 92-61 46-54Z"/>` : '';
      return `<g transform="translate(${x} ${y}) rotate(${angle})">
        ${rim}
        <path fill="${honey}" stroke="${ink}" stroke-width="12"
          d="M-106 0C-108-101 101-110 105-7Q107 54 0 57T-106 0Z"/>
        <path fill="${glass}" d="M-99 18Q0 42 100 12C81 66-70 74-99 18"/>
        <path stroke="#80eeff" stroke-width="7" d="M-44 51Q-2 60 39 51"/>
        <ellipse cx="-47" cy="-55" rx="14" ry="6" fill="${shine}"/>
        <g transform="translate(5 -10) rotate(-8)">
          <ellipse rx="49" ry="45" fill="#160735" stroke="#${tones[4]}" stroke-width="5"/>
          <ellipse cy="12" rx="22" ry="17" fill="${ice}"/>
          <ellipse cx="-23" cy="-12" rx="9" ry="11" fill="${ice}"/>
          <ellipse cy="-22" rx="9" ry="11" fill="${ice}"/>
          <ellipse cx="22" cy="-12" rx="9" ry="11" fill="${ice}"/>
        </g>
        <ellipse cy="-99" rx="130" ry="33" stroke="#20307c" stroke-width="29"/>
        <ellipse cy="-104" rx="130" ry="33" stroke="#168dfa" stroke-width="23"/>
        <ellipse cy="-111" rx="130" ry="33" stroke="${ice}" stroke-width="21"/>
        <path d="M-123-104Q-88-72 41-81" stroke="#e9ffff" stroke-width="6"/>
        ${glint(side * 103, -90, 1.05)}
      </g>`;
    }

    function accessory() {
      if (reward === 'goggles') {
        const amber = radial(.34, .18, .9, 'ffffda', 'ffca56', 'd56521', '692346', '341841');
        const lens = `<circle r="88" fill="${gold}" stroke="${ink}" stroke-width="13"/>
          <circle r="64" fill="${amber}" stroke="#743328" stroke-width="9"/>
          <path stroke="#fff" stroke-width="15" d="M-42-9Q-33-40 0-43"/>
          <path stroke="#ffe494" stroke-width="7" d="M10 46Q36 41 45 12"/>`;
        return `<g transform="translate(431 304) rotate(-7)">
          <path d="M-250 85Q-218-31 0-8T253 81" stroke="${ink}" stroke-width="73"/>
          <path d="M-250 85Q-218-31 0-8T253 81" stroke="#753552" stroke-width="51"/>
          <rect x="-49" y="-25" width="98" height="43" rx="19" fill="${gold}" stroke="${ink}" stroke-width="8"/>
          <g transform="translate(-103 0)">${lens}</g><g transform="translate(103 0)">${lens}</g>
        </g>`;
      }
      if (reward === 'laurel') {
        const leaf = `<path d="M0 0Q-49-43 0-111Q49-46 0 0Z" fill="${gold}" stroke="#82332b" stroke-width="8"/>
          <path d="M-7-25Q-16-50-3-80" stroke="#fff7ab" stroke-width="8"/>`;
        const spray = `<path d="M0 0Q161 0 206-137" stroke="#a44418" stroke-width="24"/>
          <path d="M0 0Q161 0 206-137" stroke="${gold}" stroke-width="12"/>
          <g transform="translate(47 -3) rotate(5)">${leaf}</g>
          <g transform="translate(50 0) rotate(101)">${leaf}</g>
          <g transform="translate(116 -26) rotate(-9)">${leaf}</g>
          <g transform="translate(124 -23) rotate(79)">${leaf}</g>
          <g transform="translate(169 -70) rotate(-3)">${leaf}</g>
          <g transform="translate(177 -76) rotate(59)">${leaf}</g>
          <g transform="translate(190 -111) rotate(27)">${leaf}</g>`;
        return `<g transform="translate(435 331) rotate(-7)">
          ${spray}<g transform="scale(-1 1)">${spray}</g>
          <circle r="51" fill="${gold}" stroke="${ink}" stroke-width="10"/>
          <circle r="35" fill="${berry}" stroke="#a64531" stroke-width="6"/>
          ${glint(-12, -16, .6)}
        </g>`;
      }
      switch (look?.accessory) {
        case 'sprout':
          return `<g transform="translate(415 337) rotate(-8)" stroke="${ink}" stroke-width="11">
            <path stroke-width="33" d="M0 0Q5-90-53-114"/><path stroke="#a4eb75" stroke-width="17" d="M0 0Q5-90-53-114"/>
            <path fill="#6edd74" d="M-9-67Q-143-47-153-184-18-194-9-67M-3-69Q-3-202 165-209 150-59-3-69"/>
            <path stroke="#12876a" stroke-width="14" d="M-4-54Q61-135 110-153M-24-77-106-145"/>
            <ellipse cy="-2" rx="61" ry="21" fill="${gold}"/>${glint(41,-164,.92)}</g>`;
        case 'daisy':
          return `<g transform="translate(417 275) rotate(-9)" stroke="${ink}" stroke-width="10">
            ${Array.from({ length: 8 }, (_, i) =>
              `<ellipse cy="-66" ry="56" rx="38" fill="${shine}" transform="rotate(${i * 45})"/>`).join('')}
            <circle r="54" fill="${gold}"/><path stroke="white" d="M-29-8Q-21-32-3-30"/></g>`;
        case 'beret': {
          const velvet = radial(.38, -.2, 1.15, 'b1b8ff', '7069f7', '4542b8', '21134e');
          return `<g transform="translate(429 336) rotate(-10)">
            <path fill="${ink}" opacity=".28" d="M-160 30Q-90 85 143 37L126-2Z"/>
            <path fill="${velvet}" stroke="${ink}" stroke-width="12"
              d="M-156-29-142 36Q-12 14 139 40L161-35Z"/>
            <path stroke="#ffb951" stroke-width="10" d="M-139 21Q0-3 138 23"/>
            <path stroke="${ink}" stroke-width="38" d="M-57-134Q-64-171-91-178"/>
            <path stroke="#837dff" stroke-width="18" d="M-57-134Q-64-171-91-178"/>
            <path fill="${velvet}" stroke="${ink}" stroke-width="13"
              d="M-153 0C-278-26-180-154-55-154 66-154 172-105 185-47 192-19 165 5 135 0Q15-29-153 0Z"/>
            <path stroke="#cbcaff" stroke-width="12" d="M-179-79Q-135-134-53-133"/>
            <path stroke="#9993ff" stroke-width="7" d="M-36-129Q41-109 52-56"/>
            <path stroke="#6b68d8" stroke-width="6" d="M-127-10Q-27-68 100-23"/>
            ${star(-113, -42, .61, -8)}
          </g>`;
        }
        case 'bow': {
          const loop = `<path fill="${berry}" stroke="${ink}" stroke-width="12"
              d="M-5-14C-150-156-168-63-153 29-145 90-103 119-5 24Z"/>
            <path fill="#850743" d="M-16-2Q-109-40-99-9T-21 20Z"/>
            <path stroke="#ffb1a1" stroke-width="10" d="M-136-32Q-140-98-69-45"/>
            <path stroke="#ff536e" stroke-width="7" d="M-125 57Q-103 73-64 39"/>`;
          return `<g transform="translate(336 297) rotate(13)">
            <ellipse cy="48" rx="116" ry="28" fill="${ink}" opacity=".26"/>
            ${loop}<g transform="scale(-1 1)">${loop}</g>
            <circle r="46" fill="${berry}" stroke="${ink}" stroke-width="11"/>
            ${star(0, 0, .4, -14)}
          </g>`;
        }
        case 'crown':
          return `<g transform="translate(443 337) rotate(-8)">
            <ellipse cy="14" rx="144" ry="27" fill="${ink}" opacity=".28"/>
            <path fill="${gold}" stroke="${ink}" stroke-width="13"
              d="M-112 12-155-138-69-83 0-195 69-83 155-138 112 12Q0-8-112 12Z"/>
            <path fill="#fff49c" d="M-140-119-72-73-97-32ZM0-177V-35L-57-77ZM142-121 71-73 95-32Z"/>
            <path fill="${gold}" stroke="#983742" stroke-width="8"
              d="M-116-24Q0-46 116-24L111 17Q0-2-111 17Z"/>
            <path stroke="#fff9cd" stroke-width="8" d="M-107-15Q0-35 107-15"/>
            <path fill="${berry}" stroke="#96304a" stroke-width="9" d="M0-113 38-65 0-17-38-65Z"/>
            <path fill="#ffb2b5" d="M0-100V-65H-28Z"/>
            <g stroke="${ink}" stroke-width="9" fill="${gold}">
              <circle cy="-193" r="22"/>
              <circle cx="-153" cy="-138" r="19"/>
              <circle cx="153" cy="-138" r="19"/>
            </g>
            ${glint(-13, -198, .92, 'white')}${glint(91, -24, .8, 'white')}
          </g>`;
        default:
          return '';
      }
    }

    const portrait = `
      ${antennae()}${scarf}${head}${expression}
      ${pin()}${accessory()}
      ${wow ? paw(166, 966, 22, -1) : paw(184, 970, 12, -1)}
      ${wow ? paw(900, 958, -22, 1) : wink ? paw(914, 946, 10, 1) : paw(870, 970, -15, 1)}
      ${glint(325, 975, .8)}${glint(722, 964, .85)}
      ${glint(936, 342, 1.23, '#ffdc72')}${glint(998, 400, .58, '#acfffe')}
      ${glint(85, 364, .82, '#c6ffff')}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1152 1152"
      width="100%" height="100%" style="display:block;pointer-events:none"
      aria-hidden="true" focusable="false" fill="none" stroke="none"
      stroke-linecap="round" stroke-linejoin="round"><defs>${defs.join('')}</defs>${portrait}</svg>`;
  }

  globalThis.DDLook = { render };
})();
