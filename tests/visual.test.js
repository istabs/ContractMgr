// The pure parts of the side-by-side comparison (tools/visual/, STO-0036): the page list and its mapping to routes, the
// arguments, the index and the PNG decoder, encoder and comparison. The run itself needs the original, PostgreSQL and
// Chrome: it is run by hand (documentation/Visual Comparison.md).
// @relation(STO-0036, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const V = require('../tools/visual/pages.js');
const PNG = require('../tools/visual/png.js');
const R = require('../app/js/ui/router.js');

test('every page maps the original\'s address to the route of the same path', () => {
  const names = V.PAGES.map((p) => p.name);
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], 'names are unique');
  for (const p of V.PAGES) {
    assert.match(p.name, /^[a-z0-9-]+$/, 'a name is safe as a file name');
    assert.equal(p.route, '#/' + p.original.replace(/\/$/, ''), p.name);
    assert.ok(p.original === '' || p.original.endsWith('/'), 'the original\'s paths end with /: ' + p.name);
    const r = R.parse(p.route);
    if (p.name === 'not-found') assert.equal(r.name, 'notfound');
    else {
      assert.notEqual(r.name, 'notfound', p.name);
      assert.equal(R.routeOf(r.name).milestone, p.milestone, p.name + ' is built in the milestone of its route');
    }
  }
});

test('the M5 pages: the supplier list, three details, both forms with and without an error, Settings and 404', () => {
  const m5 = V.select({ pages: [], all: false });
  assert.deepEqual(m5.map((p) => p.name), ['suppliers', 'supplier-1', 'supplier-2', 'supplier-3', 'supplier-new',
    'supplier-new-error', 'supplier-edit', 'supplier-edit-error', 'settings', 'not-found']);
  assert.deepEqual(m5.filter((p) => p.action).map((p) => p.action), ['empty-name', 'empty-name']);
  assert.equal(V.select({ pages: [], all: true }).length, V.PAGES.length);
  assert.deepEqual(V.select({ pages: ['settings', 'contracts'], all: false }).map((p) => p.name), ['settings', 'contracts'], 'in the list\'s order, later milestones when named');
  assert.throws(() => V.select({ pages: ['settings', 'nope', 'Settings'] }), /Unknown page nope, Settings; the pages are: suppliers /);
});

test('the addresses of both apps', () => {
  const p = V.PAGES.find((x) => x.name === 'supplier-edit');
  assert.equal(V.originalUrl(8771, p), 'http://localhost:8771/t/exemplo/contracts/suppliers/1/edit/');
  assert.equal(V.appUrl(8772, p), 'http://localhost:8772/?demo&tasks=off#/contracts/suppliers/1/edit');
  assert.equal(V.originalUrl(8771, V.PAGES.find((x) => x.name === 'dashboard')), 'http://localhost:8771/t/exemplo/');
  assert.equal(V.shotName(p, 'cm2', 'dark'), 'supplier-edit.cm2.dark.png');
});

test('arguments: defaults, pages, themes and ports', () => {
  const d = V.parseArgs([]);
  assert.deepEqual(d, { pages: [], themes: ['light', 'dark'], originalPort: 8771, appPort: 8772, out: null, width: 1280, height: 900, all: false });
  const o = V.parseArgs(['suppliers', 'settings', 'suppliers', '--theme', 'dark', '--original-port', '9001', '--app-port', '9002', '--out', '/tmp/x', '--all', '--width', '1024', '--height', '320']);
  assert.deepEqual(o, { pages: ['suppliers', 'settings'], themes: ['dark'], originalPort: 9001, appPort: 9002, out: '/tmp/x', width: 1024, height: 320, all: true });
  assert.deepEqual(V.parseArgs([], { VISUAL_ORIGINAL_PORT: '9100', VISUAL_APP_PORT: '9101' }).originalPort, 9100);
  assert.equal(V.parseArgs(['--app-port', '9200'], { VISUAL_APP_PORT: '9101' }).appPort, 9200, 'the option wins over the environment');
});

test('arguments refused: port 8000, bad ports, the same port twice, unknown options, missing values', () => {
  assert.throws(() => V.parseArgs(['--original-port', '8000']), /never 8000/);
  assert.throws(() => V.parseArgs(['--app-port', '8000']), /never 8000/);
  assert.throws(() => V.parseArgs([], { VISUAL_APP_PORT: '8000' }), /never 8000/);
  for (const bad of ['0', '1023', '65536', '-1', '80.5', 'abc', '', ' 9000', '9e3']) assert.throws(() => V.parseArgs(['--app-port', bad]), /port|needs a value/, JSON.stringify(bad));
  assert.doesNotThrow(() => V.parseArgs(['--app-port', '1024', '--original-port', '65535']));
  assert.throws(() => V.parseArgs(['--original-port', '9000', '--app-port', '9000']), /must differ/);
  assert.throws(() => V.parseArgs(['--theme', 'system']), /light or dark/);
  assert.throws(() => V.parseArgs(['--theme', 'Dark']), /light or dark/);
  assert.throws(() => V.parseArgs(['--theme']), /needs a value/);
  assert.throws(() => V.parseArgs(['--out', '--all']), /needs a value/);
  assert.throws(() => V.parseArgs(['--width', '319']), /320 to 4000/);
  assert.throws(() => V.parseArgs(['--height', '4001']), /320 to 4000/);
  assert.throws(() => V.parseArgs(['--headed']), /Unknown option --headed/);
});

test('the index escapes what it shows and puts the original on the left', () => {
  const page = { name: 'x', title: '<b>T</b> & "q"', milestone: 'M5', original: 'a/', route: '#/a', action: 'empty-name' };
  const h = V.indexHtml([{ page, theme: 'dark', diff: { file: 'x.diff.dark.png', share: 0.01234, sameSize: false, aligned: true }, error: '<script>' }], 'meta <i>');
  assert.ok(!h.includes('<b>T</b>') && !h.includes('<script>') && !h.includes('meta <i>'));
  assert.ok(h.includes('&lt;b&gt;T&lt;/b&gt; &amp; &quot;q&quot;'));
  assert.ok(h.indexOf('x.original.dark.png') < h.indexOf('x.cm2.dark.png'));
  assert.match(h, /1\.23 % of the pixels \(sizes differ\), without the demonstration banner/);
  assert.match(h, /id="x-dark"/);
  assert.ok(!V.indexHtml([{ page, theme: 'light', diff: null, error: null }], '').includes('Difference'));
});

// a PNG of the given colour type with each row filtered by filters[y % filters.length], as an encoder may write it
function pngWith(width, height, type, px, filters) {
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[type], stride = width * ch, raw = Buffer.alloc((stride + 1) * height);
  const at = (x, y) => (x < 0 || y < 0 ? 0 : px[y * stride + x]);
  const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
  for (let y = 0; y < height; y++) {
    const f = filters[y % filters.length];
    raw[y * (stride + 1)] = f;
    for (let x = 0; x < stride; x++) {
      const v = at(x, y), a = x >= ch ? at(x - ch, y) : 0, b = at(x, y - 1), c = x >= ch ? at(x - ch, y - 1) : 0;
      const pred = [0, a, b, (a + b) >> 1, paeth(a, b, c)][f];
      raw[y * (stride + 1) + 1 + x] = (v - pred) & 255;
    }
  }
  const chunk = (k, body) => {
    const h = Buffer.alloc(8); h.writeUInt32BE(body.length); h.write(k, 4, 'latin1');
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(Buffer.concat([h.subarray(4), body])) >>> 0);
    return Buffer.concat([h, body, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = type;
  const z = zlib.deflateSync(raw);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', z.subarray(0, 5)), chunk('IDAT', z.subarray(5)), chunk('IEND', Buffer.alloc(0))]);
}

test('PNG: every filter and colour type decodes; encode and decode are inverse', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed & 255; };
  for (const [type, ch] of [[0, 1], [2, 3], [4, 2], [6, 4]]) {
    const w = 7, h = 6, px = Buffer.from(Array.from({ length: w * h * ch }, rnd));
    const img = PNG.decode(pngWith(w, h, type, px, [0, 1, 2, 3, 4]));
    assert.equal(img.width, w); assert.equal(img.height, h);
    for (let i = 0; i < w * h; i++) {
      const o = img.data.subarray(i * 4, i * 4 + 4), s = px.subarray(i * ch, i * ch + ch);
      const want = ch === 1 ? [s[0], s[0], s[0], 255] : ch === 2 ? [s[0], s[0], s[0], s[1]] : ch === 3 ? [s[0], s[1], s[2], 255] : [...s];
      assert.deepEqual([...o], want, 'type ' + type + ' pixel ' + i);
    }
    assert.deepEqual(PNG.decode(PNG.encode(img)), img);
  }
  const one = { width: 1, height: 1, data: Buffer.from([1, 2, 3, 4]) };
  assert.deepEqual(PNG.decode(PNG.encode(one)), one);
});

test('PNG: what is not a PNG it reads is refused', () => {
  assert.throws(() => PNG.decode(Buffer.from('GIF89a')), /not a PNG/);
  assert.throws(() => PNG.decode(Buffer.alloc(0)), /not a PNG/);
  assert.throws(() => PNG.decode('png'), /not a PNG/);
  const good = pngWith(2, 2, 6, Buffer.alloc(16, 9), [0]);
  assert.throws(() => PNG.decode(good.subarray(0, 20)), /truncated|IHDR/);
  const sixteen = Buffer.from(good); sixteen[24] = 16; // bit depth (CRC not checked)
  assert.throws(() => PNG.decode(sixteen), /unsupported PNG/);
  const interlaced = Buffer.from(good); interlaced[28] = 1;
  assert.throws(() => PNG.decode(interlaced), /unsupported PNG/);
  assert.throws(() => PNG.encode({ width: 2, height: 2, data: Buffer.alloc(15) }), /wrong size/);
});

test('PNG: the comparison counts differing pixels, over the larger size', () => {
  const img = (w, h, f) => ({ width: w, height: h, data: Buffer.from(Array.from({ length: w * h * 4 }, (_, i) => f(i))) });
  const a = img(4, 3, () => 100);
  const same = PNG.diff(a, img(4, 3, () => 100));
  assert.equal(same.differing, 0); assert.equal(same.share, 0); assert.ok(same.sameSize);
  const b = img(4, 3, () => 100); b.data[5 * 4 + 1] = 103;
  assert.equal(PNG.diff(a, b).differing, 1);
  assert.equal(PNG.diff(a, b, 3).differing, 0, 'within the tolerance');
  const taller = PNG.diff(a, img(4, 5, () => 100));
  assert.equal(taller.height, 5); assert.equal(taller.differing, 8); assert.equal(taller.sameSize, false);
  assert.equal(PNG.diff(img(0, 0, () => 0), img(0, 0, () => 0)).share, 0, 'empty pictures');
  assert.equal(PNG.diff(a, b).image.data.length, 4 * 3 * 4);
});
