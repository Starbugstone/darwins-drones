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

    const tails = `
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
      <path fill="#ffd7b1" d="M1037 528Q1054 512 1070 509 1064 520 1037 528"/>`}`;
    const pipMotor = `
      <path fill="${cheek}" stroke="${ink}" stroke-width="12"
        d="M371 865Q349 1019 525 1003 683 988 657 839Z"/>
      <path fill="${glass}" stroke="${ink}" stroke-width="9" d="M403 966Q487 923 650 932 632 990 521 1004 440 1011 403 966Z"/>
      <ellipse cx="535" cy="989" rx="83" ry="15" transform="rotate(-8 535 989)" fill="${ice}"/>
      <g transform="rotate(-8 539 1047)">
        <ellipse cx="539" cy="1050" rx="91" ry="20" stroke="#2f53c6" stroke-width="16"/>
        <ellipse cx="539" cy="1044" rx="91" ry="20" stroke="${ice}" stroke-width="13"/>
      </g>
      ${glint(510, 1063, .92)}`;
    const neck = `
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
      return `<g transform="translate(${x} ${y}) rotate(${angle})">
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

    // Centre the familiar expression on the three forward-facing screens.
    // The scarf and hat use the same artwork as Pip, with their own mounts.
    function display(y, scale) {
      return `<g transform="translate(576 ${y}) scale(${scale}) rotate(8) translate(-375 -560)">${expression}</g>`;
    }
    function wear(y) {
      return `<g transform="translate(34 -9) rotate(4 568 850)">${pin()}</g>
        <g transform="translate(576 ${y}) rotate(8) translate(-431 -335)">${accessory()}</g>`;
    }
    const collar = `<g transform="translate(40 -6) rotate(4 540 833)">${neck}</g>`;
    const pendants = `<g transform="translate(69 30) scale(.93)">${tails}</g>`;
    const mirror = part => [-1, 1].map(side => `<g transform="translate(576 0) scale(${side} 1)">${part}</g>`).join('');

    function miso() {
      const pad = linear('abffdf', '1cd7b5', '027877');
      const rubber = linear('716aa0', '28244a', '110d34');
      const wheel = `<g transform="translate(342 898)">
        <path stroke="${ink}" stroke-width="57" d="M-163-62Q0-287 163-62"/>
        <path stroke="${honey}" stroke-width="40" d="M-163-62Q0-287 163-62"/>
        <circle r="143" fill="${rubber}" stroke="${ink}" stroke-width="14"/>
        <circle r="139" stroke="#625682" stroke-width="25" stroke-dasharray="31 31" stroke-linecap="butt"/>
        <circle r="116" fill="${pad}" stroke="${ink}" stroke-width="10"/>
        <circle r="87" fill="${glass}" stroke="#c5fff3" stroke-width="9"/>
        <ellipse cy="21" rx="38" ry="30" fill="${ice}"/>
        <ellipse cx="-39" cy="-25" rx="14" ry="18" fill="${ice}"/>
        <ellipse cy="-41" rx="14" ry="18" fill="${ice}"/>
        <ellipse cx="39" cy="-25" rx="14" ry="18" fill="${ice}"/>
        <path d="M-77-68Q-56-99-9-102" stroke="white" stroke-width="7"/>
      </g>`;
      const ear = `<rect x="357" y="426" width="132" height="213" rx="59" stroke="${ink}" stroke-width="15" fill="${rubber}"/>
        <rect x="423" y="444" width="61" height="177" rx="30" fill="${pad}"/>
        <circle cx="347" cy="331" r="63" stroke="${ink}" stroke-width="12" fill="${pad}"/>`;
      return `${pendants}
        <g transform="translate(827 328) rotate(15)">
          <path stroke="${ink}" stroke-width="39" d="M0 20V-159"/>
          <path stroke="${gold}" stroke-width="20" d="M-29-49H29M-26-83H26M-23-117H23"/>
          <circle cy="-177" r="64" fill="${pad}" stroke="${ink}" stroke-width="13"/>
          <circle cy="-180" r="43" fill="${ice}"/>${glint(-14,-204,.74,'white')}
        </g>
        ${mirror(ear)}
        <rect x="214" y="697" width="724" height="303" rx="78" fill="${cheek}" stroke="${ink}" stroke-width="15"/>
        <rect x="311" y="901" width="530" height="112" rx="48" fill="${rubber}" stroke="${pad}" stroke-width="15"/>
        ${mirror(`<circle cx="142" cy="956" r="29" fill="${gold}" stroke="${shine}" stroke-width="8"/>`)}
        <path stroke="#756999" stroke-width="15" d="M518 942V972M552 942V972M586 942V972M620 942V972"/>
        ${collar}
        <rect x="174" y="293" width="804" height="491" rx="142" fill="${honey}" stroke="${ink}" stroke-width="15"/>
        <rect x="232" y="351" width="688" height="388" rx="110" fill="${glass}" stroke="${pad}" stroke-width="24"/>
        <rect x="249" y="367" width="654" height="354" rx="95" stroke="#170e42" stroke-width="12"/>
        ${mirror(`<path stroke="${ink}" stroke-width="13" d="M366 496H377M366 535H377M366 574H377"/>`)}
        <path d="M270 341Q342 313 522 321" stroke="${shine}" stroke-width="12"/>
        <path stroke="#cdc8ff" stroke-width="14" d="M332 419Q367 402 423 409M455 408H464"/>
        ${display(539,1.16)}${mirror(wheel)}${wear(315)}`;
    }

    function zip() {
      const hot = linear('fff2ab', 'ff753a', 'ce0b39');
      const foil = `<path fill="${cheek}" stroke="${ink}" stroke-width="16"
        d="M162 715C315 654 468 516 476 234Q478 188 498 242 618 614 436 805 295 897 162 715Z"/>
        <path stroke="${shine}" stroke-width="18" d="M452 382 516 366M439 431 525 411"/>
        <path stroke="#e63133" stroke-width="26" d="M449 407 520 388"/>
        <path stroke="white" stroke-width="14" d="M402 520Q434 486 436 458"/>`;
      const engine = `<g transform="translate(348 791)">
        <circle r="162" fill="${honey}" stroke="${ink}" stroke-width="17"/>
        <circle r="137" fill="${glass}" stroke="${hot}" stroke-width="16"/>
        ${Array.from({ length: 8 }, (_, i) =>
          `<path fill="${hot}" stroke="#ffb786" stroke-width="5" transform="rotate(${i*45})" d="M-15-30Q-57-82-16-114L24-114Q1-69 15-30Z"/>`).join('')}
        <circle r="48" fill="${gold}" stroke="${ink}" stroke-width="8"/>
        <circle r="28" fill="${hot}"/>${glint(-7,-8,.55)}
      </g>`;
      const canopy = 'M266 503Q223 356 575 358T887 503C842 702 719 721 576 721S309 702 266 503Z';
      return `${pendants}${mirror(foil)}
        <path d="M504 356Q533 231 563 178T640 352Z" fill="${cheek}" stroke="${ink}" stroke-width="16"/>
        <path d="M236 692 916 692Q846 855 611 1040 576 1071 541 1040 289 838 236 692Z" fill="${honey}" stroke="${ink}" stroke-width="17"/>
        <path d="M361 803Q446 900 576 1003Q689 914 793 790" stroke="#dc2a39" stroke-width="34"/>
        ${collar}
        <path d="M220 517C166 343 343 284 576 284S984 347 932 517Q867 783 576 761 271 777 220 517Z"
          fill="${honey}" stroke="${ink}" stroke-width="15"/>
        <path d="M536 296 541 343M616 296 611 343" stroke="${shine}" stroke-width="33" stroke-linecap="butt"/>
        <path d="${canopy}" fill="${glass}" stroke="${hot}" stroke-width="19"/>
        <path d="${canopy}" stroke="#301439" stroke-width="8"/>
        <path d="M330 451Q354 423 418 416M446 412H453" stroke="#c7c5ff" stroke-width="16"/>
        ${display(536,1.12)}${mirror(engine)}${wear(307)}`;
    }

    function luma() {
      const blue = linear('8afaff', '3397fa', '6036d4', '201664');
      const pink = linear('ffc2f2', 'ef5dda', '8922bb', '48135c');
      const top = 'M193 585C155 406 261 172 418 97Q476 69 507 145C560 279 540 343 512 409Q553 525 193 585Z';
      const bottom = 'M186 621C506 584 586 734 432 866Q388 910 385 956Q300 995 248 853C222 798 202 703 186 621Z';
      const lobes = `<path d="${top}" fill="${honey}" stroke="${ink}" stroke-width="14"/>
        <path d="${top}" transform="translate(104 95) scale(.765)" stroke="${ink}" stroke-width="18" fill="${blue}"/>
        <path d="${bottom}" fill="${honey}" stroke="${ink}" stroke-width="14"/>
        <path d="${bottom}" transform="translate(83 171) scale(.762)" stroke="${ink}" stroke-width="16" fill="${pink}"/>
        <ellipse cx="433" cy="275" rx="56" ry="73" transform="rotate(19 433 275)" fill="${pink}" stroke="#fffbe7" stroke-width="11"/>
        ${glint(431,272,1.36)}
        <circle cx="439" cy="385" r="13" fill="#fff"/><circle cx="405" cy="423" r="9" fill="#fff"/>
        <circle cx="371" cy="781" r="46" fill="${blue}" stroke="#fffbe7" stroke-width="11"/>
        ${glint(371,781,1.06)}`;
      return `${pendants}${mirror(lobes)}
        <g transform="translate(576 992)">
          <ellipse rx="146" ry="44" stroke="${gold}" stroke-width="16" transform="rotate(15)"/>
          <path fill="${blue}" stroke="${ink}" stroke-width="11" d="M-69-5-42-66H42L69-5 0 101Z"/>
          <path fill="${ice}" d="M-65-5H58L0 90Z"/><path fill="${pink}" d="M-34-4-10-62 45-7Z"/>
          <ellipse rx="123" ry="35" stroke="${ice}" stroke-width="12" transform="rotate(-20)"/>
          <path stroke="${gold}" stroke-width="16" d="M-120-11Q-14 68 123 61"/>
          <circle cx="125" cy="57" r="26" fill="${pink}" stroke="${ink}" stroke-width="7"/>${glint(-83,51,.9)}
        </g>
        <ellipse cx="576" cy="831" rx="133" ry="96" fill="${cheek}" stroke="${ink}" stroke-width="14"/>
        ${collar}
        ${mirror(`<ellipse cx="284" cy="515" rx="56" ry="69" fill="${pink}" stroke="${ink}" stroke-width="12"/>${glint(307,516,.81)}`)}
        <circle cx="576" cy="518" r="294" fill="${honey}" stroke="${ink}" stroke-width="14"/>
        <ellipse cx="576" cy="538" rx="263" ry="239" fill="${glass}" stroke="${gold}" stroke-width="16"/>
        <path stroke="#cdc8ff" stroke-width="14" d="M385 420Q410 386 466 373M497 361H505"/>
        <path stroke="${shine}" stroke-width="10" d="M420 297Q480 255 542 249"/>
        ${display(543,1.04)}${wear(256)}`;
    }

    const portrait = look?.chassis === 'scout' ? miso()
      : look?.chassis === 'racer' ? zip()
      : look?.chassis === 'acrobat' ? luma()
      : `
      ${pipEars}${tails}${pipMotor}${neck}${head}${expression}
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
