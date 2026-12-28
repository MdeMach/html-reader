/* Läuft INNERHALB des geöffneten Dokuments (isolierte Sandbox) und spricht nur per postMessage mit der App. */
function readerInject(cfg) {
  'use strict';
  const P = window.parent, D = document;
  const send = (t, v) => P.postMessage({ __hr: 1, t, v }, '*');
  if (D.currentScript) D.currentScript.remove();
  send('boot');

  /* Speicher-Ersatz: In der Sandbox sind localStorage & Co. gesperrt. */
  const LIMIT = 5e6;
  function makeStore(init, changed) {
    const m = new Map(Object.entries(init || {}));
    let queued = false;
    const touch = () => { if (!changed || queued) return; queued = true; queueMicrotask(() => { queued = false; changed(Object.fromEntries(m)); }); };
    const api = {
      getItem: k => m.has(String(k)) ? m.get(String(k)) : null,
      setItem(k, v) {
        k = String(k); v = String(v);
        let n = k.length + v.length; m.forEach((b, a) => { if (a !== k) n += a.length + b.length; });
        if (n > LIMIT) throw new DOMException('Quota exceeded', 'QuotaExceededError');
        m.set(k, v); touch();
      },
      removeItem(k) { if (m.delete(String(k))) touch(); },
      clear() { m.clear(); touch(); },
      key: i => [...m.keys()][i] ?? null
    };
    return new Proxy({}, {
      get: (_, k) => k === 'length' ? m.size : typeof k === 'symbol' ? undefined : k in api ? api[k] : m.get(k),
      set: (_, k, v) => { api.setItem(k, v); return true; },
      deleteProperty: (_, k) => { api.removeItem(k); return true; },
      has: (_, k) => k in api || m.has(k),
      ownKeys: () => [...m.keys()],
      getOwnPropertyDescriptor: (_, k) => m.has(k) ? { value: m.get(k), writable: true, enumerable: true, configurable: true } : undefined
    });
  }
  const def = (o, k, d) => { try { Object.defineProperty(o, k, Object.assign({ configurable: true }, d)); } catch (e) {} };
  def(window, 'localStorage', { value: makeStore(cfg.store, v => send('store', v)) });
  def(window, 'sessionStorage', { value: makeStore() });
  let cookie = ''; def(D, 'cookie', { get: () => cookie, set: v => { cookie = String(v).split(';')[0]; } });

  /* Darstellung */
  const css = D.createElement('style');
  D.head.appendChild(css);
  let zoom = cfg.zoom, dark = cfg.dark;
  const look = () => {
    css.textContent = (zoom !== 1 ? `html{zoom:${zoom}}` : '') +
      (dark ? 'img,video,canvas,picture>img,iframe,svg image{filter:invert(1) hue-rotate(180deg)}' : '') +
      '::highlight(hr-all){background:#ffe066;color:#000}::highlight(hr-cur){background:#ff8a00;color:#000}';
  };
  look();

  /* Leseposition */
  const root = () => D.scrollingElement || D.documentElement;
  const range = () => Math.max(0, root().scrollHeight - window.innerHeight);
  let touched = false, timer = 0;
  const report = () => { timer = 0; const r = range(); send('scroll', r < 8 ? 0 : Math.min(1, root().scrollTop / r)); };
  const restore = f => { if (f > 0) root().scrollTo({ top: f * range(), behavior: 'instant' }); };
  ['touchstart', 'wheel', 'keydown', 'pointerdown'].forEach(n => addEventListener(n, () => { touched = true; }, { passive: true, capture: true }));
  addEventListener('scroll', () => { if (!timer) timer = setTimeout(report, 200); }, { passive: true });
  addEventListener('load', () => {
    const go = () => { if (!touched) restore(cfg.pos); };
    go(); setTimeout(go, 250); setTimeout(go, 900);
    send('ready');
  });

  /* Downloads: Aus der Sandbox heraus speichert iOS nicht zuverlässig, deshalb übernimmt die App. */
  function handOver(a) {
    const h = a.href;
    if (!a.hasAttribute('download') || !/^(blob|data):/i.test(h)) return false;
    fetch(h).then(r => r.blob()).then(blob => send('download', { name: a.getAttribute('download') || 'Datei', blob })).catch(() => send('download', null));
    return true;
  }
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.isConnected || !handOver(this)) click.call(this); };

  /* Links und Formulare */
  addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented) return;
    if (handOver(a)) return e.preventDefault();
    const h = a.getAttribute('href').trim();
    if (h[0] === '#') {
      e.preventDefault();
      let id = h.slice(1); try { id = decodeURIComponent(id); } catch (x) {}
      try { location.hash = h; } catch (x) {}
      const el = id && (D.getElementById(id) || D.getElementsByName(id)[0]);
      if (el) el.scrollIntoView(); else if (!id || id === 'top') window.scrollTo(0, 0);
    } else if (/^(https?:)?\/\//i.test(h)) {
      e.preventDefault(); window.open(h.startsWith('//') ? 'https:' + h : h, '_blank', 'noopener');
    } else if (!/^[a-z][a-z0-9+.-]*:/i.test(h)) {
      e.preventDefault(); send('missing', h);
    }
  });
  addEventListener('submit', e => {
    if (!e.defaultPrevented && !/^https?:/i.test(e.target.getAttribute('action') || '')) e.preventDefault();
  });

  /* Textsuche */
  let hits = [], cur = -1;
  const HL = window.Highlight && window.CSS && CSS.highlights;
  function find(q) {
    hits = []; cur = -1;
    if (HL) { CSS.highlights.delete('hr-all'); CSS.highlights.delete('hr-cur'); }
    if (q.trim() && D.body) {
      const seen = new Map();
      const info = el => {
        if (!seen.has(el)) {
          const skip = el.closest('script,style,noscript,template,textarea,select') || (el.checkVisibility ? !el.checkVisibility() : !el.getClientRects().length);
          let b = el; while (b.parentElement && /^(inline|contents)$/.test(getComputedStyle(b).display)) b = b.parentElement;
          seen.set(el, skip ? null : b);
        }
        return seen.get(el);
      };
      const w = D.createTreeWalker(D.body, NodeFilter.SHOW_TEXT), parts = [];
      let text = '', last = null;
      while (w.nextNode()) {
        const n = w.currentNode, b = info(n.parentElement);
        if (!b) continue;
        if (b !== last) text += '\u0000';
        last = b; parts.push([text.length, n]); text += n.data;
      }
      const at = (i, end) => {
        let lo = 0, hi = parts.length - 1;
        while (lo < hi) { const mid = (lo + hi + 1) >> 1; (end ? parts[mid][0] < i : parts[mid][0] <= i) ? lo = mid : hi = mid - 1; }
        return [parts[lo][1], i - parts[lo][0]];
      };
      const re = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&').replace(/\s+/g, '\\s+'), 'giu');
      for (const m of text.matchAll(re)) {
        const r = D.createRange();
        r.setStart(...at(m.index)); r.setEnd(...at(m.index + m[0].length, true));
        hits.push(r); if (hits.length >= 2000) break;
      }
      if (HL && hits.length) CSS.highlights.set('hr-all', new Highlight(...hits));
      if (hits.length) return step(1);
    }
    send('find', [0, 0]);
  }
  function step(d) {
    if (!hits.length) return;
    cur = (cur + d + hits.length) % hits.length; touched = true;
    const r = hits[cur];
    if (HL) { const h = new Highlight(r); h.priority = 1; CSS.highlights.set('hr-cur', h); }
    else { const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    const el = r.startContainer.parentElement;
    el.scrollIntoView({ block: 'center' });
    const y = r.getBoundingClientRect();
    if (y.top < 0 || y.bottom > innerHeight) window.scrollBy(0, y.top - innerHeight / 2);
    send('find', [cur + 1, hits.length]);
  }

  addEventListener('message', e => {
    if (e.source !== P || !e.data || e.data.__hr !== 1) return;
    e.stopImmediatePropagation();
    const { t, v } = e.data;
    if (t === 'look') { const r = range(), f = r ? root().scrollTop / r : 0; const z = zoom !== v.zoom; zoom = v.zoom; dark = v.dark; look(); if (z) restore(f); }
    else if (t === 'find') find(v);
    else if (t === 'step') step(v);
  }, true);
}
