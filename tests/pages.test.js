// The GitHub Pages workflow publishes the files serve.js serves publicly, and runs the tests first.
// @relation(STO-0009, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const workflow = read('.github/workflows/pages.yml');

test('the workflow copies exactly the public set of serve.js', () => {
  const served = /const PUBLIC = new Set\(\[(.*?)\]\)/.exec(read('serve.js'))[1].split(',').map((s) => s.trim().replace(/'/g, '')).sort();
  const copied = /cp -R (.*?) _site\//.exec(workflow)[1].split(/\s+/).sort();
  assert.deepEqual(copied, served);
  for (const f of served) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
});

test('the workflow tests before it publishes, with minimal permissions and the official actions', () => {
  assert.match(workflow, /run: npm test/);
  assert.match(workflow, /build:\n\s+needs: test/);
  assert.match(workflow, /deploy:\n\s+needs: build/);
  assert.match(workflow, /^permissions:\n\s+contents: read$/m);
  for (const a of ['actions/configure-pages@v', 'actions/upload-pages-artifact@v', 'actions/deploy-pages@v']) assert.ok(workflow.includes(a), a);
  assert.match(workflow, /branches: \[main\]/);
  assert.doesNotMatch(workflow, /write-all|contents: write/);
});

test('the ZAP plan keeps its placeholders and names no real port or folder', () => {
  const plan = read('tools/zap/baseline.yaml');
  assert.ok(plan.includes('__PORT__') && plan.includes('__REPORT_DIR__'));
  assert.doesNotMatch(plan, /localhost:\d|\/private\/|\/Users\//);
});
