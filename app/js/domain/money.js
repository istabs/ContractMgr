// Euro amounts as people write and read them (contracts/money.py, CTR-0004). In memory an amount is a whole number
// of cents; null is no value.
// @relation(CTR-0004, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./days.js') : root.CM.days);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).money = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D) {
  'use strict';

  var MAX_WHOLE_DIGITS = 12; // DecimalField(max_digits=14, decimal_places=2)
  var FORMAT = 'Write the value like 1.250,50.';

  function MoneyError(message) {
    var e = new Error(message);
    e.name = 'MoneyError';
    Object.setPrototypeOf(e, MoneyError.prototype);
    return e;
  }
  MoneyError.prototype = Object.create(Error.prototype, { constructor: { value: MoneyError } });

  // Python's str.isdigit(): decimal digits of any script (which Decimal reads), and the other digits (superscripts,
  // circled ...), which pass the checks and then fail as a number.
  var DECIMAL = /^\p{Nd}$/u;
  var OTHER_DIGIT = /^[\u00B2\u00B3\u00B9\u1369-\u1371\u19DA\u2070\u2074-\u2079\u2080-\u2089\u2460-\u2468\u2474-\u247C\u2488-\u2490\u24EA\u24F5-\u24FD\u24FF\u2776-\u277E\u2780-\u2788\u278A-\u2792\u{10A40}-\u{10A43}\u{10E60}-\u{10E68}\u{11052}-\u{1105A}\u{1F100}-\u{1F10A}]$/u;
  var isdigit = function (s) { return s !== '' && Array.from(s).every(function (c) { return DECIMAL.test(c) || OTHER_DIGIT.test(c); }); };
  // "10000", "10000,5", "10.000,50", "10.000,00 €" or "10000.50" -> cents (1000050).
  // - With a comma, the comma is the decimal mark and dots are thousands separators.
  // - Without one, a single dot followed by one or two digits is a decimal mark ("10000.50"), otherwise dots are
  //   thousands separators ("10.000", "1.250.000").
  // - Empty means no value (null). A leading minus is read (the field refuses it).
  // Throws MoneyError, with a message for the person, for anything else.
  // @relation(CTR-0004, scope=function)
  function parse_euro(text) {
    if (text !== null && typeof text === 'object') throw MoneyError(FORMAT); // str() of a list or a dict is no amount either
    var s = String(text === null || text === undefined ? '' : text).split('€').join('').split(' ').join('').split('\u00a0').join('');
    if (!s) return null;
    var sign = 1;
    if (s.charAt(0) === '-' || s.charAt(0) === '\u2212') { sign = -1; s = s.slice(1); }
    var thousands = function (withDots) {
      var groups = withDots.split('.');
      var ok = groups.length === 1 || (Array.from(groups[0]).length >= 1 && Array.from(groups[0]).length <= 3 &&
        groups.slice(1).every(function (g) { return Array.from(g).length === 3; }));
      if (!ok) throw MoneyError(FORMAT);
      return groups.join('');
    };
    var whole, frac, parts;
    if (s.indexOf(',') >= 0) {
      parts = s.split(',');
      if (parts.length > 2) throw MoneyError(FORMAT);
      whole = thousands(parts[0]); frac = parts[1];
    } else if ((parts = s.split('.')).length === 2 && Array.from(parts[1]).length >= 1 && Array.from(parts[1]).length <= 2 && parts[0]) {
      whole = parts[0]; frac = parts[1];
    } else {
      whole = thousands(s); frac = '';
    }
    if (!isdigit(whole + frac) || (whole && !isdigit(whole)) || (frac && !isdigit(frac))) throw MoneyError(FORMAT);
    if (Array.from(frac).length > 2) throw MoneyError('At most two decimals.');
    if (Array.from(whole.replace(/^0+/, '')).length > MAX_WHOLE_DIGITS) throw MoneyError('That value is too large.');
    var decimals = Array.from(frac);
    while (decimals.length < 2) decimals.push('0');
    var digits = Array.from(whole || '0').concat(decimals);
    if (!digits.every(function (c) { return DECIMAL.test(c); })) throw MoneyError(FORMAT); // InvalidOperation
    return sign * D.digits(digits.join(''));
  }

  // 125000000 -> "1.250.000,00 €" (a no-break space before €); null or '' -> ''. A fraction of a cent rounds to the even cent, as Decimal's
  // quantize; a negative amount keeps its sign even when it rounds to zero.
  // @relation(CTR-0004, scope=function)
  function format_euro(cents) {
    if (cents === null || cents === undefined || cents === '') return '';
    var x = Number(cents);
    if (!isFinite(x)) throw MoneyError(FORMAT);
    var negative = x < 0 || Object.is(x, -0);
    var n = Math.abs(Number.isInteger(x) ? x : D.round(x, 0));
    var whole = String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (negative ? '-' : '') + whole + ',' + String(n % 100).padStart(2, '0') + '\u00a0€';
  }

  // An amount as Django writes a Decimal of two places into a template in Portuguese (`{{ value }}`, the value of an
  // input of the budgeting area): a comma for the decimal mark and no thousands separator; null -> ''.
  // 123450 -> "1234,50", 0 -> "0,00", -5 -> "-0,05".
  // @relation(CTR-0034, scope=function)
  function decimal_text(cents) {
    if (cents === null || cents === undefined || cents === '') return '';
    var x = Number(cents);
    if (!Number.isSafeInteger(x)) throw MoneyError(FORMAT);
    var n = Math.abs(x);
    return (x < 0 ? '-' : '') + Math.floor(n / 100) + ',' + String(n % 100).padStart(2, '0');
  }

  return { MAX_WHOLE_DIGITS: MAX_WHOLE_DIGITS, MoneyError: MoneyError, parse_euro: parse_euro, format_euro: format_euro, decimal_text: decimal_text };
});
