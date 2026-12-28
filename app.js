'use strict';
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const icon = name => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#i-' + name); s.append(u); return s; };
const newId = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);

/* ---------- Datenbank ---------- */
const dbp = new Promise((ok, no) => {
  const r = indexedDB.open('html-reader', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('html'); r.result.createObjectStore('store'); r.result.createObjectStore('folders', { keyPath: 'id' }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function tx(stores, mode, fn) {
  const t = (await dbp).transaction(stores, mode);
  const out = fn(...stores.map(s => t.objectStore(s)));
  return new Promise((ok, no) => { t.oncomplete = () => ok(out && 'result' in out ? out.result : undefined); t.onerror = t.onabort = () => no(t.error); });
}
const getAll = s => tx([s], 'readonly', o => o.getAll());
const get = (s, k) => tx([s], 'readonly', o => o.get(k));
const saveMeta = m => tx(['meta'], 'readwrite', o => { o.put(m); }).catch(fail);
function fail(e) { console.error(e); toast(e && e.name === 'QuotaExceededError' ? 'Der Speicher ist voll. Lösche Dateien, um Platz zu schaffen.' : 'Speichern hat nicht geklappt.'); }

/* ---------- Zustand ---------- */
let files = [], folders = [], view = 'all';
const SORT = { opened: 'Zuletzt geöffnet', added: 'Hinzugefügt', name: 'Name' };
let sort = localStorage.getItem('sort') || 'opened';
let toastTimer;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 3500); }
const size = n => n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1).replace('.', ',') + ' MB';

/* ---------- Bibliothek ---------- */
function render() {
  if (!['all', 'fav'].includes(view) && !folders.some(f => f.id === view)) view = 'all';
  const chip = (id, name) => { const b = el('button', { textContent: name, onclick: () => { view = id; render(); } }); b.setAttribute('aria-pressed', view === id); return b; };
  folders.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  $('chips').replaceChildren(chip('all', 'Alle'), chip('fav', 'Favoriten'), ...folders.map(f => chip(f.id, f.name)), el('button', { className: 'new', textContent: 'Neuer Ordner', onclick: () => newFolder() }));
  const q = $('q').value.trim().toLowerCase();
  const list = files.filter(f => (view === 'all' || (view === 'fav' ? f.fav : f.folder === view)) && (!q || (f.title + ' ' + f.name).toLowerCase().includes(q)));
  list.sort(sort === 'name' ? (a, b) => a.title.localeCompare(b.title, 'de', { numeric: true }) : sort === 'added' ? (a, b) => b.added - a.added : (a, b) => (b.opened || b.added) - (a.opened || a.added));
  $('list').replaceChildren(...list.map(row));
  $('list').hidden = !list.length;
  $('bar').hidden = !files.length;
  $('count').textContent = list.length === 1 ? '1 Datei' : list.length + ' Dateien';
  $('btnSort').textContent = SORT[sort];
  $('btnFolder').hidden = view === 'all' || view === 'fav';
  $('empty').hidden = !!list.length;
  $('btnEmpty').hidden = !!files.length;
  $('emptyText').textContent = !files.length ? 'Noch keine Dateien. Öffne eine HTML-Datei, sie bleibt dann hier gespeichert und ist auch offline verfügbar.' : q ? 'Keine Datei passt zu dieser Suche.' : view === 'fav' ? 'Noch keine Favoriten. Tippe bei einer Datei auf den Stern.' : 'Dieser Ordner ist leer. Verschiebe Dateien über das Menü mit den drei Punkten hierher.';
}
function row(f) {
  const bar = el('i'); bar.style.width = (f.pos || 0) * 100 + '%';
  const tile = el('span', { className: 'tile' }, (f.title.match(/[\p{L}\p{N}]/u) || ['#'])[0].toUpperCase(), bar);
  tile.setAttribute('aria-hidden', 'true');
  const info = [f.pos > .01 ? Math.round(f.pos * 100) + ' % gelesen' : '', size(f.size), f.name].filter(Boolean).join(' · ');
  const fav = el('button', { className: 'icon fav', onclick: () => { f.fav = !f.fav; saveMeta(f); render(); } }, icon('star'));
  fav.setAttribute('aria-label', 'Favorit: ' + f.title); fav.setAttribute('aria-pressed', !!f.fav);
  const more = el('button', { className: 'icon', onclick: () => fileMenu(f) }, icon('more'));
  more.setAttribute('aria-label', 'Optionen: ' + f.title);
  return el('li', {}, el('button', { className: 'open', onclick: () => openFile(f) }, tile, el('span', { className: 'meta' }, el('b', { textContent: f.title }), el('small', { textContent: info }))), fav, more);
}

/* ---------- Dialoge ---------- */
const sheet = $('sheet');
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
function show(...kids) { sheet.replaceChildren(...kids); if (!sheet.open) sheet.showModal(); }
const h2 = t => el('h2', { textContent: t });
function menu(title, items) {
  show(h2(title), ...items.map(([t, fn, cls]) => el('button', { className: 'row ' + (cls || ''), textContent: t, onclick: () => { sheet.close(); fn(); } })), el('button', { className: 'row', textContent: 'Abbrechen', onclick: () => sheet.close() }));
}
function ask(title, value, go, fn) {
  const i = el('input', { value, maxLength: 200 }); i.setAttribute('aria-label', title);
  const form = el('form', { onsubmit: e => { e.preventDefault(); const v = i.value.trim(); if (!v) return i.focus(); sheet.close(); fn(v); } }, h2(title), i,
    el('div', { className: 'btns' }, el('button', { type: 'button', textContent: 'Abbrechen', onclick: () => sheet.close() }), el('button', { className: 'go', textContent: go })));
  show(form); i.focus(); i.select();
}
function confirmSheet(title, text, go, fn) {
  show(h2(title), el('p', { textContent: text }), el('div', { className: 'btns' }, el('button', { textContent: 'Abbrechen', onclick: () => sheet.close() }), el('button', { className: 'go red', textContent: go, onclick: () => { sheet.close(); fn(); } })));
}
function newFolder(then) {
  ask('Neuer Ordner', '', 'Anlegen', async name => {
    const f = { id: newId(), name };
    try { await tx(['folders'], 'readwrite', o => { o.put(f); }); } catch (e) { return fail(e); }
    folders.push(f); if (then) then(f); else view = f.id; render();
  });
}
function fileMenu(f) {
  menu(f.title, [
    ['In Ordner verschieben', () => moveMenu(f)],
    ['Umbenennen', () => ask('Umbenennen', f.title, 'Speichern', v => { f.title = v; saveMeta(f); render(); })],
    ['Datei ersetzen', () => { replacing = f; $('replace').click(); }],
    ['Datei teilen oder sichern', async () => shareFile(new File([(await get('html', f.id))], /\.x?html?$/i.test(f.name) ? f.name : f.name + '.html', { type: 'text/html' }))],
    ['Löschen', () => confirmSheet('Datei löschen?', `„${f.title}“ und darin gespeicherte Eingaben werden aus dieser App entfernt.`, 'Löschen', async () => {
      try { await tx(['meta', 'html', 'store'], 'readwrite', (a, b, c) => { a.delete(f.id); b.delete(f.id); c.delete(f.id); }); } catch (e) { return fail(e); }
      files = files.filter(x => x !== f); render(); toast('Datei gelöscht');
    }), 'red']
  ]);
}
function moveMenu(f) {
  const put = id => { f.folder = id; saveMeta(f); render(); toast(id ? 'Datei verschoben' : 'Aus dem Ordner entfernt'); };
  menu('Verschieben nach', [['Kein Ordner', () => put(null), f.folder ? '' : 'on'], ...folders.map(o => [o.name, () => put(o.id), f.folder === o.id ? 'on' : '']), ['Neuer Ordner', () => newFolder(o => put(o.id))]]);
}
$('btnFolder').onclick = () => {
  const o = folders.find(x => x.id === view);
  menu(o.name, [
    ['Ordner umbenennen', () => ask('Ordner umbenennen', o.name, 'Speichern', v => { o.name = v; tx(['folders'], 'readwrite', s => { s.put(o); }).catch(fail); render(); })],
    ['Ordner löschen', () => confirmSheet('Ordner löschen?', 'Die Dateien darin bleiben erhalten und stehen weiter unter „Alle“.', 'Löschen', async () => {
      const inside = files.filter(f => f.folder === o.id); inside.forEach(f => { f.folder = null; });
      try { await tx(['folders', 'meta'], 'readwrite', (a, b) => { a.delete(o.id); inside.forEach(f => b.put(f)); }); } catch (e) { return fail(e); }
      folders = folders.filter(x => x !== o); view = 'all'; render();
    }), 'red']
  ]);
};
$('btnSort').onclick = () => menu('Sortieren nach', Object.entries(SORT).map(([k, v]) => [v, () => { sort = k; localStorage.setItem('sort', k); render(); }, k === sort ? 'on' : '']));
$('q').oninput = render;
$('btnAdd').onclick = $('btnEmpty').onclick = () => $('file').click();
$('btnMenu').onclick = () => menu('Bibliothek', [['HTML-Code einfügen', pasteSheet], ['Sicherung erstellen', backup], ['Sicherung einspielen', () => $('restore').click()]]);

/* ---------- Import ---------- */
function decode(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) {}
  const m = new TextDecoder('latin1').decode(b.subarray(0, 4096)).match(/charset\s*=\s*["']?\s*([\w-]+)/i);
  if (m && !/^utf-?8$/i.test(m[1])) try { return new TextDecoder(m[1]).decode(b); } catch (e) {}
  return new TextDecoder('windows-1252').decode(b);
}
async function addHtml(name, html) {
  for (const f of files.filter(f => f.name === name && f.chars === html.length)) if (await get('html', f.id) === html) return { f, dup: true };
  const t = (new DOMParser().parseFromString(html, 'text/html').title || '').trim();
  const f = { id: newId(), name, title: t || name.replace(/\.x?html?$/i, ''), size: new Blob([html]).size, chars: html.length, added: Date.now(), folder: folders.some(o => o.id === view) ? view : null, fav: false, pos: 0, zoom: 1, dark: false, full: false };
  await tx(['meta', 'html'], 'readwrite', (a, b) => { a.put(f); b.put(html, f.id); });
  files.push(f);
  return { f };
}
$('file').onchange = async e => {
  const picked = [...e.target.files]; e.target.value = '';
  let last, added = 0, dup = 0, bad = 0;
  for (const p of picked) {
    if (!/\.x?html?$/i.test(p.name) && !/html/.test(p.type)) { bad++; continue; }
    try { const r = await addHtml(p.name, decode(await p.arrayBuffer())); last = r.f; r.dup ? dup++ : added++; } catch (x) { fail(x); break; }
  }
  if (added && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  render();
  if (picked.length === 1 && last) return openFile(last);
  if (bad && !added && !dup) toast('Das ist keine HTML-Datei.');
  else if (picked.length > 1 && last) toast([added && added + ' hinzugefügt', dup && dup + ' schon vorhanden', bad && bad + ' übersprungen (kein HTML)'].filter(Boolean).join(', '));
};
/* Neue Fassung einer Datei: Titel, Ordner, Darstellung und gespeicherte Eingaben bleiben erhalten. */
let replacing = null;
$('replace').onchange = async e => {
  const p = e.target.files[0], f = replacing; e.target.value = ''; replacing = null;
  if (!p || !f) return;
  if (!/\.x?html?$/i.test(p.name) && !/html/.test(p.type)) return toast('Das ist keine HTML-Datei.');
  let html; try { html = decode(await p.arrayBuffer()); } catch (x) { return toast('Die Datei konnte nicht gelesen werden.'); }
  confirmSheet('Datei ersetzen?', `„${f.title}“ wird durch „${p.name}“ ersetzt. Darin gespeicherte Eingaben bleiben erhalten.`, 'Ersetzen', async () => {
    const next = { ...f, name: p.name, size: new Blob([html]).size, chars: html.length };
    try { await tx(['meta', 'html'], 'readwrite', (a, b) => { a.put(next); b.put(html, f.id); }); } catch (x) { return fail(x); }
    Object.assign(f, next); render(); toast('Datei ersetzt');
  });
};
function pasteSheet() {
  const t = el('textarea', { placeholder: '<!DOCTYPE html> …', spellcheck: false }); t.setAttribute('aria-label', 'HTML-Code'); t.setAttribute('autocapitalize', 'off');
  show(h2('HTML-Code einfügen'), t, el('div', { className: 'btns' }, el('button', { textContent: 'Abbrechen', onclick: () => sheet.close() }), el('button', { className: 'go', textContent: 'Speichern und öffnen', onclick: async () => {
    if (!t.value.trim()) return t.focus();
    try { const r = await addHtml('Eingefügt.html', t.value); sheet.close(); render(); openFile(r.f); } catch (x) { fail(x); }
  } })));
  t.focus();
}

/* ---------- Teilen und Sicherung ---------- */
async function shareFile(file) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = el('a', { href: URL.createObjectURL(file), download: file.name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
/* Datei aus einem geöffneten Dokument. Der eigene Tipp ist nötig, weil iOS das Teilen-Menü nur direkt nach einer Berührung öffnet. */
function offerDownload(v) {
  if (!v || !(v.blob instanceof Blob)) return toast('Die Datei konnte nicht erstellt werden.');
  const name = String(v.name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 120) || 'Datei';
  const file = new File([v.blob], name, { type: v.blob.type });
  show(h2('Datei sichern'), el('p', { textContent: `${name}, ${size(file.size)}. Speichere sie zum Beispiel in iCloud Drive.` }), el('div', { className: 'btns' }, el('button', { textContent: 'Abbrechen', onclick: () => sheet.close() }), el('button', { className: 'go', textContent: 'Sichern', onclick: () => { sheet.close(); shareFile(file); } })));
}
async function backup() {
  if (!files.length) return toast('Es gibt noch keine Dateien zum Sichern.');
  const items = [];
  for (const m of files) items.push({ meta: m, html: await get('html', m.id), store: await get('store', m.id) });
  const file = new File([JSON.stringify({ app: 'html-reader', version: 1, folders, items })], `html-reader-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
  /* Eigener Tipp: iOS erlaubt das Teilen-Menü nur direkt nach einer Berührung. */
  show(h2('Sicherung ist bereit'), el('p', { textContent: `${files.length === 1 ? '1 Datei' : files.length + ' Dateien'}, ${size(file.size)}. Speichere sie zum Beispiel in iCloud Drive.` }), el('div', { className: 'btns' }, el('button', { textContent: 'Abbrechen', onclick: () => sheet.close() }), el('button', { className: 'go', textContent: 'Sichern', onclick: () => { sheet.close(); shareFile(file); } })));
}
$('restore').onchange = async e => {
  const p = e.target.files[0]; e.target.value = ''; if (!p) return;
  let d; try { d = JSON.parse(await p.text()); } catch (x) {}
  const valid = d && d.app === 'html-reader' && Array.isArray(d.items) && Array.isArray(d.folders) &&
    d.folders.every(o => o && typeof o.id === 'string' && typeof o.name === 'string') &&
    d.items.every(i => i && i.meta && typeof i.html === 'string' && ['id', 'title', 'name'].every(k => typeof i.meta[k] === 'string'));
  if (!valid) return toast('Das ist keine Sicherung dieser App.');
  /* Vorhandene Dateien bleiben unverändert, nur fehlende kommen dazu. */
  const add = d.items.filter(i => !files.some(f => f.id === i.meta.id));
  const addF = d.folders.filter(o => !folders.some(f => f.id === o.id));
  try { await tx(['meta', 'html', 'store', 'folders'], 'readwrite', (a, b, c, o) => { add.forEach(i => { a.put(i.meta); b.put(i.html, i.meta.id); if (i.store) c.put(i.store, i.meta.id); }); addF.forEach(f => o.put(f)); }); } catch (x) { return fail(x); }
  files.push(...add.map(i => i.meta)); folders.push(...addF); render();
  toast(add.length ? (add.length === 1 ? '1 Datei' : add.length + ' Dateien') + ' wiederhergestellt' : 'Alle Dateien sind schon vorhanden.');
};

/* ---------- Anzeige ---------- */
let doc = null; // { f, html, store, frame, booted }
let opening = false;
async function openFile(f) {
  if (opening || doc) return; opening = true;
  try {
    const [html, store] = await Promise.all([get('html', f.id), get('store', f.id)]);
    f.opened = Date.now(); saveMeta(f);
    doc = { f, html, store: store || {} };
    $('vTitle').textContent = f.title;
    $('viewer').hidden = false; $('library').inert = true; document.body.classList.add('viewing');
    closeFind(); $('textpanel').hidden = true; $('vText').setAttribute('aria-expanded', false);
    setFull(f.full); applyLook(); setPos(f.pos || 0); mount();
  } catch (e) { fail(e); } finally { opening = false; }
}
function mount() {
  const { f, html, store } = doc;
  const cfg = JSON.stringify({ store, zoom: f.zoom || 1, dark: !!f.dark, pos: f.pos || 0 }).replace(/</g, '\\u003c');
  const script = `<script>(${readerInject})(${cfg})<\/script>`;
  /* Direkt hinter den Doctype, damit unser Code vor allen Skripten des Dokuments läuft. */
  const src = html.replace(/^\uFEFF/, '');
  const m = src.match(/^\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<!doctype[^>]*>/i);
  const cut = m ? m[0].length : 0;
  const frame = el('iframe', { title: f.title });
  frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads');
  frame.setAttribute('allow', 'fullscreen; clipboard-write; autoplay; screen-wake-lock *');
  frame.srcdoc = src.slice(0, cut) + script + src.slice(cut);
  doc.frame = frame; doc.booted = false;
  $('stage').replaceChildren(frame);
}
function closeViewer() {
  saveMeta(doc.f); doc = null;
  $('stage').replaceChildren(); $('viewer').hidden = true; $('library').inert = false; document.body.classList.remove('viewing');
  render();
}
const tell = (t, v) => doc && doc.frame.contentWindow.postMessage({ __hr: 1, t, v }, '*');
let posTimer;
function setPos(p) { $('progress').firstElementChild.style.width = p * 100 + '%'; }
addEventListener('message', e => {
  if (!doc || !doc.frame || e.source !== doc.frame.contentWindow || !e.data || e.data.__hr !== 1) return;
  const { t, v } = e.data;
  if (t === 'boot') { if (doc.booted) mount(); else doc.booted = true; } // Neuladen: mit aktuellem Speicher neu starten
  else if (t === 'scroll' && v >= 0 && v <= 1) { doc.f.pos = v; setPos(v); clearTimeout(posTimer); const f = doc.f; posTimer = setTimeout(() => saveMeta(f), 400); }
  else if (t === 'store' && v && typeof v === 'object') { doc.store = v; const id = doc.f.id; tx(['store'], 'readwrite', o => { o.put(v, id); }).catch(fail); }
  else if (t === 'find' && Array.isArray(v)) $('fcount').textContent = !$('fq').value.trim() ? '' : v[1] ? `${+v[0]} von ${+v[1]}` : 'Keine Treffer';
  else if (t === 'download') offerDownload(v);
  else if (t === 'missing') toast('Dieser Link führt zu einer Datei, die hier nicht vorhanden ist.');
});
function applyLook() {
  const f = doc.f;
  $('stage').classList.toggle('dark', !!f.dark); $('dark').checked = !!f.dark;
  $('zVal').textContent = Math.round((f.zoom || 1) * 100) + ' %';
}
function changeLook(p) { Object.assign(doc.f, p); saveMeta(doc.f); applyLook(); tell('look', { zoom: doc.f.zoom || 1, dark: !!doc.f.dark }); }
const zoomBy = d => changeLook({ zoom: Math.min(2.5, Math.max(.5, Math.round(((doc.f.zoom || 1) + d) * 10) / 10)) });
$('zOut').onclick = () => zoomBy(-.1); $('zIn').onclick = () => zoomBy(.1);
$('dark').onchange = e => changeLook({ dark: e.target.checked });
$('vBack').onclick = closeViewer;
$('vText').onclick = () => { closeFind(); $('textpanel').hidden = !$('textpanel').hidden; $('vText').setAttribute('aria-expanded', !$('textpanel').hidden); };

function setFull(on) { doc.f.full = !!on; $('viewer').classList.toggle('full', !!on); $('exitFull').hidden = !on; }
$('vFull').onclick = () => { closeFind(); $('textpanel').hidden = true; setFull(true); saveMeta(doc.f); };
/* Knopf im Vollbild: tippen beendet, ziehen verschiebt */
{
  const b = $('exitFull'); let s = null, moved = false;
  b.onpointerdown = e => { const r = b.getBoundingClientRect(); s = { x: e.clientX, y: e.clientY, l: r.left, t: r.top }; moved = false; b.setPointerCapture(e.pointerId); };
  b.onpointermove = e => {
    if (!s) return; const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!moved && Math.hypot(dx, dy) < 8) return; moved = true;
    b.style.right = b.style.bottom = 'auto';
    b.style.left = Math.min(innerWidth - 50, Math.max(6, s.l + dx)) + 'px'; b.style.top = Math.min(innerHeight - 50, Math.max(6, s.t + dy)) + 'px';
  };
  b.onpointerup = b.onpointercancel = () => { s = null; };
  b.onclick = () => { if (moved) { moved = false; return; } setFull(false); saveMeta(doc.f); };
  addEventListener('resize', () => { b.style.cssText = ''; });
}

let findTimer;
function closeFind() { clearTimeout(findTimer); if (!$('findbar').hidden) tell('find', ''); $('findbar').hidden = true; $('fq').value = ''; $('fcount').textContent = ''; }
$('vFind').onclick = () => { if (!$('findbar').hidden) return closeFind(); $('textpanel').hidden = true; $('findbar').hidden = false; $('fq').focus(); };
$('fq').oninput = () => { clearTimeout(findTimer); findTimer = setTimeout(() => tell('find', $('fq').value), 200); };
$('findbar').onsubmit = e => { e.preventDefault(); $('fq').blur(); };
$('fNext').onclick = () => tell('step', 1); $('fPrev').onclick = () => tell('step', -1); $('fClose').onclick = closeFind;

/* ---------- Start ---------- */
const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
$('install').hidden = standalone || !ios || !!localStorage.getItem('hint');
$('btnHint').onclick = () => { localStorage.setItem('hint', '1'); $('install').hidden = true; };
const dm = matchMedia('(prefers-color-scheme: dark)');
const bar = () => { document.querySelector('meta[name=theme-color]').content = dm.matches ? '#101513' : '#f3f5f4'; };
bar(); dm.addEventListener('change', bar);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
Promise.all([getAll('meta'), getAll('folders')]).then(([a, b]) => { files = a; folders = b; render(); }, e => { console.error(e); toast('Der Speicher ist nicht verfügbar. Ist der private Modus aktiv?'); render(); });
