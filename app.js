/* Health Buddy – Gesundheits-, Ernährungs- und Symptom-Tracker (PWA, 100 % lokal).
 * Daten liegen ausschließlich in IndexedDB (Dexie). Kein Login, keine Cloud, kein Build-Step.
 * Aufbau: 1 Daten & Helfer · 2 Unverträglichkeiten · 3 Auswertung · 4 Ansichten · 5 Aktionen · 6 Start */
'use strict';

const APP_VERSION = '1.0.0'; // bei Updates mit version.json + service-worker.js gleich halten

/* ============================================================
 * 1  DATEN & HELFER
 * ============================================================ */
const db = new Dexie('HealthBuddy');
db.version(1).stores({
  profiles: '++id',                 // Profil inkl. Basis-Profil, Kacheln, Foto (als dataURL)
  logs: '++id, profileId, date, [profileId+date]', // Einträge: food | stool | tag | pain | med | note
  foods: '++id, barcode, name',     // Schnell-Favoriten (Bild als dataURL)
  settings: 'key'                   // Einstellungen (aktives Profil, Erinnerungen, Repo …)
});

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => dateStr(new Date());
const timeStr = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const shiftDate = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return dateStr(d); };
const niceDate = (s) => new Date(s + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
const getSet = async (k, def) => (await db.settings.get(k))?.value ?? def;
const setSet = (k, v) => db.settings.put({ key: k, value: v });

// Kacheln: tone = good (positiv) | neutral | bad (belastend) | sym (Symptom)
const CHILD_TILES = [
  { key: 'fit', emoji: '😄', label: 'Fit / fröhlich', tone: 'good' },
  { key: 'quengelig', emoji: '😤', label: 'Quengelig', tone: 'bad' },
  { key: 'bauchweh', emoji: '🤕', label: 'Bauchweh', tone: 'sym' },
  { key: 'zahnen', emoji: '🦷', label: 'Zahnen', tone: 'bad' },
  { key: 'schlaf', emoji: '😴', label: 'Schlecht geschlafen', tone: 'bad' },
  { key: 'kita', emoji: '🚌', label: 'Kita / unterwegs', tone: 'neutral' },
  { key: 'stress', emoji: '🌪️', label: 'Stress / Reizüberflutung', tone: 'bad' },
  { key: 'event', emoji: '⭐', label: 'Besonderes Ereignis', tone: 'neutral' }
];
const MOTHER_TILES = [
  { key: 'brainfog', emoji: '🌫️', label: 'Erschöpfung / Brainfog', tone: 'bad' },
  { key: 'magen', emoji: '🫃', label: 'Magen / Darm', tone: 'sym' },
  { key: 'reiz', emoji: '🌪️', label: 'Reizüberflutung', tone: 'bad' },
  { key: 'bedarf', emoji: '💊', label: 'Bedarfsmedikament genommen', tone: 'neutral' },
  { key: 'event', emoji: '⭐', label: 'Besonderes Ereignis', tone: 'neutral' }
];
const PAIN = [ // Schmerz-/Migräne-Skala 1–5
  { v: 1, emoji: '😌', label: 'kaum' }, { v: 2, emoji: '🙂', label: 'leicht' }, { v: 3, emoji: '😐', label: 'mittel' },
  { v: 4, emoji: '😣', label: 'stark' }, { v: 5, emoji: '😭', label: 'extrem' }
];
// Stuhl nach Bristol-Skala, vereinfacht auf 5 Stufen (loose = Durchfall-Richtung)
const STOOL = [
  { key: 'hard', label: 'Hart', bristol: '1–2', loose: false },
  { key: 'normal', label: 'Normal', bristol: '3–4', loose: false },
  { key: 'soft', label: 'Weich', bristol: '5', loose: false },
  { key: 'mushy', label: 'Breiig', bristol: '6', loose: true },
  { key: 'liquid', label: 'Flüssig', bristol: '7', loose: true }
];
const STOOL_COLORS = [
  { key: 'braun', label: 'Braun', hex: '#7a5a3c' }, { key: 'hell', label: 'Hell', hex: '#c2a77d' },
  { key: 'grünlich', label: 'Grünlich', hex: '#6d7d45' }, { key: 'gelblich', label: 'Gelblich', hex: '#b9a24a' },
  { key: 'dunkel', label: 'Dunkel', hex: '#3b2c22' }
];
// Kleine SVG-Symbole für die Bristol-Stufen (kein Foto nötig, bewusst abstrakt)
const STOOL_SVG = {
  hard: '<svg viewBox="0 0 56 40"><g fill="#8a6a48"><circle cx="10" cy="22" r="6"/><circle cx="24" cy="14" r="6"/><circle cx="36" cy="26" r="6"/><circle cx="47" cy="15" r="5"/></g></svg>',
  normal: '<svg viewBox="0 0 56 40"><rect x="5" y="13" width="46" height="15" rx="7.5" fill="#8a6a48"/></svg>',
  soft: '<svg viewBox="0 0 56 40"><g fill="#8a6a48"><ellipse cx="14" cy="24" rx="10" ry="8"/><ellipse cx="30" cy="18" rx="11" ry="9"/><ellipse cx="44" cy="25" rx="9" ry="7"/></g></svg>',
  mushy: '<svg viewBox="0 0 56 40"><path d="M5 30c0-8 6-9 9-13 4-6 12-8 18-4 6-1 12 3 11 9 4 2 4 8-2 9H11c-5 0-6-1-6-1z" fill="#8a6a48"/></svg>',
  liquid: '<svg viewBox="0 0 56 40"><path d="M28 5c7 9 12 14 12 20a12 12 0 0 1-24 0c0-6 5-11 12-20z" fill="#7a8f9a"/><path d="M4 36q6-5 12 0t12 0 12 0 12 0" fill="none" stroke="#7a8f9a" stroke-width="3"/></svg>'
};

const S = { // flüchtiger UI-Zustand
  profiles: [], pid: null, tab: 'food', viewDate: todayStr(),
  scanning: false, scan: null, editFav: false, stoolColor: null, lastUndo: null, renderTok: 0
};
const profile = () => S.profiles.find((p) => p.id === S.pid);

async function loadProfiles() { S.profiles = await db.profiles.toArray(); }
async function saveProfile(p) { await db.profiles.put(p); await loadProfiles(); }

async function ensureDefaults() {
  if (await db.profiles.count()) return;
  const base = { photo: null, conditions: [], allergens: [], meds: [], showPain: false };
  await db.profiles.bulkAdd([
    { ...base, name: 'Ich', type: 'mother', emoji: '👩', color: '#c9a66b', showPain: true, tiles: structuredClone(MOTHER_TILES) },
    { ...base, name: 'Sohn', type: 'child', emoji: '👶', color: '#7f9bbd', tiles: structuredClone(CHILD_TILES) }
  ]);
}

/* Bild (File oder Blob) -> verkleinerte JPEG-dataURL; so passt alles klein ins Backup */
async function toDataURL(blob, max = 256) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}

let toastTimer;
function toast(msg, undoFn) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>` + (undoFn ? '<button data-act="undo">Rückgängig</button>' : '');
  S.lastUndo = undoFn || null;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), undoFn ? 6000 : 2800);
}

async function addLog(kind, data) {
  const now = Date.now();
  const id = await db.logs.add({ profileId: S.pid, date: todayStr(), ts: now, kind, ...data });
  return id;
}

/* ============================================================
 * 2  UNVERTRÄGLICHKEITEN – Abgleich von Zutaten mit dem Profil
 * ============================================================ */
// Stichwörter pro Unverträglichkeit (kleingeschrieben). Eigene Begriffe werden direkt gesucht.
const SYN = {
  xylit: ['xylit', 'xylitol', 'e967', 'birkenzucker'],
  sorbit: ['sorbit', 'sorbitol', 'e420'],
  mannit: ['mannit', 'mannitol', 'e421'],
  isomalt: ['isomalt', 'e953'],
  maltit: ['maltit', 'maltitol', 'e965'],
  erythrit: ['erythrit', 'erythritol', 'e968'],
  laktose: ['laktose', 'lactose', 'milchzucker', 'milchpulver', 'molkenpulver', 'milcheiweiß', 'magermilch', 'vollmilch', 'sahne', 'joghurt', 'quark', 'molke', 'whey', 'milk'],
  fruktose: ['fruktose', 'fructose', 'glukose-fruktose', 'glucose-fructose', 'fruchtzucker', 'agavendicksaft', 'invertzucker', 'honig', 'apfelsaft', 'apfelsaftkonzentrat'],
  histamin: ['histamin', 'käse', 'salami', 'thunfisch', 'tomate', 'spinat', 'essig', 'hefeextrakt', 'sauerkraut', 'rotwein', 'schokolade', 'kakao'],
  gluten: ['gluten', 'weizen', 'dinkel', 'roggen', 'gerste', 'hafer', 'wheat', 'rye', 'barley'],
  nuss: ['nuss', 'nüsse', 'haselnuss', 'mandel', 'cashew', 'walnuss', 'nut'],
  soja: ['soja', 'soy'],
  ei: ['ei', 'eier', 'eigelb', 'eiweiß', 'egg']
};
const SUGGEST_ALLERGENS = ['Xylit', 'Sorbit', 'Laktose', 'Fruktose', 'Histamin', 'Gluten'];

/* Liefert alle Suchbegriffe zu einem Unverträglichkeits-Eintrag */
function keysFor(term) {
  const t = term.trim().toLowerCase();
  const out = new Set([t]);
  for (const [k, list] of Object.entries(SYN)) if (k === t || (k.length > 3 && t.includes(k))) list.forEach((x) => out.add(x));
  return [...out].filter((x) => x.length > 1);
}
// Kurze Wörter (z. B. "ei") nur als ganzes Wort treffen, damit "Reis" nicht "Ei" auslöst
function hit(text, key) {
  if (key.length > 3) return text.includes(key);
  return new RegExp(`(^|[^a-zäöüß])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-zäöüß]|$)`).test(text);
}
/* Welche Unverträglichkeiten des Profils stecken im Text? -> [{term, keys}] */
function matchAllergens(prof, text, offTags = []) {
  const low = (text || '').toLowerCase() + ' ' + offTags.join(' ').toLowerCase();
  const found = [];
  for (const term of prof?.allergens || []) {
    const keys = keysFor(term);
    if (keys.some((k) => hit(low, k))) found.push({ term, keys });
  }
  return found;
}
/* Zutatentext sicher escapen und Treffer mit <mark> hervorheben */
function highlight(text, matches) {
  let html = esc(text);
  const keys = [...new Set(matches.flatMap((m) => m.keys))].filter((k) => k.length > 3 || /^e\d/.test(k)).sort((a, b) => b.length - a.length);
  if (!keys.length) return html;
  const re = new RegExp(keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
  return html.replace(re, (m) => `<mark class="warn">${m}</mark>`);
}

/* ============================================================
 * 3  AUSWERTUNG – Tagesbewertung, Muster der letzten 14 Tage, Report
 * ============================================================ */
const stoolOf = (k) => STOOL.find((s) => s.key === k);

/* Tagesbewertung aus allen Einträgen eines Tages */
function dayInfo(logs) {
  if (!logs.length) return { cls: 'none', emoji: '➖', label: 'Noch nichts eingetragen', score: 0 };
  let score = 0;
  for (const l of logs) {
    if (l.kind === 'stool') score += stoolOf(l.type)?.loose ? 2 : l.type === 'hard' ? 1 : 0;
    if (l.kind === 'pain') score += l.level >= 4 ? 2 : l.level === 3 ? 1 : 0;
    if (l.kind === 'tag') score += { sym: 2, bad: 1, good: -1, neutral: 0 }[l.tone] ?? 0;
  }
  if (score <= 1) return { cls: 'good', emoji: '🙂', label: 'Guter Tag', score };
  if (score <= 3) return { cls: 'mid', emoji: '😐', label: 'Wechselhafter Tag', score };
  return { cls: 'bad', emoji: '😣', label: 'Schwieriger Tag', score };
}

/* Muster-Erkennung (rein lokal): vergleicht Symptom-Tage mit symptomfreien Tagen.
 * Einflussfaktoren eines Tages = Essen von heute + gestern (Verdauung braucht Zeit),
 * Medikamente und belastende/neutrale Ereignisse des Tages. */
async function analyze(prof, days = 14) {
  const dates = Array.from({ length: days }, (_, i) => shiftDate(todayStr(), -i)).reverse();
  const all = await db.logs.where('profileId').equals(prof.id).and((l) => dates.includes(l.date)).toArray();
  const byDay = Object.fromEntries(dates.map((d) => [d, all.filter((l) => l.date === d)]));

  const factorsOf = (d) => {
    const f = new Map(); // key -> Anzeigename
    for (const day of [d, shiftDate(d, -1)]) {
      for (const l of byDay[day] || []) {
        if (l.kind !== 'food') continue;
        for (const m of matchAllergens(prof, `${l.name} ${l.ingredients || ''}`, l.offTags || [])) f.set('a:' + m.term, `Unverträglichkeit „${m.term}“ im Essen`);
        f.set('f:' + l.name.toLowerCase(), `„${l.name}“ gegessen`);
      }
    }
    for (const l of byDay[d] || []) {
      if (l.kind === 'med') f.set('m:' + l.name, `Medikament „${l.name}“`);
      if (l.kind === 'tag' && l.tone !== 'sym' && l.tone !== 'good') f.set('t:' + l.label, `„${l.label}“ markiert`);
    }
    return f;
  };
  const defs = [
    { name: 'Flüssiger/breiiger Stuhl', is: (ls) => ls.some((l) => l.kind === 'stool' && stoolOf(l.type)?.loose) },
    { name: 'Beschwerden (Schmerz ≥ 3 oder Symptom-Kachel)', is: (ls) => ls.some((l) => (l.kind === 'pain' && l.level >= 3) || (l.kind === 'tag' && l.tone === 'sym')) }
  ];
  const findings = [];
  for (const def of defs) {
    const active = dates.filter((d) => byDay[d].length); // Tage ganz ohne Einträge zählen nicht
    const bad = active.filter((d) => def.is(byDay[d]));
    const good = active.filter((d) => !def.is(byDay[d]));
    if (bad.length < 2) continue;
    const fb = bad.map(factorsOf), fg = good.map(factorsOf);
    const names = new Map();
    [...fb, ...fg].forEach((m) => m.forEach((v, k) => names.set(k, v)));
    for (const [k, label] of names) {
      const nb = fb.filter((m) => m.has(k)).length, ng = fg.filter((m) => m.has(k)).length;
      const rb = nb / bad.length, rg = good.length ? ng / good.length : 0;
      if (nb >= 2 && rb >= 0.5 && rb > rg + 0.2) {
        findings.push({ score: rb - rg, text: `Auffällig (${def.name}): An ${nb} von ${bad.length} Tagen damit war: ${label}. An den anderen Tagen: ${ng} von ${good.length}.` });
      }
    }
  }
  findings.sort((a, b) => b.score - a.score);
  return { findings: findings.slice(0, 6), dates, byDay };
}

const logLine = (l) => {
  const t = timeStr(l.ts);
  if (l.kind === 'food') return `🍽️ ${l.name}`;
  if (l.kind === 'stool') return `💩 ${stoolOf(l.type)?.label || l.type}${l.color ? ' · ' + l.color : ''}`;
  if (l.kind === 'tag') return `${l.emoji} ${l.label}`;
  if (l.kind === 'pain') return `${PAIN[l.level - 1]?.emoji || ''} Schmerz/Migräne ${l.level}/5`;
  if (l.kind === 'med') return `💊 ${l.name}${l.dose ? ' ' + l.dose : ''}`;
  if (l.kind === 'note') return `📝 ${l.text}`;
  return t;
};

/* Kompakter Markdown-Report für eine lokale KI / einen Chat */
async function buildReport(prof) {
  const { findings, dates, byDay } = await analyze(prof);
  const L = [];
  L.push(`# Gesundheits-Report: ${prof.name} (${prof.type === 'child' ? 'Kleinkind' : 'Erwachsene'})`);
  L.push(`Zeitraum: ${dates[0]} bis ${dates[dates.length - 1]} · erstellt am ${new Date().toLocaleString('de-DE')} · Health Buddy ${APP_VERSION}`, '');
  L.push('## Basis-Profil');
  L.push(`- Vorerkrankungen/chronisch: ${prof.conditions.join(', ') || 'keine angegeben'}`);
  L.push(`- Bekannte Unverträglichkeiten: ${prof.allergens.join(', ') || 'keine angegeben'}`);
  L.push(`- Feste Medikamente/Supplements: ${prof.meds.map((m) => `${m.name}${m.dose ? ' ' + m.dose : ''} (${m.rhythm})`).join('; ') || 'keine angegeben'}`, '');
  L.push('## Automatisch erkannte Auffälligkeiten (lokale Heuristik, keine Diagnose)');
  L.push(...(findings.length ? findings.map((f) => `- ${f.text}`) : ['- Noch keine eindeutigen Muster (zu wenige Daten).']), '');
  L.push('## Verlauf pro Tag');
  for (const d of [...dates].reverse()) {
    const ls = byDay[d];
    if (!ls.length) continue;
    L.push(`### ${d} (${niceDate(d).split(',')[0]}) – ${dayInfo(ls).label}`);
    const grp = (kind, title, fmt) => { const x = ls.filter((l) => l.kind === kind); if (x.length) L.push(`- ${title}: ${x.map(fmt).join('; ')}`); };
    grp('food', 'Essen', (l) => `${timeStr(l.ts)} ${l.name}${l.ingredients ? ' [' + l.ingredients.slice(0, 160) + ']' : ''}`);
    grp('stool', 'Stuhl', (l) => `${timeStr(l.ts)} ${stoolOf(l.type)?.label} (Bristol ${stoolOf(l.type)?.bristol})${l.color ? ', ' + l.color : ''}`);
    grp('pain', 'Schmerz/Migräne', (l) => `${l.level}/5`);
    grp('tag', 'Befinden/Ereignisse', (l) => l.label);
    grp('med', 'Medikamente', (l) => `${timeStr(l.ts)} ${l.name}${l.dose ? ' ' + l.dose : ''}`);
    grp('note', 'Notizen', (l) => l.text);
  }
  L.push('', '## Auftrag an die KI', 'Bitte suche Zusammenhänge zwischen Essen/Zutaten, Medikamenten, Stress-Ereignissen und Stuhl/Beschwerden, berücksichtige das Basis-Profil und nenne Hypothesen mit Unsicherheit. Dies ist keine ärztliche Diagnose.');
  return L.join('\n');
}

/* ============================================================
 * 4  ANSICHTEN (liefern HTML-Strings; Ereignisse laufen über data-act)
 * ============================================================ */
const TABS = [['food', '🍽️', 'Essen'], ['stool', '💩', 'Stuhl'], ['mood', '🧠', 'Befinden'], ['day', '📊', 'Tag'], ['settings', '⚙️', 'Mehr']];
const isDesktop = () => matchMedia('(min-width: 1100px)').matches;

function renderHeader() {
  $('#profiles').innerHTML = S.profiles.map((p) => `
    <button class="prof ${p.id === S.pid ? 'on' : ''}" style="--pc:${esc(p.color)}" data-act="profile" data-id="${p.id}" role="tab" aria-selected="${p.id === S.pid}">
      <span class="ava">${p.photo ? `<img src="${p.photo}" alt="">` : esc(p.emoji || '🙂')}</span>${esc(p.name)}
    </button>`).join('');
}
function renderNav() {
  $('#nav').innerHTML = TABS.map(([k, e, l]) => `<button data-act="tab" data-tab="${k}" class="${S.tab === k ? 'on' : ''}"><span>${e}</span>${l}</button>`).join('');
}

/* ---------- Essen ---------- */
async function viewFood() {
  const p = profile();
  const foods = await db.foods.toArray();
  let h = `<h2>🍽️ Essen &amp; Snacks</h2><div class="card">
    <button class="btn primary big" data-act="${S.scanning ? 'scanStop' : 'scanStart'}">${S.scanning ? '✋ Scanner stoppen' : '📷 Barcode scannen'}</button>
    ${S.scanning ? '<div id="reader" style="margin-top:10px"></div>' : ''}
    <div class="row" style="margin-top:10px"><input class="grow" type="search" id="barcode" inputmode="numeric" placeholder="oder Nummer eintippen" data-enter="lookupInput">
    <button class="btn" data-act="lookupInput">🔎</button></div></div>`;
  if (S.scan) h += scanCard(p);
  h += `<h2>⭐ Schnell-Favoriten <button class="btn small" data-act="toggleEditFav" style="float:right">${S.editFav ? 'Fertig' : '✏️'}</button></h2><div class="grid">`;
  h += foods.map((f) => {
    const m = matchAllergens(p, `${f.name} ${f.ingredients || ''}`, f.offTags || []);
    return `<button class="tile" data-act="${S.editFav ? 'noop' : 'logFav'}" data-id="${f.id}">
      ${S.editFav ? `<span class="del" data-act="delFav" data-id="${f.id}">✕</span>` : ''}
      ${m.length ? `<span class="badge warn" title="${esc(m.map((x) => x.term).join(', '))}">⚠️</span>` : ''}
      ${f.image ? `<img class="pic" src="${f.image}" alt="">` : '<span class="em">🍴</span>'}${esc(f.name)}</button>`;
  }).join('');
  h += `</div>${foods.length ? '' : '<p class="muted">Noch leer – scanne etwas oder lege unten etwas an.</p>'}
    <details class="card"><summary>➕ Neu anlegen (ohne Scan)</summary>
      <input type="text" id="nf-name" placeholder="Name, z. B. Apfel" style="margin:6px 0">
      <input type="text" id="nf-ing" placeholder="Zutaten (optional, für Warnungen &amp; Auswertung)" style="margin:6px 0">
      <div class="row"><button class="btn" data-act="pickPhoto" data-target="newfood">📷 Bild</button><span id="nf-pic" class="muted"></span>
      <button class="btn primary" data-act="addFav" style="margin-left:auto">Speichern</button></div></details>`;
  return h;
}
function scanCard(p) {
  const r = S.scan;
  if (r.error) return `<div class="warnbox">${esc(r.error)}</div>`;
  const matches = matchAllergens(p, r.ingredients, r.offTags);
  return `<div class="card"><div class="product">${r.image ? `<img src="${r.image}" alt="">` : '<img alt="">'}
    <div><b>${esc(r.name)}</b><p class="muted">${esc(r.brand || '')} · ${esc(r.barcode)}</p></div></div>
    ${matches.length ? `<div class="warnbox">⚠️ Passt zu ${esc(p.name)}s Unverträglichkeiten: <b>${esc(matches.map((m) => m.term).join(', '))}</b></div>`
      : p.allergens.length ? `<div class="okbox">✅ Nichts Bekanntes für ${esc(p.name)} gefunden</div>` : ''}
    <p>${r.ingredients ? highlight(r.ingredients, matches) : '<span class="muted">Keine Zutaten hinterlegt.</span>'}</p>
    <div class="row" style="margin-top:8px"><button class="btn primary grow" data-act="scanLog">✔ Gegessen</button>
    <button class="btn grow" data-act="scanFav">⭐ Favorit</button></div></div>`;
}

/* ---------- Stuhl ---------- */
async function viewStool() {
  return `<h2>💩 Stuhl</h2><div class="card"><p class="muted">Optional zuerst eine Farbe wählen, dann auf die Form tippen – das speichert sofort.</p>
    <div class="dots">${STOOL_COLORS.map((c) => `<div class="dot-wrap"><button class="dot ${S.stoolColor === c.key ? 'on' : ''}" style="background:${c.hex}" data-act="stoolColor" data-c="${c.key}" aria-label="${c.label}"></button>${c.label}</div>`).join('')}</div></div>
    <div class="grid">${STOOL.map((s) => `<button class="tile" data-act="stool" data-type="${s.key}">${STOOL_SVG[s.key]}<b>${s.label}</b><span class="muted">Bristol ${s.bristol}</span></button>`).join('')}</div>`;
}

/* ---------- Befinden ---------- */
async function viewMood() {
  const p = profile();
  const logs = await db.logs.where({ profileId: p.id, date: todayStr() }).toArray();
  const on = new Set(logs.filter((l) => l.kind === 'tag').map((l) => l.label));
  const pain = logs.find((l) => l.kind === 'pain');
  let h = `<h2>🧠 Befinden &amp; Ereignisse</h2>`;
  if (p.showPain) h += `<h3>Schmerz / Migräne heute</h3><div class="scale">${PAIN.map((x) => `<button class="tile ${pain?.level === x.v ? 'on t-bad' : ''}" data-act="pain" data-v="${x.v}"><span class="em">${x.emoji}</span>${x.v}</button>`).join('')}</div>`;
  h += `<h3>Heute</h3><div class="grid">${p.tiles.map((t, i) => `<button class="tile t-${t.tone} ${on.has(t.label) ? 'on' : ''}" data-act="tile" data-i="${i}"><span class="em">${esc(t.emoji)}</span>${esc(t.label)}</button>`).join('')}</div>`;
  if (p.meds.length) {
    h += `<h3>Medikamente / Supplements</h3><div class="grid">${p.meds.map((m, i) => {
      const n = logs.filter((l) => l.kind === 'med' && l.name === m.name).length;
      return `<button class="tile ${n ? 'on' : ''}" data-act="med" data-i="${i}">${n ? `<span class="badge">${n}×</span>` : ''}<span class="em">💊</span>${esc(m.name)}<span class="muted">${esc(m.dose || '')} ${m.rhythm === 'bei Bedarf' ? '· bei Bedarf' : ''}</span></button>`;
    }).join('')}</div>`;
  }
  h += `<details class="card" style="margin-top:14px"><summary>📝 Notiz hinzufügen</summary><textarea id="note" rows="3" placeholder="Kurz und knapp …"></textarea>
    <button class="btn primary" data-act="saveNote" style="margin-top:8px">Speichern</button></details>`;
  return h;
}

/* ---------- Tag / Dashboard ---------- */
async function viewDay() {
  const p = profile();
  const d = S.viewDate;
  const logs = (await db.logs.where({ profileId: p.id, date: d }).toArray()).sort((a, b) => a.ts - b.ts);
  const info = dayInfo(logs);
  const names = (k) => logs.filter((l) => l.kind === k);
  const { findings } = await analyze(p);
  let h = `<div class="datenav"><button class="btn small" data-act="dateGo" data-n="-1">‹</button><b>${d === todayStr() ? 'Heute · ' : ''}${niceDate(d)}</b>
    <button class="btn small" data-act="dateGo" data-n="1" ${d >= todayStr() ? 'disabled' : ''}>›</button></div>
    <div class="card"><div class="mood"><div class="orb ${info.cls}">${info.emoji}</div><div><b>Wie war der Tag?</b><br>${info.label}<br><span class="muted">${esc(p.name)}</span></div></div>
    <div class="chips" style="margin-top:10px">
      ${names('food').map((l) => `<span class="chip">🍽️ ${esc(l.name)}</span>`).join('')}
      ${names('stool').map((l) => `<span class="chip">💩 ${esc(stoolOf(l.type)?.label)}</span>`).join('')}
      ${names('med').map((l) => `<span class="chip">💊 ${esc(l.name)}</span>`).join('')}
      ${names('tag').map((l) => `<span class="chip">${esc(l.emoji)} ${esc(l.label)}</span>`).join('')}
      ${names('pain').map((l) => `<span class="chip">${PAIN[l.level - 1].emoji} Schmerz ${l.level}/5</span>`).join('')}</div></div>
    <div class="card"><h3 style="margin-top:0">Verlauf</h3>${logs.length ? logs.map((l) => `<div class="line"><span class="t">${timeStr(l.ts)}</span><span>${esc(logLine(l))}</span><button class="x" data-act="delLog" data-id="${l.id}" aria-label="Löschen">✕</button></div>`).join('') : '<p class="muted">Keine Einträge.</p>'}</div>
    <div class="card"><h3 style="margin-top:0">🔍 Muster (letzte 14 Tage)</h3>${findings.length ? findings.map((f) => `<div class="finding">${esc(f.text)}</div>`).join('') : '<p class="muted">Noch keine eindeutigen Muster – dafür braucht es ein paar Tage mit Einträgen.</p>'}
    <p class="muted">Lokale Heuristik, keine Diagnose.</p></div>
    <div class="card"><h3 style="margin-top:0">🤖 KI-Report</h3><div class="row"><button class="btn primary grow" data-act="copyReport">📋 Kopieren</button>
    <button class="btn grow" data-act="saveReport">💾 .md speichern</button><button class="btn grow" data-act="copyJson">{ } JSON</button></div></div>`;
  return h;
}

/* ---------- Einstellungen ---------- */
const chips = (list, field) => `<div class="chips">${list.map((x, i) => `<span class="chip">${esc(x)}<button data-act="chipDel" data-f="${field}" data-i="${i}" aria-label="Entfernen">✕</button></span>`).join('')}</div>`;
const adder = (field, ph) => `<div class="row"><input class="grow" type="text" id="add-${field}" placeholder="${ph}" data-enter="chipAdd" data-f="${field}"><button class="btn" data-act="chipAdd" data-f="${field}">＋</button></div>`;

async function viewSettings() {
  const p = profile();
  const rem = await getSet('reminders', { check: { on: false, time: '12:00' }, evening: { on: false, time: '20:00' } });
  const repo = await getSet('repo', '');
  const remRow = (k, title) => `<div class="row" style="margin:6px 0"><label class="chk grow"><input type="checkbox" data-change="remOn" data-k="${k}" ${rem[k].on ? 'checked' : ''}>${title}</label>
    <input type="time" style="width:130px" value="${rem[k].time}" data-change="remTime" data-k="${k}"></div>`;
  return `<h2>⚙️ Einstellungen für ${esc(p.name)}</h2>
  <div class="card"><h3 style="margin-top:0">Profil</h3><div class="row">
    <button class="tile" style="width:90px" data-act="pickPhoto" data-target="profile"><span class="em">${p.photo ? `<img class="pic" src="${p.photo}" alt="">` : '📷'}</span></button>
    <input class="grow" type="text" id="pname" value="${esc(p.name)}" data-change="rename" aria-label="Name"></div>
    <label class="chk"><input type="checkbox" data-change="showPain" ${p.showPain ? 'checked' : ''}>Schmerz-/Migräne-Skala anzeigen</label></div>

  <div class="card"><h3 style="margin-top:0">🩺 Vorerkrankungen / chronisch</h3>${chips(p.conditions, 'conditions')}${adder('conditions', 'z. B. Migräne, Reizdarm')}</div>

  <div class="card"><h3 style="margin-top:0">🚫 Unverträglichkeiten / Allergene</h3>${chips(p.allergens, 'allergens')}
    <div class="chips">${SUGGEST_ALLERGENS.filter((s) => !p.allergens.some((a) => a.toLowerCase() === s.toLowerCase())).map((s) => `<button class="chip sugg" data-act="suggAdd" data-v="${s}">＋ ${s}</button>`).join('')}</div>
    ${adder('allergens', 'eigener Begriff')}<p class="muted">Werden bei Scans, Favoriten und der Auswertung automatisch berücksichtigt.</p></div>

  <div class="card"><h3 style="margin-top:0">💊 Feste Medikamente / Supplements</h3>
    ${p.meds.map((m, i) => `<div class="line"><span>💊 <b>${esc(m.name)}</b> ${esc(m.dose || '')} · ${esc(m.rhythm)}</span><button class="x" data-act="medDel" data-i="${i}">✕</button></div>`).join('')}
    <div class="row" style="margin-top:8px"><input class="grow" type="text" id="m-name" placeholder="Name"><input type="text" id="m-dose" placeholder="Dosis" style="width:100px">
    <select id="m-rhythm" style="width:130px"><option>täglich</option><option>bei Bedarf</option></select><button class="btn" data-act="medAdd">＋</button></div></div>

  <div class="card"><h3 style="margin-top:0">🧩 Kacheln „Befinden“</h3>
    <div class="chips">${p.tiles.map((t, i) => `<span class="chip">${esc(t.emoji)} ${esc(t.label)}<button data-act="tileDel" data-i="${i}">✕</button></span>`).join('')}</div>
    <div class="row"><input type="text" id="t-emoji" placeholder="😀" style="width:70px"><input class="grow" type="text" id="t-label" placeholder="Name der Kachel">
    <select id="t-tone" style="width:140px"><option value="neutral">😐 neutral</option><option value="good">😊 positiv</option><option value="bad">😣 belastend</option><option value="sym">🤢 Symptom</option></select>
    <button class="btn" data-act="tileAdd">＋</button></div></div>

  <div class="card"><h3 style="margin-top:0">🔔 Erinnerungen (alle Profile)</h3>${remRow('check', 'Tages-Check')}${remRow('evening', 'Abend-Zusammenfassung')}
    <p class="muted">Erscheinen, solange die App geöffnet oder im Hintergrund aktiv ist (Browser-Einschränkung ohne Server).</p></div>

  <div class="card"><h3 style="margin-top:0">💾 Backup</h3><div class="row"><button class="btn grow" data-act="export">📤 Exportieren (JSON)</button><button class="btn grow" data-act="pickImport">📥 Importieren</button></div>
    <p class="muted">Enthält alle Profile, Profilbilder, Favoriten und Einträge. Import ersetzt die vorhandenen Daten.</p></div>

  <div class="card"><h3 style="margin-top:0">🔄 App-Version</h3><p>Installiert: <b>${APP_VERSION}</b></p><p id="upd" class="muted"></p>
    <button class="btn primary big" data-act="checkUpdate">Nach Updates suchen / App aktualisieren</button>
    <details><summary>Optional: GitHub-Repository für Releases</summary><input type="text" id="repo" value="${esc(repo)}" placeholder="benutzer/repository" data-change="repo"></details>
    <p class="muted">Deine Daten bleiben beim Update erhalten.</p></div>`;
}

/* ---------- Rendern ---------- */
async function render() {
  const tok = ++S.renderTok;
  await stopScanner();
  if (isDesktop() && S.tab === 'day') S.tab = 'food';
  renderHeader(); renderNav();
  const views = { food: viewFood, stool: viewStool, mood: viewMood, day: viewDay, settings: viewSettings };
  const html = await views[S.tab]();
  if (tok !== S.renderTok) return; // neuere Anfrage hat übernommen
  $('#view').innerHTML = html;
  $('#dash').innerHTML = isDesktop() ? await viewDay() : '';
  if (S.scanning) startScanner();
}
const refreshDash = async () => { if (isDesktop()) $('#dash').innerHTML = await viewDay(); };
matchMedia('(min-width: 1100px)').addEventListener('change', render);

/* ============================================================
 * 5  AKTIONEN
 * ============================================================ */
let scanner = null;
async function startScanner() {
  try {
    scanner = new Html5Qrcode('reader');
    await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 260, height: 140 } }, (code) => {
      S.scanning = false;
      lookup(code);
    });
  } catch (e) {
    S.scanning = false; S.scan = { error: 'Kamera nicht verfügbar (Berechtigung? HTTPS/localhost nötig). Du kannst die Nummer auch eintippen.' };
    render();
  }
}
async function stopScanner() {
  if (!scanner) return;
  const s = scanner; scanner = null;
  try { await s.stop(); s.clear(); } catch { /* war schon gestoppt */ }
}

/* Open Food Facts abfragen */
async function lookup(code) {
  code = String(code).replace(/\D/g, '');
  if (!code) return;
  S.scan = { name: 'Suche …', barcode: code, ingredients: '' }; await render();
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,ingredients_text,ingredients_text_de,allergens_tags,image_front_small_url,image_url`);
    const j = await r.json();
    if (j.status !== 1) { S.scan = { error: `Produkt ${code} nicht gefunden. Lege es unten manuell an.` }; return render(); }
    const pr = j.product;
    let image = pr.image_front_small_url || pr.image_url || null;
    try { image = await toDataURL(await (await fetch(image)).blob(), 200); } catch { /* sonst URL behalten */ }
    S.scan = { barcode: code, name: pr.product_name || 'Unbenannt', brand: pr.brands || '', ingredients: pr.ingredients_text_de || pr.ingredients_text || '', offTags: pr.allergens_tags || [], image };
  } catch { S.scan = { error: 'Keine Verbindung zu Open Food Facts (offline?).' }; }
  render();
}

let pendingPhoto = null; // { target, dataUrl }
const patchProfile = async (fn) => { const p = structuredClone(profile()); fn(p); await saveProfile(p); render(); };

const ACT = {
  noop() {},
  profile: async (el) => { S.pid = Number(el.dataset.id); await setSet('activePid', S.pid); S.scan = null; render(); },
  tab: (el) => { S.tab = el.dataset.tab; S.scanning = false; render(); },
  undo: async () => { const fn = S.lastUndo; $('#toast').classList.remove('show'); if (fn) { await fn(); render(); } },

  /* Essen */
  scanStart: () => { S.scanning = true; S.scan = null; render(); },
  scanStop: () => { S.scanning = false; render(); },
  lookupInput: () => lookup($('#barcode').value),
  toggleEditFav: () => { S.editFav = !S.editFav; render(); },
  async delFav(el, e) { e.stopPropagation(); if (confirm('Favorit löschen?')) { await db.foods.delete(Number(el.dataset.id)); render(); } },
  async logFav(el) {
    const f = await db.foods.get(Number(el.dataset.id));
    const id = await addLog('food', { name: f.name, ingredients: f.ingredients || '', offTags: f.offTags || [] });
    const m = matchAllergens(profile(), `${f.name} ${f.ingredients || ''}`, f.offTags || []);
    toast(m.length ? `⚠️ ${f.name}: enthält ${m.map((x) => x.term).join(', ')}` : `✔ ${f.name} eingetragen`, () => db.logs.delete(id));
    refreshDash();
  },
  async scanLog() {
    const r = S.scan; const id = await addLog('food', { name: r.name, ingredients: r.ingredients, offTags: r.offTags || [] });
    toast(`✔ ${r.name} eingetragen`, () => db.logs.delete(id)); refreshDash();
  },
  async scanFav() {
    const r = S.scan;
    await db.foods.add({ name: r.name, barcode: r.barcode, ingredients: r.ingredients, offTags: r.offTags || [], image: r.image });
    S.scan = null; toast('⭐ Als Favorit gespeichert'); render();
  },
  async addFav() {
    const name = $('#nf-name').value.trim(); if (!name) return toast('Bitte einen Namen eingeben');
    await db.foods.add({ name, ingredients: $('#nf-ing').value.trim(), image: pendingPhoto?.target === 'newfood' ? pendingPhoto.dataUrl : null, offTags: [] });
    pendingPhoto = null; render();
  },

  /* Stuhl */
  stoolColor: (el) => { S.stoolColor = S.stoolColor === el.dataset.c ? null : el.dataset.c; render(); },
  async stool(el) {
    const id = await addLog('stool', { type: el.dataset.type, color: S.stoolColor });
    toast(`✔ ${stoolOf(el.dataset.type).label} eingetragen`, () => db.logs.delete(id));
    S.stoolColor = null; render();
  },

  /* Befinden */
  async tile(el) { // Mehrfachauswahl: nochmal tippen = wieder abwählen
    const t = profile().tiles[Number(el.dataset.i)];
    const ex = await db.logs.where({ profileId: S.pid, date: todayStr() }).and((l) => l.kind === 'tag' && l.label === t.label).toArray();
    if (ex.length) await db.logs.bulkDelete(ex.map((x) => x.id));
    else await addLog('tag', { label: t.label, emoji: t.emoji, tone: t.tone });
    render();
  },
  async pain(el) {
    const v = Number(el.dataset.v);
    const ex = await db.logs.where({ profileId: S.pid, date: todayStr() }).and((l) => l.kind === 'pain').toArray();
    await db.logs.bulkDelete(ex.map((x) => x.id));
    if (!ex.some((x) => x.level === v)) await addLog('pain', { level: v });
    render();
  },
  async med(el) {
    const m = profile().meds[Number(el.dataset.i)];
    const id = await addLog('med', { name: m.name, dose: m.dose, rhythm: m.rhythm });
    toast(`💊 ${m.name} eingetragen`, () => db.logs.delete(id)); render();
  },
  async saveNote() { const t = $('#note').value.trim(); if (!t) return; await addLog('note', { text: t }); toast('📝 Notiz gespeichert'); render(); },

  /* Tag */
  dateGo: (el) => { S.viewDate = shiftDate(S.viewDate, Number(el.dataset.n)); render(); },
  async delLog(el) { await db.logs.delete(Number(el.dataset.id)); render(); },
  async copyReport() { await copyText(await buildReport(profile())); toast('📋 Report kopiert – in die KI einfügen'); },
  async saveReport() { download(`report-${profile().name}-${todayStr()}.md`, await buildReport(profile()), 'text/markdown'); },
  async copyJson() {
    const p = profile(); const { dates, byDay } = await analyze(p);
    const { photo, ...prof } = p;
    await copyText(JSON.stringify({ profil: prof, tage: dates.map((d) => ({ datum: d, eintraege: byDay[d].map(({ id, profileId, ...x }) => x) })) }, null, 1));
    toast('📋 JSON kopiert');
  },

  /* Einstellungen */
  pickPhoto: (el) => { pendingPhoto = { target: el.dataset.target }; $('#file-photo').click(); },
  chipAdd(el) {
    const f = el.dataset.f, inp = $('#add-' + f), v = inp.value.trim(); if (!v) return;
    patchProfile((p) => { if (!p[f].includes(v)) p[f].push(v); });
  },
  suggAdd: (el) => patchProfile((p) => p.allergens.push(el.dataset.v)),
  chipDel: (el) => patchProfile((p) => p[el.dataset.f].splice(Number(el.dataset.i), 1)),
  medAdd() {
    const name = $('#m-name').value.trim(); if (!name) return;
    patchProfile((p) => p.meds.push({ name, dose: $('#m-dose').value.trim(), rhythm: $('#m-rhythm').value }));
  },
  medDel: (el) => patchProfile((p) => p.meds.splice(Number(el.dataset.i), 1)),
  tileAdd() {
    const label = $('#t-label').value.trim(); if (!label) return;
    patchProfile((p) => p.tiles.push({ key: 'c' + Date.now(), emoji: $('#t-emoji').value.trim() || '🔹', label, tone: $('#t-tone').value }));
  },
  tileDel: (el) => patchProfile((p) => p.tiles.splice(Number(el.dataset.i), 1)),

  /* Backup */
  pickImport: () => $('#file-import').click(),
  async export() {
    const data = { app: 'health-buddy', version: APP_VERSION, exported: new Date().toISOString(),
      profiles: await db.profiles.toArray(), logs: await db.logs.toArray(), foods: await db.foods.toArray(), settings: await db.settings.toArray() };
    download(`health-buddy-backup-${todayStr()}.json`, JSON.stringify(data), 'application/json');
  },

  /* Update */
  async checkUpdate() {
    const out = $('#upd'); out.textContent = 'Prüfe …';
    let remote = null;
    try { remote = (await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json()).version; } catch { /* offline */ }
    const repo = await getSet('repo', '');
    if (repo) { try { remote = (await (await fetch(`https://api.github.com/repos/${repo}/releases/latest`)).json()).tag_name?.replace(/^v/, '') || remote; } catch { /* ignorieren */ } }
    if (!remote) { out.textContent = 'Keine Verbindung – Update-Prüfung nicht möglich.'; return; }
    const newer = remote.localeCompare(APP_VERSION, undefined, { numeric: true }) > 0;
    out.textContent = newer ? `Neue Version ${remote} verfügbar – wird geladen …` : `Aktuell (${APP_VERSION}). Lade trotzdem frische Dateien …`;
    await applyUpdate();
  }
};

/* Service-Worker + Caches leeren, frische Dateien holen, neu laden. IndexedDB bleibt unberührt. */
async function applyUpdate() {
  try {
    (await navigator.serviceWorker?.getRegistrations() || []).forEach((r) => r.unregister());
    (await caches.keys()).forEach((k) => caches.delete(k));
    const files = ['./', 'index.html', 'styles.css', 'app.js', 'manifest.json', 'version.json', 'vendor/dexie.min.js', 'vendor/html5-qrcode.min.js'];
    await Promise.all(files.map((f) => fetch(f, { cache: 'reload' }).catch(() => {}))); // HTTP-Cache auffrischen
  } finally { location.reload(); }
}

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); }
  catch { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); }
}
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---------- Ereignis-Verteiler ---------- */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const fn = ACT[el.dataset.act]; if (fn) fn(el, e);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const el = e.target.closest('[data-enter]'); if (el) ACT[el.dataset.enter](el, e);
});
document.addEventListener('change', async (e) => {
  const el = e.target.closest('[data-change]'); if (!el) return;
  const k = el.dataset.k;
  if (el.dataset.change === 'rename') patchProfile((p) => { p.name = el.value.trim() || p.name; });
  if (el.dataset.change === 'showPain') patchProfile((p) => { p.showPain = el.checked; });
  if (el.dataset.change === 'repo') await setSet('repo', el.value.trim());
  if (el.dataset.change === 'remOn' || el.dataset.change === 'remTime') {
    const rem = await getSet('reminders', { check: { on: false, time: '12:00' }, evening: { on: false, time: '20:00' } });
    if (el.dataset.change === 'remOn') {
      rem[k].on = el.checked;
      if (el.checked && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
      if (el.checked && Notification.permission === 'denied') toast('Benachrichtigungen sind im Browser blockiert');
    } else { rem[k].time = el.value; rem[k].last = null; }
    await setSet('reminders', rem);
  }
});
$('#file-photo').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f || !pendingPhoto) return;
  const dataUrl = await toDataURL(f, pendingPhoto.target === 'profile' ? 256 : 200);
  if (pendingPhoto.target === 'profile') { await patchProfile((p) => { p.photo = dataUrl; }); pendingPhoto = null; }
  else { pendingPhoto.dataUrl = dataUrl; const s = $('#nf-pic'); if (s) s.textContent = '✔ Bild gewählt'; }
});
$('#file-import').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (d.app !== 'health-buddy' || !Array.isArray(d.profiles)) throw new Error('format');
    if (!confirm('Backup einspielen? Die aktuellen Daten auf diesem Gerät werden ersetzt.')) return;
    await db.transaction('rw', db.profiles, db.logs, db.foods, db.settings, async () => {
      await Promise.all([db.profiles.clear(), db.logs.clear(), db.foods.clear(), db.settings.clear()]);
      await db.profiles.bulkPut(d.profiles); await db.logs.bulkPut(d.logs || []);
      await db.foods.bulkPut(d.foods || []); await db.settings.bulkPut(d.settings || []);
    });
    await loadProfiles(); S.pid = S.profiles[0]?.id; toast('✔ Backup eingespielt'); render();
  } catch { toast('Das ist keine gültige Health-Buddy-Sicherung'); }
});

/* ---------- Erinnerungen (laufen, solange die App aktiv ist) ---------- */
async function checkReminders() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const rem = await getSet('reminders'); if (!rem) return;
  const now = new Date(), mins = now.getHours() * 60 + now.getMinutes();
  const text = { check: ['Tages-Check', 'Kurz eintragen, wie es heute läuft 🙂'], evening: ['Abend-Zusammenfassung', 'Wie war der Tag? Schau dir die Übersicht an 📊'] };
  let changed = false;
  for (const k of ['check', 'evening']) {
    const r = rem[k]; if (!r?.on || r.last === todayStr()) continue;
    const [h, m] = r.time.split(':').map(Number), diff = mins - (h * 60 + m);
    if (diff >= 0 && diff <= 120) { // nicht mehr nachträglich auslösen, wenn die App erst viel später geöffnet wird
      r.last = todayStr(); changed = true;
      const reg = await navigator.serviceWorker?.getRegistration();
      const opts = { body: text[k][1], icon: 'icons/icon-192.png', tag: 'hb-' + k };
      if (reg) reg.showNotification('Health Buddy · ' + text[k][0], opts); else new Notification('Health Buddy · ' + text[k][0], opts);
    }
  }
  if (changed) await setSet('reminders', rem);
}

/* ============================================================
 * 6  START
 * ============================================================ */
(async function init() {
  await ensureDefaults();
  await loadProfiles();
  const saved = await getSet('activePid');
  S.pid = S.profiles.some((p) => p.id === saved) ? saved : S.profiles[0].id;
  await render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('service-worker.js').catch(() => {});
  checkReminders(); setInterval(checkReminders, 60000);
})();
