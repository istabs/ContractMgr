// The text, moment and author of a change of state being edited (contracts/journal_events.py, CTR-0028).
// @relation(CTR-0028, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./days.js') : root.CM.days, node ? require('../util.js') : root.CM.util);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).journalEvents = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D, U) {
  'use strict';

  var TEXT_MAX = 300, AUTHOR_MAX = 150;

  function refuse(message) { var e = new Error(message); e.name = 'JournalError'; throw e; }

  // [moment, author, text] of `event` as the person edited it. `date` is a day; `time` "HH:MM[:SS]" or null, which
  // keeps the time of the day the event had; `timeZone` is the organisation's.
  // @relation(CTR-0028, scope=function)
  function clean(event, change, timeZone) {
    var text = U.collapse(change.text);
    if (!text) refuse("Write what happened: the description can't be empty.");
    if (U.charLength(text) > TEXT_MAX) refuse('The description has at most ' + TEXT_MAX + ' characters.');
    if (!U.isDate(change.date)) refuse('The entry needs a date.');
    var author = U.collapse(change.author);
    if (U.charLength(author) > AUTHOR_MAX) refuse('The author has at most ' + AUTHOR_MAX + ' characters.');
    var time = change.time || D.parts(event.at, timeZone).time;
    if (time.length === 5) time += ':00';
    return [D.instant(change.date, time, timeZone), author, text];
  }

  return { TEXT_MAX: TEXT_MAX, AUTHOR_MAX: AUTHOR_MAX, clean: clean };
});
