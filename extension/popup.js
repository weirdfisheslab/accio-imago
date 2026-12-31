const $ = selector => document.querySelector(selector);
const text = key => chrome.i18n.getMessage(key);
document.documentElement.lang = chrome.i18n.getUILanguage();
document.querySelectorAll('[data-msg]').forEach(el => el.textContent = text(el.dataset.msg));

async function initialize() {
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  if (!/^https:\/\/docs\.google\.com\/presentation\/(?:u\/\d+\/)?d\/[^/]+/.test(tab?.url)) {
    $('#notice').textContent = text('openDeck');
    return;
  }
  const send = message => chrome.tabs.sendMessage(tab.id, message, {frameId: 0});
  let state;
  try {
    state = await send({type: 'STATUS'});
  } catch {
    // Tabs that were already open when Chrome installed the extension.
    await chrome.scripting.executeScript({
      target: {tabId: tab.id}, files: chrome.runtime.getManifest().content_scripts[0].js
    });
    state = await send({type: 'STATUS'});
  }
  if (typeof state?.enabled !== 'boolean') throw Error('Missing status');
  $('#pick span').textContent = text(state.enabled ? 'stopPicking' : 'startPicking');
  $('#tip').textContent = text(state.enabled ? 'activeHelp' : 'pickHelp');
  const binding = (await chrome.commands.getAll()).find(cmd => cmd.name === 'toggle-highlight');
  if (binding?.shortcut) {
    $('kbd').textContent = binding.shortcut;
    $('kbd').hidden = false;
  }
  $('#actions').hidden = false;
  $('#actions').addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    const scope = button.dataset.scope;
    const buttons = document.querySelectorAll('#actions button');
    buttons.forEach(b => b.disabled = true);
    try {
      const result = await send(scope ? {type: 'BULK', scope} :
        {type: state.enabled ? 'CLEANUP' : 'START'});
      if (result?.busy) {
        $('#notice').textContent = text('exportBusy');
        buttons.forEach(b => b.disabled = false);
        return;
      }
      if (!result?.ok) throw Error('Unable to start');
      window.close();
    } catch {
      $('#notice').textContent = text('reloadDeck');
      buttons.forEach(b => b.disabled = false);
    }
  });
  const review = await chrome.runtime.sendMessage({type: 'REVIEW_STATUS'});
  if (review?.eligible) {
    $('aside').hidden = false;
    $('aside').addEventListener('click', event => {
      if (!event.target.closest('button,a')) return;
      $('aside').hidden = true;
      chrome.runtime.sendMessage({type: 'REVIEW_HIDE'}).catch(() => {});
    });
  }
}
initialize().catch(() => {
  if ($('#actions').hidden) $('#notice').textContent = text('reloadDeck');
});
