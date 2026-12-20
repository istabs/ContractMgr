// Page wiring of the M0 proof page (DOM only; the logic is in proof.js and storage.js).
// @relation(STO-0001, scope=file)
// @relation(STO-0002, scope=file)
(function () {
  'use strict';
  var CM = window.CM;
  var button = document.getElementById('choose');
  var status = document.getElementById('status');
  var content = document.getElementById('content');

  function say(text, tag) {
    status.textContent = text;
    status.className = 'msg' + (tag ? ' ' + tag : '');
    status.hidden = false;
  }

  document.getElementById('version').textContent = CM.version;
  if (!CM.storage.canPick) {
    button.disabled = true;
    say('This browser cannot open a folder for editing. Use Chrome or Edge.', 'error');
    return;
  }
  button.addEventListener('click', async function () {
    content.hidden = true;
    try {
      var storage = await CM.storage.pickFolder();
      var result = await CM.proof.roundTrip(storage, window.TOML, new Date().toISOString());
      content.textContent = result.text;
      content.hidden = false;
      say(result.ok ? 'Folder "' + storage.name + '": ' + result.file + ' was written and read back.'
        : 'What was read back from ' + result.file + ' is not what was written.', result.ok ? 'success' : 'error');
    } catch (e) {
      if (e && e.name === 'AbortError') return; // the chooser was closed
      say('Could not use the folder: ' + (e && e.message ? e.message : e), 'error');
    }
  });
})();
