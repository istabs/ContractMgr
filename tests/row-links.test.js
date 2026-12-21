// Port of the stylesheet part of the original's contracts/tests/test_row_links.py: the leftmost cell that opens a
// record shows it, with a pointer cursor and its text underlined under the pointer (app.css, copied unchanged). Which
// cells are links for which role is checked by the tests of each page (ui-people, ui-suppliers, ui-contracts...), the
// click by row-link.test.js.
// @relation(UI-0009, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CSS = fs.readFileSync(path.join(__dirname, '../app/css/app.css'), 'utf8');

test('the cell that opens a record has a pointer cursor and underlines its link under the pointer', () => {
  assert.match(CSS, /table\.data td\.row-link\s*\{[^}]*cursor:\s*pointer/);
  assert.match(CSS, /table\.data td\.row-link:hover a\s*\{[^}]*text-decoration:\s*underline/);
});

test('the page loads row-link.js, which makes the whole cell follow its link', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  assert.match(html, /<script src="app\/js\/row-link\.js"(?: defer)?><\/script>/);
});
