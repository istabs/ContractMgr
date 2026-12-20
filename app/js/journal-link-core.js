// Pure logic of the journal link picker (CTR-0019): put a token into a text at the cursor or over the selection.
(function (root) {
  function insertToken(text, start, end, token) {
    // @relation(CTR-0019, scope=function)
    text = text || "";
    var a = Math.max(0, Math.min(start == null ? text.length : start, text.length));
    var b = Math.max(a, Math.min(end == null ? a : end, text.length));
    return { text: text.slice(0, a) + token + text.slice(b), caret: a + token.length };
  }
  var api = { insertToken: insertToken };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.JournalLinkCore = api;
})(typeof window !== "undefined" ? window : globalThis);
