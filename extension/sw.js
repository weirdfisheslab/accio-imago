// Only the top-level Slides content script can request the CORS fallback.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'DOWNLOAD_IMAGE') return;
  const isSlides = url => /^https:\/\/docs\.google\.com\/presentation\/(?:u\/\d+\/)?d\/[\w-]+(?:\/|$)/.test(url);
  if (!chrome.downloads?.download || sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab?.id ||
      !isSlides(sender.tab.url) || !isSlides(sender.url) ||
      typeof message.url !== 'string' || !/^https:\/\/(?:[\w-]+\.)*googleusercontent\.com\//i.test(message.url)) {
    respond({ok: false});
    return;
  }
  chrome.downloads.download({url: message.url}).then(
    id => respond({ok: Number.isInteger(id)}),
    () => respond({ok: false})
  );
  return true;
});

chrome.commands.onCommand.addListener(async command => {
  if (command !== 'toggle-highlight') return;
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!tab?.id || !tab.url?.startsWith('https://docs.google.com/presentation/')) return;
    const send = type => chrome.tabs.sendMessage(tab.id, {type}, {frameId: 0});
    let status;
    try {
      status = await send('STATUS');
    } catch {
      // A tab opened before installation may have no content script.
      await chrome.scripting.executeScript({
        target: {tabId: tab.id},
        files: chrome.runtime.getManifest().content_scripts[0].js
      });
      status = await send('STATUS');
    }
    await send(status.enabled ? 'CLEANUP' : 'START');
  } catch (error) {
    console.warn('Accio Imago: shortcut unavailable', error.message);
  }
});
