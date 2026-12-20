// Pure logic of the notes editor (JRN-0001): the web address of a link and the HTML of a new table. The DOM wiring
// is in richtext.js.
(function (root) {
  var MAX_ROWS = 30, MAX_COLS = 10;

  function normalizeUrl(input) {
    // @relation(JRN-0003, scope=function)
    var s = String(input == null ? "" : input).trim();
    if (!s || /[\s"'<>]/.test(s)) return null;
    if (/^(https?:\/\/|mailto:)\S+$/i.test(s)) return s;
    if (/^\/(?!\/)/.test(s) || s.charAt(0) === "#") return s;
    if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return null; // javascript:, data:, ... are refused
    if (/^[^\/@]+\.[a-z]{2,}([\/?#]|$)/i.test(s)) return "https://" + s; // "example.com/page"
    return null;
  }

  function clamp(value, max) {
    var n = parseInt(value, 10);
    if (isNaN(n) || n < 1) return null;
    return Math.min(n, max);
  }

  function tableHtml(rows, cols) {
    // @relation(JRN-0002, scope=function)
    var r = clamp(rows, MAX_ROWS), c = clamp(cols, MAX_COLS);
    if (r === null || c === null) return "";
    var head = "<tr>" + new Array(c + 1).join("<th><br></th>") + "</tr>";
    var body = "<tr>" + new Array(c + 1).join("<td><br></td>") + "</tr>";
    return "<table><tbody>" + head + new Array(r).join(body) + "</tbody></table><p><br></p>";
  }

  function escapeHtml(text) {
    return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function linkHtml(url, name) {
    // @relation(JRN-0008, scope=function)
    var href = normalizeUrl(url);
    if (!href) return "";
    var text = String(name == null ? "" : name).replace(/\s+/g, " ").trim();
    return '<a href="' + escapeHtml(href) + '">' + escapeHtml(text || href) + "</a>";
  }

  var api = { normalizeUrl: normalizeUrl, linkHtml: linkHtml, tableHtml: tableHtml, MAX_ROWS: MAX_ROWS, MAX_COLS: MAX_COLS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RichTextCore = api;
})(typeof window !== "undefined" ? window : globalThis);
