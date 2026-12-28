/*
 * Drag and drop of tasks on the board and the calendar, from the pattern of ContractMgr2's scope-dnd.js: this file only
 * finds out what was dropped where; the drop fills and presses the page's hidden button #drop-move, whose action calls
 * the service, so a drop goes the same way as any other button (one action at a time, every refusal shown).
 *
 * What can be dragged has data-drag="<id>"; where it can be dropped has data-drop="<status or day>". In a zone with
 * data-sorted the place counts too: `before` is the id of the item it lands before, or data-end of the zone. Only what
 * was picked up in this view can be dropped: a file, a text or something of another window is not taken.
 */
// @relation(BRD-0004, scope=file)
// @relation(CAL-0003, scope=file)
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.TABS = root.TABS || {}).drag = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  // The id of the item that what is held at height `y` lands before: the first whose middle is below it, the held one
  // left out; null after the last. items: [{id, top, height}] from top to bottom.
  function before(items, y, held) {
    for (var i = 0; i < items.length; i++) {
      if (items[i].id !== held && y < items[i].top + items[i].height / 2) return items[i].id;
    }
    return null;
  }

  // Wires the view; returns what undoes it (the shell calls it before the view is drawn again or left).
  function mount(view) {
    var held = null, marked = null;
    if (!view.querySelector('#drop-move')) return null; // this role may not move tasks

    function mark(el, cls) {
      if (marked && marked.el === el && marked.cls === cls) return;
      if (marked) marked.el.classList.remove(marked.cls);
      marked = el ? { el: el, cls: cls } : null;
      if (el) el.classList.add(cls);
    }
    function finish() {
      mark(null);
      if (held) held.el.classList.remove('dragging');
      held = null;
    }
    function zoneOf(ev) { return held && ev.target.closest ? ev.target.closest('[data-drop]') : null; }
    function landing(zone, y) {
      if (!zone.hasAttribute('data-sorted')) return null;
      var items = Array.prototype.map.call(zone.querySelectorAll('[data-drag]'), function (el) {
        var r = el.getBoundingClientRect();
        return { id: el.getAttribute('data-drag'), top: r.top, height: r.height, el: el };
      });
      var id = before(items, y, held.id);
      return id === null ? null : items.filter(function (i) { return i.id === id; })[0];
    }

    var on = {
      dragstart: function (ev) {
        var el = ev.target.closest && ev.target.closest('[data-drag]');
        if (!el) return;
        held = { id: el.getAttribute('data-drag'), el: el };
        el.classList.add('dragging');
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', held.id); // Firefox drags nothing without it
      },
      dragover: function (ev) {
        var zone = zoneOf(ev);
        if (!zone) { mark(null); return; }
        ev.preventDefault(); // this is what makes it a place to drop
        ev.dataTransfer.dropEffect = 'move';
        var next = landing(zone, ev.clientY);
        if (next) mark(next.el, 'drop-before'); else mark(zone, 'drop-target');
      },
      dragleave: function (ev) { if (!ev.relatedTarget || !view.contains(ev.relatedTarget)) mark(null); },
      drop: function (ev) {
        var zone = zoneOf(ev);
        if (!zone) { finish(); return; }
        ev.preventDefault();
        var next = landing(zone, ev.clientY), id = held.id, button = view.querySelector('#drop-move');
        finish();
        button.setAttribute('data-id', id);
        button.setAttribute('data-to', zone.getAttribute('data-drop'));
        button.setAttribute('data-before', next ? next.id : zone.getAttribute('data-end') || '');
        button.click();
      },
      dragend: finish
    };
    Object.keys(on).forEach(function (type) { view.addEventListener(type, on[type]); });
    return function () {
      finish();
      Object.keys(on).forEach(function (type) { view.removeEventListener(type, on[type]); });
    };
  }

  return { before: before, mount: mount };
});
