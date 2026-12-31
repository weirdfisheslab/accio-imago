// Firefox's background page loads both scripts in manifest order.
if (typeof importScripts === 'function') importScripts('sw.js');

// Keep only a capped count or a dismissal marker. No extra permissions.
async function reviewState(type) {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open('accio', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('preferences');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('preferences', 'readwrite');
      const store = tx.objectStore('preferences');
      const read = store.get('reviews');
      read.onsuccess = () => {
        const count = read.result ?? 0;
        if (type === 'REVIEW_HIDE') store.put(-1, 'reviews');
        if (type === 'DOWNLOAD_SUCCESS' && count >= 0 && count < 3) store.put(count + 1, 'reviews');
      };
      tx.oncomplete = () => resolve({eligible: read.result === 3});
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
// Correlate only our own saves. Never query Chrome's download history.
// Losing an in-flight match on worker suspension simply delays the invitation.
const pending = new Set();
const saving = new Set();
chrome.downloads?.onCreated?.addListener(item => {
  if (item.byExtensionId !== chrome.runtime.id && !pending.delete(item.url)) return;
  if (item.state === 'complete') reviewState('DOWNLOAD_SUCCESS').catch(() => {});
  else if (item.state === 'in_progress') saving.add(item.id);
});
chrome.downloads?.onChanged?.addListener(delta => {
  if (!delta.state || !saving.delete(delta.id)) return;
  if (delta.state.current === 'complete') reviewState('DOWNLOAD_SUCCESS').catch(() => {});
});
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === 'TRACK_BLOB' && sender.tab &&
      sender.url?.startsWith('https://docs.google.com/presentation/') &&
      /^blob:https:\/\/docs\.google\.com\/[\w-]+$/.test(message.url)) {
    const url = message.url;
    pending.add(url);
    setTimeout(() => pending.delete(url), 60000);
    respond({ok: true});
    return;
  }
  if (!['REVIEW_STATUS', 'REVIEW_HIDE'].includes(message?.type)) return;
  reviewState(message.type).then(respond, () => respond({eligible: false}));
  return true;
});
