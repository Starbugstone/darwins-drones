const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

require('./colours.js');
const page = { DDColours: globalThis.DDColours };
runInNewContext(readFileSync(require.resolve('./portrait.js'), 'utf8'), page);
const { render } = page.DDLook;

function* looks() {
  for (const palette of ['sunrise', 'lagoon', 'orchid', 'mint']) {
    for (const accessory of ['none', 'beret', 'bow', 'crown']) {
      for (const expression of ['smile', 'wink', 'wow']) {
        yield { palette, accessory, expression };
      }
    }
  }
}

// Ignore instance numbering so a new set of IDs cannot count as new artwork.
const artwork = (look, allowedAccessory) => render(look, allowedAccessory).replaceAll(/dd-pip-\d+-/g, 'pip-');

test('only approved choices affect the picture', () => {
  assert.deepEqual(Object.keys(page), ['DDColours', 'DDLook']);
  const original = artwork({ name: 'Pip', palette: 'sunrise', accessory: 'none', expression: 'smile' });
  assert.equal(artwork(), original);
  assert.equal(artwork(null), original);
  const hostile = '"><script>alert(1)</script><path id="';
  for (const value of [hostile, 'constructor', '__proto__', ['mint'], 2, null]) {
    assert.equal(artwork({ name: value, palette: value, accessory: value, expression: value, chassis: value, scarf: value, badge: value }), original);
  }
  const picked = { palette: 'orchid', expression: 'wow', accessory: 'crown' };
  assert.equal(artwork({ ...picked, name: hostile }), artwork(picked));
  assert.equal(artwork({ ...picked, accessory: hostile }), artwork({ ...picked, accessory: 'none' }));
});

test('each of the 48 original looks has distinct artwork and works without an external asset', () => {
  const variants = new Set();
  for (const look of looks()) {
    const svg = artwork(look);
    assert.match(svg, /^<svg\b[^>]*viewBox="0 0 1152 1152"[^>]*aria-hidden="true"[^>]*focusable="false"[^>]*>/);
    assert.match(svg, /<\/svg>$/);
    assert.doesNotMatch(svg, /<(?:text|image|script|style|foreignObject)\b|\b(?:href|src|on\w+)=|url\((?!#)|NaN|undefined/i);
    assert.ok(!variants.has(svg), JSON.stringify(look));
    variants.add(svg);
  }
  assert.equal(variants.size, 48);
});

test('each body can wear every new scarf, pin, hat and smile', () => {
  const pictures = new Set();
  const { choices } = require('./workshop.js');
  for (const chassis of ['pip', 'scout', 'racer', 'acrobat']) {
    for (const [slot, values] of Object.entries(choices)) {
      for (const value of values.slice(1)) {
        const svg = artwork({ chassis, [slot]: value });
        assert.doesNotMatch(svg, /NaN|undefined|<script|<image|href=/i);
        assert.ok(!pictures.has(svg), chassis + ' ' + value);
        pictures.add(svg);
      }
    }
  }
});

test('only an explicitly approved and supported reward changes the starter portrait', () => {
  const starter = { palette: 'mint', expression: 'wink', accessory: 'none' };
  const pictures = new Set([artwork(starter)]);
  for (const accessory of ['scarf', 'goggles', 'laurel']) {
    const saved = { ...starter, accessory };
    assert.equal(artwork(saved), artwork(starter));
    assert.equal(artwork(saved, 'other'), artwork(starter));
    const svg = artwork(saved, accessory);
    assert.doesNotMatch(svg, /<(?:text|image|script|style|foreignObject)\b|\b(?:href|src|on\w+)=|url\((?!#)|NaN|undefined/i);
    pictures.add(svg);
  }
  assert.equal(pictures.size, 4);
  for (const accessory of ['constructor', 'unknown', '"><script>']) {
    assert.equal(artwork({ ...starter, accessory }, accessory), artwork(starter));
  }
});

test('portraits can share a page, including two copies of the same look', () => {
  const pageIds = new Set();
  for (const look of [...looks(), {}]) {
    const svg = render(look);
    const localIds = new Set();
    for (const [, id] of svg.matchAll(/\bid="([^"]+)"/g)) {
      assert.ok(!pageIds.has(id), 'duplicate ID ' + id);
      localIds.add(id);
      pageIds.add(id);
    }
    const paints = new Set(Array.from(svg.matchAll(/url\(#([^)]+)\)/g), match => match[1]));
    assert.ok(paints.size > 0);
    assert.deepEqual(paints, localIds);
  }
});
