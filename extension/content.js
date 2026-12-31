if (window === window.top && !globalThis.__accioInstalled) {
  const images = globalThis.AccioImages;
  const t = (key, ...args) => chrome.i18n.getMessage(key, args.map(String));
  let enabled = false;
  let busy = false;
  let press;
  let frame, timer, lastUrl, lastClick = -Infinity;

  const host = document.createElement('div');
  const root = host.attachShadow({mode: 'closed'});
  const style = document.createElement('style');
  style.textContent = `
    :host { all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;
      font: 500 14px/1.4 system-ui, sans-serif; color: white; }
    div, button { position: absolute; box-sizing: border-box; }
    #box { border: 3px solid #14c9f5; background: #14c9f522; }
    #hint, #notice, button { padding: 8px 14px; border-radius: 10px; background: #172336;
      box-shadow: 0 3px 14px #0003; }
    #hint { font-size: 12px; }
    #notice { bottom: 84px; left: 50%; transform: translateX(-50%); max-width: 90vw; width: max-content; }
    #notice.error { background: #922322; }
    button { bottom: 24px; right: 24px; pointer-events: auto; cursor: pointer;
      border: 0; color: white; font: inherit; padding: 12px 18px; background: #bd3028; }
    button:hover { background: #98241e; }
  `;
  root.append(style);
  function element(id, tag = 'div') {
    const el = document.createElement(tag);
    el.id = id;
    el.hidden = true;
    root.append(el);
    return el;
  }
  const box = element('box');
  const hint = element('hint');
  const notice = element('notice');
  const stop = element('stop', 'button');
  notice.setAttribute('role', 'status');
  hint.textContent = t('aiClick');
  stop.textContent = t('aiStop');
  stop.onclick = () => setMode(false);

  function notify(message, error = false, persistent = false) {
    clearTimeout(timer);
    notice.textContent = message;
    notice.className = error ? 'error' : '';
    notice.hidden = false;
    if (!persistent) timer = setTimeout(() => { notice.hidden = true; }, error ? 8000 : 3500);
  }

  function clearHighlight() {
    cancelAnimationFrame(frame);
    box.hidden = hint.hidden = true;
  }

  function setMode(active) {
    press = null;
    enabled = active;
    stop.hidden = !active;
    clearHighlight();
    if (!busy) notice.hidden = true;
    if (active && !busy) notify(t('aiReady'));
  }

  function source(el) {
    const raw = el.currentSrc || el.getAttribute('href') || el.getAttribute('xlink:href') || el.getAttribute('src');
    if (!raw) return;
    try {
      const url = new URL(raw, location.href);
      if (url.protocol === 'https:' || /^data:image\//i.test(raw) ||
          url.href.startsWith(`filesystem:${location.origin}/`) ||
          (url.protocol === 'blob:' && url.origin === location.origin)) return url.href;
    } catch { /* Ignore incomplete URLs while Slides loads. */ }
  }

  // Restrict collection to the editing surface. The filmstrip, speaker notes and
  // toolbar can all contain copies of images or unrelated icons.
  function targets() {
    const editor = document.querySelector('#workspace #pages') ||
      document.querySelector('#editor-g') || document.querySelector('#editor') ||
      document.querySelector('.punch-viewer-content') || document.querySelector('.punch-viewer-svgpage');
    const nodes = editor ? editor.querySelectorAll('image, img') : document.querySelectorAll('svg image');
    const result = [];
    for (const el of nodes) {
      if (el.closest('defs, clipPath, mask, #filmstrip, [id^="filmstrip-"], [role="toolbar"], [hidden]')) continue;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height || !el.checkVisibility({opacityProperty: true, visibilityProperty: true})) continue;
      if (!editor && (rect.right <= 0 || rect.bottom <= 0 || rect.left >= innerWidth || rect.top >= innerHeight)) continue;
      const url = source(el);
      if (url) result.push({el, url, rect});
    }
    return result;
  }

  function hit(x, y) {
    const stack = document.elementsFromPoint(x, y);
    if (stack[0] === host || stack[0]?.closest('[role="dialog"], [role="menu"], [role="toolbar"]')) return;
    const candidates = targets().filter(({rect: r}) => x >= r.left && x < r.right && y >= r.top && y < r.bottom);
    // Slides often puts transparent event surfaces above pointer-inert images.
    return candidates.reverse().find(({el}) => {
      // In Slides the pointer surface is a sibling SVG of #pages inside #workspace.
      const surface = el.closest('#workspace, #editor, .punch-viewer-content') || el.ownerSVGElement;
      return stack.includes(el) || stack.some(node => surface?.contains(node));
    });
  }

  window.addEventListener('mousemove', event => {
    if (!enabled) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const target = hit(event.clientX, event.clientY);
      if (!target) return clearHighlight();
      const {left, top, width, height} = target.rect;
      box.hidden = hint.hidden = false;
      Object.assign(box.style, {left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`});
      hint.style.left = `${Math.max(0, Math.min(left, innerWidth - hint.offsetWidth))}px`;
      hint.style.top = `${Math.max(0, top - hint.offsetHeight)}px`;
    });
  }, true);
  window.addEventListener('scroll', clearHighlight, true);
  window.addEventListener('resize', clearHighlight);
  window.addEventListener('keydown', event => {
    if (enabled && event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      setMode(false);
    }
  }, true);

  async function fetchBytes(url, max, timeout = 30000) {
    const response = await fetch(url, {credentials: 'same-origin', signal: AbortSignal.timeout(timeout)});
    if (!response.ok || !response.body) throw new Error('Unavailable');
    if (Number(response.headers.get('content-length')) > max) throw new RangeError();
    return images.read(response.body, max);
  }

  async function imageBytes(url, max = images.limit) {
    let bytes;
    if (url.startsWith('filesystem:')) {
      // Chrome's Fetch API does not consistently support filesystem: URLs.
      const viaXHR = () => new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('GET', url);
        xhr.responseType = 'blob';
        xhr.timeout = 30000;
        xhr.onload = () => xhr.response?.size ? resolve(xhr.response) : reject(new Error());
        xhr.onerror = xhr.ontimeout = () => reject(new Error());
        xhr.send();
      });
      const blob = await new Promise((resolve, reject) => {
        window.webkitResolveLocalFileSystemURL(url, entry => {
          if (entry.isFile) entry.file(resolve, reject);
          else reject(new Error());
        }, reject);
      }).catch(viaXHR);
      if (blob.size > max) throw new RangeError();
      bytes = new Uint8Array(await blob.arrayBuffer());
    } else {
      bytes = await fetchBytes(url, max);
    }
    if (!images.format(bytes)) throw new Error('Unknown image');
    return bytes;
  }

  function save(blob, filename) {
    // Keep page-origin object URLs in this tab. A detached anchor avoids
    // triggering our capture listener or Slides' own click handlers.
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    try {
      chrome.runtime.sendMessage({type: 'TRACK_BLOB', url: link.href}).catch(() => {});
      link.click();
    } finally {
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    }
  }

  async function deck(onSkip) {
    const match = location.pathname.match(/^\/presentation\/(?:u\/\d+\/)?d\/[\w-]+(?=\/|$)/);
    if (!match || match[0].endsWith('/d/e')) throw new Error('Unsupported URL');
    const url = new URL(`${match[0]}/export/pptx`, location.origin);
    const params = new URLSearchParams(location.search);
    for (const key of ['resourcekey', 'authuser']) {
      if (params.has(key)) url.searchParams.set(key, params.get(key));
    }
    const bytes = await fetchBytes(url.href, images.limit, 120000);
    return images.extract(bytes, count => notify(t('aiExtract', count), false, true), onSkip);
  }

  async function download(scope, url) {
    if (busy) return;
    busy = true;
    let skipped = 0;
    try {
      notify(t(scope === 'deck' ? 'aiExport' : 'aiPreparing'), false, true);
      if (scope === 'single') {
        let bytes;
        try {
          bytes = await imageBytes(url);
        } catch (error) {
          // A cross-origin fetch blocked by CORS rejects with TypeError.
          if (!(error instanceof TypeError) || !/^https:\/\/(?:[\w-]+\.)*googleusercontent\.com\//i.test(url)) throw error;
          const result = await chrome.runtime.sendMessage({type: 'DOWNLOAD_IMAGE', url});
          if (!result?.ok) throw error;
        }
        if (bytes) save(new Blob([bytes]), `slide-image.${images.format(bytes)}`);
        notify(t('aiStarted'));
        return;
      }
      const files = scope === 'deck' ? await deck(() => { skipped++; }) : [];
      if (scope === 'slide') {
        const urls = [...new Set(targets().map(item => item.url))];
        let remaining = images.limit;
        for (const [index, src] of urls.entries()) {
          notify(t('aiCollect', index + 1, urls.length), false, true);
          try {
            const bytes = await imageBytes(src, remaining);
            remaining -= bytes.length;
            files.push(bytes);
          } catch (error) {
            if (error instanceof RangeError) throw error;
            skipped++;
          }
        }
      }
      if (!files.length) return notify(t(skipped ? 'aiReadError' : 'aiEmpty'), true);
      save(images.zip(files), `${scope}-images.zip`);
      notify(skipped ? t('aiPartial', files.length, skipped) : t('aiZipStarted', files.length), !!skipped);
    } catch (error) {
      notify(t(error instanceof RangeError ? 'aiLimit' : scope === 'deck' ? 'aiExportError' : 'aiReadError'), true);
    } finally {
      busy = false;
    }
  }

  // Slides may consume click before the extension sees it. Use the matched
  // primary press and release, and suppress the editor gesture while selecting.
  window.addEventListener('pointerdown', event => {
    if (!enabled || !event.isPrimary || event.button !== 0 || event.target === host) return;
    const {clientX: x, clientY: y, pointerId} = event;
    const target = event.isTrusted && hit(x, y);
    press = target ? {x, y, pointerId, url: target.url} : null;
    if (!press) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  window.addEventListener('pointercancel', () => { press = null; }, true);
  window.addEventListener('blur', () => { press = null; });
  window.addEventListener('pointermove', event => {
    if (press?.pointerId === event.pointerId &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) press = null;
  }, true);
  window.addEventListener('pointerup', event => {
    if (!enabled || !event.isTrusted || press?.pointerId !== event.pointerId) return;
    const start = press;
    press = null;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;
    const target = hit(event.clientX, event.clientY);
    if (!target || target.url !== start.url) return;
    const now = performance.now();
    if (busy || (lastUrl === target.url && (event.detail > 1 || now - lastClick < 650))) return;
    lastClick = now;
    lastUrl = target.url;
    void download('single', target.url);
  }, true);
  window.addEventListener('click', event => {
    if (!enabled || !event.isTrusted || event.target === host || !hit(event.clientX, event.clientY)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  document.documentElement.append(host);
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    switch (message?.type) {
      case 'STATUS': return respond({enabled});
      case 'START': setMode(true); break;
      case 'CLEANUP': setMode(false); break;
      case 'BULK':
        if (busy) return respond({ok: false, busy: true});
        if (!['slide', 'deck'].includes(message.scope)) return respond({ok: false});
        respond({ok: true});
        void download(message.scope);
        return;
      default: return;
    }
    respond({ok: true});
  });
  globalThis.__accioInstalled = true;
}
