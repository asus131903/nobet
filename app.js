/* Nöbet Listesi arayüzü. Kodda kişi adı, e-posta ya da sır yok: veri window.Store üzerinden gelir. */
(() => {
'use strict';
const MON = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const GK = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
/* Semih ayrı bir kural isterse bu ayarlar değişir */
const AYAR = { istisna: true, mazeretSor: true };
const KATEGORI = { saglik: 'Sağlık', sinav: 'Sınav / eğitim', aile: 'Aile olayı', diger: 'Diğer' };
const AKSIYON = { onay: 'onayladı', istisna: 'İSTİSNA olarak onayladı', ret: 'reddetti', beklemeye_al: 'beklemeye aldı', istisna_kaldir: 'istisnayı kaldırdı' };

/* Tatil önerisi: sabit resmî günler + dini bayramlar (Umm al-Qura takviminden HESAPLANIR, liste uydurma değil).
   Diyanet takvimiyle 1 gün sapabilir; kullanıcı düzeltir. Yarım gün: arifeler ve 28 Ekim. */
function suggestHolidays(y, m) {
  const out = [], N = Nobet.daysIn(y, m);
  const add = (day, half, name) => { const o = out.find(x => x.day === day); if (!o) out.push({ day, half, name }); else if (o.half && !half) { o.half = false; o.name = name; } };
  [[1, 1, 'Yılbaşı'], [4, 23, 'Ulusal Egemenlik ve Çocuk Bayramı'], [5, 1, 'Emek ve Dayanışma Günü'], [5, 19, 'Atatürk’ü Anma, Gençlik ve Spor Bayramı'], [7, 15, 'Demokrasi ve Milli Birlik Günü'], [8, 30, 'Zafer Bayramı'], [10, 29, 'Cumhuriyet Bayramı']]
    .forEach(a => { if (a[0] === m) add(a[1], false, a[2]); });
  if (m === 10) add(28, true, 'Cumhuriyet Bayramı arifesi (yarım gün)');
  try {
    const f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });
    const hj = d => { const p = f.formatToParts(new Date(Date.UTC(y, m - 1, d))).reduce((a, x) => (a[x.type] = +x.value, a), {}); return [p.month, p.day]; };
    for (let d = 1; d <= N; d++) {
      const [hm, hd] = hj(d), nx = hj(d + 1);
      if (hm === 10 && hd >= 1 && hd <= 3) add(d, false, 'Ramazan Bayramı ' + hd + '. gün');
      if (hm === 12 && hd >= 10 && hd <= 13) add(d, false, 'Kurban Bayramı ' + (hd - 9) + '. gün');
      if (nx[0] === 10 && nx[1] === 1) add(d, true, 'Ramazan Bayramı arifesi (yarım gün)');
      if (nx[0] === 12 && nx[1] === 10) add(d, true, 'Kurban Bayramı arifesi (yarım gün)');
    }
  } catch (e) { /* tarayıcı bu takvimi desteklemiyorsa yalnız sabit günler */ }
  return out.sort((a, b) => a.day - b.day);
}
const holFromSug = (y, m) => { const s = suggestHolidays(y, m); return { holidays: s.filter(x => !x.half).map(x => x.day), halfdays: s.filter(x => x.half).map(x => x.day) }; };
const TABS = [['ekip', '1. Ekip'], ['kisit', '2. Kısıtlar'], ['liste', '3. Liste'], ['kayitli', 'Kayıtlı']];

const S = { user: null, me: null, team: [], cfg: null, days: null, tab: 'ekip', dirty: false, run: null, tl: 45, ym: null, reqs: [], special: [] };
const ym = () => S.me.isAdmin ? { y: S.cfg.year, m: S.cfg.month } : S.ym;
const STAT = { kirmizi: ['Kırmızı: nöbet yazılmaz', 'bad'], sari: ['Sarı: beklemede', 'warn'], reddedildi: ['Reddedildi', 'gray'] };
/* kırmızı günler: elle yasak + çözümlenmiş kırmızı istekler (sarı ve reddedilenler yok sayılır) */
function effForbid() {
  const f = {}; S.cfg.people.forEach(p => { f[p.id] = new Set((S.cfg.forbid || {})[p.id] || []); });
  S.reqs.forEach(r => { if (r.status === 'kirmizi' && f[r.person_id]) f[r.person_id].add(r.day); });
  const o = {}; Object.keys(f).forEach(k => { o[k] = [...f[k]].sort((a, b) => a - b); }); return o;
}
const reqOf = id => S.reqs.filter(r => r.person_id === id);
const root = document.getElementById('main');
/* null/false çocukları atla ("null" yazısı çıkmasın) */
['replaceChildren', 'append'].forEach(k => { const o = Element.prototype[k]; Element.prototype[k] = function (...c) { return o.apply(this, c.filter(x => x != null && x !== false)); }; });

/* ---------- yardımcılar ---------- */
function h(tag, a, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (['value', 'checked', 'disabled', 'selected', 'hidden'].includes(k)) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  const add = c => { if (c == null || c === false) return; if (Array.isArray(c)) c.forEach(add); else e.append(c.nodeType ? c : document.createTextNode(String(c))); };
  kids.forEach(add);
  return e;
}
function toast(msg, bad) {
  const t = document.getElementById('toast'), d = h('div', { class: bad ? 'e' : '', text: msg, role: bad ? 'alert' : null });
  t.append(d); setTimeout(() => d.remove(), bad ? 7000 : 3500);
}
const ink = hex => { const n = parseInt(hex, 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#000' : '#fff'; };
const NN = () => Nobet.daysIn(S.cfg.year, S.cfg.month);
const P = id => S.cfg.people.find(p => p.id === id);
const nm = id => (P(id) || {}).short || id;
const dirty = () => { S.dirty = true; const b = document.getElementById('dirty'); if (b) b.hidden = false; };
const mname = (y, m) => MON[m - 1] + ' ' + y;
const safeColor = c => /^[0-9A-Fa-f]{6}$/.test(c || '') ? c.toUpperCase() : 'CCCCCC';

function parseDays(str, N) {
  const out = new Set();
  for (const raw of String(str).split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(raw);
    if (!m) return { error: '"' + raw + '" anlaşılmadı. Örnek: 8-10, 29' };
    const a = +m[1], b = m[2] ? +m[2] : a;
    if (a < 1 || b > N || a > b) return { error: raw + ': gün 1 ile ' + N + ' arasında olmalı' };
    for (let d = a; d <= b; d++) out.add(d);
  }
  return { days: [...out].sort((x, y) => x - y) };
}
function fmtDays(a) {
  const s = [...(a || [])].sort((x, y) => x - y), out = [];
  for (let i = 0; i < s.length;) { let j = i; while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++; out.push(j > i + 1 ? s[i] + '-' + s[j] : s.slice(i, j + 1).join(', ')); i = j + 1; }
  return out.join(', ');
}

/* ---------- veri biçimi ---------- */
function defaultMonth(team, y, m) {
  return Object.assign({ year: y, month: m, people: JSON.parse(JSON.stringify(team)), forbid: {}, pref: {}, hist: {}, fixed: {}, thursdayless: '', pairTargets: [] }, holFromSug(y, m));
}
function solverCfg() {
  const c = S.cfg, ids = new Set(c.people.map(p => p.id)), N = NN();
  const day = d => Number.isInteger(d) && d >= 1 && d <= N;
  const fixed = {};
  Object.keys(c.fixed || {}).forEach(d => { const f = c.fixed[d]; if (f && ids.has(f[0]) && ids.has(f[1])) fixed[d] = f; });
  const map = o => { const r = {}; Object.keys(o || {}).forEach(k => { if (ids.has(k)) r[k] = o[k].filter(day); }); return r; };
  const hist = {}; Object.keys(c.hist || {}).forEach(k => { if (ids.has(k)) hist[k] = c.hist[k]; });
  return {
    year: c.year, month: c.month,
    people: c.people.map(p => ({ id: p.id, short: p.short, name: p.full || p.short, yb: p.yb | 0, sv: p.sv | 0, r2: p.r2 || 0, weekend: p.weekend || [2, 2], noPairWith: (p.noPairWith || []).filter(i => ids.has(i)), strictPair: !!p.strictPair })),
    forbid: map(effForbid()), pref: map(c.pref), hist,
    specialDays: [...new Set([...(c.holidays || []), ...(c.halfdays || [])])].filter(day).map(d => ({ day: d, weight: (c.holidays || []).includes(d) ? 1 : 0.5 })),
    specialHist: specialHist(),
    fixed, thursdayless: ids.has(c.thursdayless) ? c.thursdayless : undefined,
    pairTargets: (c.pairTargets || []).filter(t => ids.has(t.y) && ids.has(t.s) && t.y !== t.s).map(t => ({ y: t.y, s: t.s, count: t.count | 0, avoid: (t.avoid || []).filter(day) }))
  };
}
function specialHist() {
  const start = S.cfg.year + '-' + String(S.cfg.month).padStart(2, '0') + '-01', o = {};
  (S.special || []).forEach(r => { if (r.date < start && P(r.person_id)) o[r.person_id] = (o[r.person_id] || 0) + (r.kind === 'yarim' ? 0.5 : 1); });
  return o;
}
function validate() {
  const c = S.cfg, N = NN(), e = [];
  if (c.people.length < 3) e.push('En az 3 kişi gerekli.');
  const yb = c.people.reduce((a, p) => a + (p.yb | 0), 0), sv = c.people.reduce((a, p) => a + (p.sv | 0), 0);
  if (yb !== N) e.push('YB toplamı ' + yb + ', ayın gün sayısı ' + N + ': eşit olmalı (Ekip sekmesi).');
  if (sv !== N) e.push('Servis toplamı ' + sv + ', ayın gün sayısı ' + N + ': eşit olmalı (Ekip sekmesi).');
  Object.keys(c.fixed || {}).forEach(d => {
    const f = c.fixed[d];
    if (!f || !P(f[0]) || !P(f[1])) { e.push(d + '. gün sabit atamasında kişi seçilmemiş.'); return; }
    if (f[0] === f[1]) { e.push(d + '. gün sabit atamada aynı kişi hem YB hem Servis.'); return; }
    if (!(P(f[0]).yb > 0)) e.push(d + '. gün sabit: ' + nm(f[0]) + ' için YB sayısı 0.');
    if (!(P(f[1]).sv > 0)) e.push(d + '. gün sabit: ' + nm(f[1]) + ' için Servis sayısı 0.');
    [f[0], f[1]].forEach(id => { if ((effForbid()[id] || []).includes(+d)) e.push(d + '. gün sabit atama ' + nm(id) + ' için yasak günle çakışıyor.'); });
  });
  const ids = c.people.map(p => p.id); if (new Set(ids).size !== ids.length) e.push('Aynı kısa ad iki kez var.');
  c.people.forEach(p => { if (!p.short || !p.short.trim()) e.push('Boş kısa ad var.'); });
  (c.pairTargets || []).forEach((t, i) => { if (!P(t.y) || !P(t.s)) e.push((i + 1) + '. özel çiftte kişi seçilmemiş.'); });
  return e;
}

/* ---------- giriş ---------- */
function viewLogin(note) {
  let step = 'mail', email = '', lastSend = 0;
  /* kod isteme düğmesi: 60 sn bekleme (ücretsiz e-posta kotasını korur) */
  const cooldown = (btn, label) => { const tick = () => { const left = 60 - Math.floor((Date.now() - lastSend) / 1000); if (!lastSend || left <= 0 || !btn.isConnected) { btn.disabled = false; btn.textContent = label; return; } btn.disabled = true; btn.textContent = label + ' (' + left + ')'; setTimeout(tick, 1000); }; tick(); };
  const wrap = h('div', { class: 'login card' });
  const draw = () => {
    wrap.replaceChildren(...[h('h1', { text: 'Nöbet Listesi' }), h('p', { class: 'hint', text: 'Yalnız izinli e-posta adresleri girebilir. Adresine bir kod gönderilir.' }),
      Store.mode === 'demo' ? h('div', { class: 'demo', text: 'DEMO MOD: veriler yalnız bu tarayıcıda, sahte ekip. İzinli: demo@example.com, kod: 123456' }) : null,
      note ? h('div', { class: 'err', role: 'alert', text: note }) : null,
      step === 'mail' ? mailForm() : codeForm()].filter(Boolean));
    const f = wrap.querySelector('input'); if (f) f.focus();
  };
  const mailForm = () => {
    const inp = h('input', { type: 'email', id: 'em', autocomplete: 'email', required: true, value: email }), err = h('div', { class: 'err', role: 'alert' }), btn = h('button', { class: 'pri', type: 'submit', text: 'Kod gönder' });
    cooldown(btn, 'Kod gönder');
    return h('form', { onsubmit: async ev => {
      ev.preventDefault(); err.textContent = ''; btn.disabled = true; email = inp.value.trim();
      try { await Store.sendCode(email); lastSend = Date.now(); step = 'code'; note = null; draw(); } catch (e) { err.textContent = e.message; if (e.code === 'rate') lastSend = Date.now(); btn.disabled = false; cooldown(btn, 'Kod gönder'); }
    } }, h('label', { for: 'em', text: 'E-posta' }), inp, err, h('div', { style: 'margin-top:10px' }, btn));
  };
  const codeForm = () => {
    const inp = h('input', { type: 'text', id: 'cd', inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]{6,10}', required: true, maxlength: 10 }), err = h('div', { class: 'err', role: 'alert' }), btn = h('button', { class: 'pri', type: 'submit', text: 'Giriş' });
    return h('form', { onsubmit: async ev => {
      ev.preventDefault(); err.textContent = ''; btn.disabled = true;
      try { S.user = await Store.verify(email, inp.value); await enter(); } catch (e) { err.textContent = e.message; btn.disabled = false; }
    } }, h('p', { text: email + ' adresine kod gönderildi.' }), h('label', { for: 'cd', text: 'Kod' }), inp, err,
      h('div', { class: 'row', style: 'margin-top:10px' }, btn, h('button', { type: 'button', text: 'Başka e-posta', onclick: () => { step = 'mail'; draw(); } })), h('p', { class: 'hint', text: 'Kod gelmediyse 60 sn sonra yeniden iste. Gelen kutusu ve spam klasörüne bak.' }));
  };
  draw(); root.replaceChildren(wrap);
}

async function enter() {
  try { S.me = await Store.me(); }
  catch (e) { if (e.code === 'forbidden') return viewLogin('Bu hesap için izin yok.'); throw e; }
  S.dirty = false; const d = new Date(); let y = d.getFullYear(), m = d.getMonth() + 2; if (m > 12) { m = 1; y++; }
  if (!S.me.isAdmin) { S.ym = { y, m }; S.tab = 'istek'; return render(); }
  S.team = await Store.getTeam();
  try { S.special = await Store.listSpecial(); } catch (e) { S.special = []; }
  S.tab = 'ekip';
  await openMonth(y, m);
}
async function openMonth(y, m) {
  const data = await Store.getMonth(y, m);
  if (data && Array.isArray(data.people)) { S.cfg = Object.assign(defaultMonth([], y, m), data, { year: y, month: m }); S.days = data.days || null; }
  else { S.cfg = defaultMonth(S.team || [], y, m); S.days = null; }
  S.dirty = false;
  try { S.reqs = await Store.listRequests(y, m); } catch (e) { S.reqs = []; }
  render();
}
async function saveAll() {
  const data = Object.assign({}, S.cfg, { days: S.days });
  try { await Store.saveTeam(S.cfg.people); await Store.saveMonth(S.cfg.year, S.cfg.month, data); S.team = S.cfg.people; S.dirty = false; document.getElementById('dirty').hidden = true; toast('Kaydedildi'); }
  catch (e) { toast('Kaydedilemedi: ' + e.message, true); }
}

/* ---------- ana düzen ---------- */
function render() {
  const c = { year: ym().y, month: ym().m };
  const yr = h('select', { id: 'yr', 'aria-label': 'Yıl' }, [-1, 0, 1, 2].map(k => { const y = new Date().getFullYear() + k; return h('option', { value: y, text: y, selected: y === c.year }); }));
  const mo = h('select', { id: 'mo', 'aria-label': 'Ay' }, MON.map((n, i) => h('option', { value: i + 1, text: n, selected: i + 1 === c.month })));
  const change = async () => {
    if (S.dirty && !confirm('Kaydedilmemiş değişiklikler var. Ay değişirse kaybolur. Devam edilsin mi?')) { yr.value = c.year; mo.value = c.month; return; }
    if (!S.me.isAdmin) { S.ym = { y: +yr.value, m: +mo.value }; return render(); }
    try { await openMonth(+yr.value, +mo.value); } catch (e) { toast('Ay açılamadı: ' + e.message, true); }
  };
  yr.onchange = mo.onchange = change;
  const tabs = S.me.isAdmin ? TABS.concat([['istek', 'İstekler'], ['ozel', 'Özel günler'], ['uyeler', 'Üyeler']]) : [['istek', 'İsteklerim']];
  const panel = h('div', { id: 'panel', role: 'tabpanel' });
  root.replaceChildren(
    h('div', { class: 'top' }, h('h1', { text: 'Nöbet Listesi' }),
      h('div', { class: 'row noprint', style: 'align-items:center;flex:0 1 auto' }, h('span', { class: 'who', text: S.me.email }), h('button', { class: 'sm', text: 'Çıkış', onclick: async () => { await Store.signOut(); S.user = null; viewLogin(); } }))),
    Store.mode === 'demo' ? h('div', { class: 'demo', text: 'DEMO MOD: sahte ekip, veriler yalnız bu tarayıcıda.' }) : null,
    h('div', { class: 'card setup' }, h('div', { class: 'row' }, h('div', null, h('label', { for: 'yr', text: 'Yıl' }), yr), h('div', null, h('label', { for: 'mo', text: 'Ay' }), mo),
      S.me.isAdmin ? h('button', { class: 'pri', id: 'save', text: 'Kaydet', onclick: saveAll }) : null, h('span', { id: 'dirty', class: 'badge warn', hidden: !S.dirty || !S.me.isAdmin, text: 'kaydedilmedi' }))),
    h('div', { class: 'tabs', role: 'tablist' }, tabs.map(t => h('button', { role: 'tab', 'aria-selected': S.tab === t[0], text: t[1], onclick: () => { S.tab = t[0]; render(); } }))),
    panel);
  ({ ekip: tabEkip, kisit: tabKisit, liste: tabListe, kayitli: tabKayitli, uyeler: tabUyeler, istek: tabIstek, ozel: tabOzel })[S.tab](panel);
}

/* ---------- 1. Ekip ---------- */
function numField(label, obj, key, min, max, after) {
  const inp = h('input', { type: 'number', inputmode: 'numeric', min, max, value: obj[key], 'aria-label': label, oninput: () => { obj[key] = inp.value === '' ? 0 : +inp.value; dirty(); if (after) after(); } });
  return h('div', null, h('label', { text: label }), inp);
}
function tabEkip(panel) {
  const c = S.cfg, N = NN();
  const sums = h('div', { class: 'card', 'aria-live': 'polite' });
  const upd = () => {
    const yb = c.people.reduce((a, p) => a + (p.yb | 0), 0), sv = c.people.reduce((a, p) => a + (p.sv | 0), 0);
    const b = (t, n) => h('span', { class: 'badge ' + (n === N ? 'ok' : 'bad'), text: t + ' toplamı ' + n + ' / ' + N + (n === N ? ' ✓' : ' ✗') });
    sums.replaceChildren(h('div', { class: 'row', style: 'align-items:center' }, b('YB', yb), b('Servis', sv), h('span', { class: 'hint', text: mname(c.year, c.month) + ', ' + N + ' gün: her gün 1 YB + 1 Servis. Sıra = kıdem (üst = en kıdemli).' })));
  };
  upd();
  const cards = c.people.map((p, i) => {
    p.weekend = p.weekend || [2, 2];
    const col = h('input', { type: 'color', value: '#' + safeColor(p.color).toLowerCase(), 'aria-label': p.short + ' rengi', oninput: () => { p.color = col.value.slice(1).toUpperCase(); card.style.setProperty('--c', col.value); dirty(); } });
    const others = c.people.filter(o => o.id !== p.id);
    const card = h('div', { class: 'card person', style: '--c:#' + safeColor(p.color) },
      h('div', { class: 'head' }, h('strong', { text: (i + 1) + '. ' + p.short }),
        h('div', { class: 'row noprint', style: 'flex:0 0 auto' }, h('button', { class: 'sm', 'aria-label': p.short + ' yukarı', text: '↑', disabled: i === 0, onclick: () => { c.people.splice(i - 1, 0, c.people.splice(i, 1)[0]); dirty(); render(); } }),
          h('button', { class: 'sm', 'aria-label': p.short + ' aşağı', text: '↓', disabled: i === c.people.length - 1, onclick: () => { c.people.splice(i + 1, 0, c.people.splice(i, 1)[0]); dirty(); render(); } }),
          h('button', { class: 'sm dng', 'aria-label': p.short + ' sil', text: 'Sil', onclick: () => removePerson(p) }))),
      h('div', { class: 'grid' },
        h('div', null, h('label', { text: 'Kısa ad' }), h('input', { value: p.short, maxlength: 20, 'aria-label': 'Kısa ad ' + p.short, onchange: ev => { p.short = ev.target.value.trim(); dirty(); render(); } })),
        h('div', null, h('label', { text: 'Tam ad (Excel)' }), h('input', { value: p.full || '', maxlength: 40, 'aria-label': 'Tam ad ' + p.short, onchange: ev => { p.full = ev.target.value.trim(); dirty(); } })),
        h('div', null, h('label', { text: 'Renk' }), col),
        numField('YB sayısı', p, 'yb', 0, 31, upd), numField('Servis sayısı', p, 'sv', 0, 31, upd),
        numField('Kıdem puanı (r2)', p, 'r2', 0, 99),
        numField('Hafta sonu en az', p.weekend, 0, 0, 9), numField('Hafta sonu en çok', p.weekend, 1, 0, 9)),
      others.length ? h('div', { style: 'margin-top:8px' }, h('label', { text: 'Birlikte nöbet tutmasın (YB-Servis eşleşmez)' }),
        h('div', { class: 'chips' }, others.map(o => h('label', { class: 'chip' }, h('input', { type: 'checkbox', checked: (p.noPairWith || []).includes(o.id), onchange: ev => { const a = new Set(p.noPairWith || []); ev.target.checked ? a.add(o.id) : a.delete(o.id); p.noPairWith = [...a]; dirty(); } }), o.short)),
          h('label', { class: 'chip' }, h('input', { type: 'checkbox', checked: !!p.strictPair, onchange: ev => { p.strictPair = ev.target.checked; dirty(); } }), 'Aynı çift en çok 2 kez'))) : null);
    return card;
  });
  panel.append(sums, ...cards, h('button', { class: 'noprint', text: '+ Kişi ekle', onclick: () => {
    let n = c.people.length + 1, id; while (c.people.some(p => p.id === (id = 'KİŞİ ' + n))) n++;
    c.people.push({ id, short: id, full: id, color: 'DDDDDD', yb: 0, sv: 0, r2: 20, weekend: [2, 2] }); dirty(); render();
  } }));
}
function removePerson(p) {
  if (!confirm(p.short + ' ekipten çıkarılsın mı? Bu ayın ayarları ve hazırlanmış liste temizlenir.')) return;
  const c = S.cfg;
  c.people = c.people.filter(x => x.id !== p.id);
  c.people.forEach(x => { x.noPairWith = (x.noPairWith || []).filter(i => i !== p.id); });
  delete c.forbid[p.id]; delete c.pref[p.id]; delete c.hist[p.id];
  Object.keys(c.fixed).forEach(d => { if (c.fixed[d].includes(p.id)) delete c.fixed[d]; });
  c.pairTargets = c.pairTargets.filter(t => t.y !== p.id && t.s !== p.id);
  if (c.thursdayless === p.id) c.thursdayless = '';
  S.days = null; dirty(); render();
}

/* ---------- 2. Kısıtlar ---------- */
function dayField(label, getArr, setArr, hint) {
  const N = NN(), err = h('div', { class: 'err', role: 'alert' });
  const inp = h('input', { type: 'text', value: fmtDays(getArr()), placeholder: 'ör. 8-10, 29', 'aria-label': label, onchange: () => {
    const r = parseDays(inp.value, N);
    if (r.error) { inp.setAttribute('aria-invalid', 'true'); err.textContent = r.error; }
    else { inp.removeAttribute('aria-invalid'); err.textContent = ''; setArr(r.days); inp.value = fmtDays(r.days); dirty(); }
  } });
  return h('div', null, h('label', { text: label }), inp, err, hint ? h('div', { class: 'hint', text: hint }) : null);
}
function personSel(value, onch, label) {
  const sel = h('select', { 'aria-label': label, onchange: () => onch(sel.value) }, h('option', { value: '', text: '— seç —' }),
    S.cfg.people.map(p => h('option', { value: p.id, text: p.short, selected: p.id === value })));
  return sel;
}
function tabKisit(panel) {
  const c = S.cfg, N = NN();
  const pm = c.month === 1 ? 12 : c.month - 1, py = c.month === 1 ? c.year - 1 : c.year, pN = Nobet.daysIn(py, pm);
  panel.append(h('p', { class: 'hint', text: 'Gün aralığı yazılabilir: 8-10, 29. Yasak gün: kesinlikle nöbet yazılmaz. İstek günü: olabildiğince yazılır.' }));
  c.people.forEach(p => {
    c.forbid[p.id] = c.forbid[p.id] || []; c.pref[p.id] = c.pref[p.id] || []; c.hist[p.id] = c.hist[p.id] || [];
    panel.append(h('div', { class: 'card person', style: '--c:#' + safeColor(p.color) }, h('h2', { text: p.short }),
      h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fit,minmax(200px,1fr))' },
        dayField('Yasak günler (elle, kırmızı) ' + p.short, () => c.forbid[p.id], a => c.forbid[p.id] = a, (() => { const k = reqOf(p.id).filter(r => r.status === 'kesin' || r.status === 'onayli').map(r => r.day); return k.length ? 'İstekten gelen kırmızı günler: ' + fmtDays(k) : ''; })()),
        dayField('İstek günleri (olsun) ' + p.short, () => c.pref[p.id], a => c.pref[p.id] = a)),
      h('div', { style: 'margin-top:8px' }, h('label', { text: 'Önceki ayın son 3 günü (' + MON[pm - 1] + ') nöbet tuttu mu?' }),
        h('div', { class: 'chips' }, [-2, -1, 0].map(k => h('label', { class: 'chip' }, h('input', { type: 'checkbox', checked: c.hist[p.id].includes(k), onchange: ev => { const a = new Set(c.hist[p.id]); ev.target.checked ? a.add(k) : a.delete(k); c.hist[p.id] = [...a]; dirty(); } }), (pN + k) + ' ' + MON[pm - 1]))))));
  });
  const hol = dayField('Tatil günleri (tam gün, kırmızı)', () => c.holidays || [], a => c.holidays = a);
  const half = dayField('Yarım günler (turuncu: arife, 28 Ekim)', () => c.halfdays || [], a => c.halfdays = a);
  const sug = suggestHolidays(c.year, c.month);
  const fixedBox = h('div'), pairBox = h('div');
  const drawFixed = () => {
    fixedBox.replaceChildren(...Object.keys(c.fixed).sort((a, b) => a - b).map(d => {
      const f = c.fixed[d];
      return h('div', { class: 'row' }, h('div', null, h('label', { text: 'Gün' }), h('strong', { text: d + '. gün' })),
        h('div', null, h('label', { text: 'YB' }), personSel(f[0], v => { f[0] = v; dirty(); }, d + '. gün YB')), h('div', null, h('label', { text: 'Servis' }), personSel(f[1], v => { f[1] = v; dirty(); }, d + '. gün Servis')),
        h('button', { class: 'sm dng', text: 'Kaldır', 'aria-label': d + '. gün sabit kaldır', onclick: () => { delete c.fixed[d]; dirty(); drawFixed(); } }));
    }));
    const dsel = h('select', { 'aria-label': 'Sabit gün seç' }, Array.from({ length: N }, (_, i) => i + 1).filter(d => !c.fixed[d]).map(d => h('option', { value: d, text: d + '. gün' })));
    fixedBox.append(h('div', { class: 'row noprint' }, dsel, h('button', { text: '+ Sabit gün ekle', onclick: () => { if (dsel.value) { c.fixed[dsel.value] = ['', '']; dirty(); drawFixed(); } } })));
  };
  const drawPairs = () => {
    pairBox.replaceChildren(...c.pairTargets.map((t, i) => h('div', { class: 'row' },
      h('div', null, h('label', { text: 'YB' }), personSel(t.y, v => { t.y = v; dirty(); }, 'Çift YB')), h('div', null, h('label', { text: 'Servis' }), personSel(t.s, v => { t.s = v; dirty(); }, 'Çift Servis')),
      numField('Kaç kez', t, 'count', 0, 9), dayField('Denk gelmesin (günler)', () => t.avoid || [], a => t.avoid = a),
      h('button', { class: 'sm dng', text: 'Kaldır', onclick: () => { c.pairTargets.splice(i, 1); dirty(); drawPairs(); } }))));
    pairBox.append(h('button', { class: 'noprint', text: '+ Özel çift ekle', onclick: () => { c.pairTargets.push({ y: '', s: '', count: 1, avoid: [] }); dirty(); drawPairs(); } }));
  };
  drawFixed(); drawPairs();
  panel.append(h('div', { class: 'card' }, h('h2', { text: 'Ay geneli: tatiller' }), h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fit,minmax(200px,1fr))' }, hol, half),
    h('button', { class: 'noprint', style: 'margin-top:6px', text: 'Takvimden öner (resmî + dini)', onclick: () => { const g = holFromSug(c.year, c.month); c.holidays = [...new Set([...(c.holidays || []), ...g.holidays])].sort((a, b) => a - b); c.halfdays = [...new Set([...(c.halfdays || []), ...g.halfdays])].sort((a, b) => a - b); dirty(); render(); } }),
    h('p', { class: 'hint', text: sug.length ? 'Bu ay için öneri: ' + sug.map(x => x.day + ' ' + x.name).join('; ') + '. Dini bayram günleri takvimden hesaplanır, Diyanet takvimiyle doğrula.' : 'Bu ay için resmî tatil önerisi yok.' }),
    h('h3', { text: 'Perşembesiz kişi (bu ay Perşembe nöbeti yazılmaz, 1 eksik tutar)' }), personSel(c.thursdayless, v => { c.thursdayless = v; dirty(); }, 'Perşembesiz kişi')),
    h('div', { class: 'card' }, h('h2', { text: 'Sabit günler (tatil vb.)' }), h('p', { class: 'hint', text: 'Bu günlerin nöbetçisi değişmez; kişilerin YB/Servis sayısına dahildir.' }), fixedBox),
    h('div', { class: 'card' }, h('h2', { text: 'Özel çiftler' }), h('p', { class: 'hint', text: 'Örn. YB "A" ile Servis "B" ayda tam 1 kez birlikte olsun.' }), pairBox));
}

/* ---------- 3. Liste ---------- */
const colorOf = id => safeColor((P(id) || {}).color);
function paint(sel) { const hx = colorOf(sel.value); sel.style.background = '#' + hx; sel.style.color = ink(hx); }

function extraMsgs() {
  const out = [], c = S.cfg;
  c.people.forEach(p => {
    const yb = S.days.filter(x => x[0] === p.id).length, sv = S.days.filter(x => x[1] === p.id).length;
    if (yb !== (p.yb | 0)) out.push({ w: 50, text: p.short + ' YB sayısı ' + yb + ' (planlanan ' + (p.yb | 0) + ')' });
    if (sv !== (p.sv | 0)) out.push({ w: 50, text: p.short + ' Servis sayısı ' + sv + ' (planlanan ' + (p.sv | 0) + ')' });
  });
  Object.keys(c.fixed || {}).forEach(d => { const f = c.fixed[d], x = S.days[d - 1]; if (x && f && (x[0] !== f[0] || x[1] !== f[1])) out.push({ w: 50, text: d + '. gün sabit atama değiştirilmiş' }); });
  return out;
}
function refreshCheck() {
  const box = document.getElementById('vbox'), sum = document.getElementById('sumbox'); if (!box) return;
  const sc = solverCfg(), ids = new Set(sc.people.map(p => p.id));
  if (!S.days || S.days.some(x => !ids.has(x[0]) || !ids.has(x[1]))) { box.replaceChildren(h('div', { class: 'err', role: 'alert', text: 'Listede ekipte olmayan ya da boş bir kişi var.' })); sum.replaceChildren(); return; }
  const r = Nobet.check(sc, S.days), msgs = r.msgs.concat(extraMsgs()).sort((a, b) => b.w - a.w);
  document.querySelectorAll('.days select[data-d]').forEach(sel => { sel.classList.toggle('bad', ((S.cfg.forbid || {})[sel.value] || []).includes(+sel.dataset.d)); });
  box.replaceChildren(
    h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'badge ' + (msgs.length ? 'bad' : 'ok'), text: msgs.length ? msgs.length + ' ihlal / uyarı' : 'İhlal yok ✓' }),
      h('span', { class: 'hint', text: 'Skor ' + r.cost + ' (düşük iyi)' })),
    msgs.length ? h('ul', { class: 'v' }, msgs.map(m => h('li', { class: m.w >= 100 ? 'k' : 'u' }, h('b', { text: m.w >= 100 ? 'Kritik' : 'Uyarı' }), h('span', { text: m.text })))) : null);
  const rows = Nobet.summary(sc, S.days);
  let pm = 0, pt = 0; sc.people.forEach(p => { const pr = sc.pref[p.id] || []; pt += pr.length; pm += pr.filter(d => S.days[d - 1] && S.days[d - 1].includes(p.id)).length; });
  sum.replaceChildren(
    h('div', { class: 'tw' }, h('table', null, h('thead', null, h('tr', null, ['Kişi', 'Toplam', 'YB+S', 'Per', 'Cum', 'Cmt', 'Paz', 'Hafta sonu', 'Gün aşırı', 'Ardışık'].map((t, i) => h('th', { class: i ? '' : 'l', text: t })))),
      h('tbody', null, rows.map(s => h('tr', null, h('td', { class: 'l' }, h('span', { class: 'sw', style: 'background:#' + colorOf(s.id) }), nm(s.id)), h('td', { text: s.total }), h('td', { text: s.yb + 'YB+' + s.sv + 'S' }),
        [3, 4, 5, 6].map(k => h('td', { text: s.wd[k] })), h('td', { text: s.weekend }), h('td', { text: s.gunAsiri }), h('td', { text: s.ardisik })))))),
    pt ? h('p', { class: 'hint', text: 'İstek günlerinden karşılanan: ' + pm + ' / ' + pt }) : null);
}
function drawDays() {
  const wrap = document.getElementById('daysbox'); if (!wrap) return;
  const c = S.cfg, hol = new Set(c.holidays || []), half = new Set(c.halfdays || []);
  const opt = sel => c.people.map(p => h('option', { value: p.id, text: p.short, selected: p.id === sel }));
  wrap.replaceChildren(h('div', { class: 'tw' }, h('table', { class: 'days' }, h('thead', null, h('tr', null, ['Gün', 'Tarih', 'Yoğun Bakım', 'Servis'].map(t => h('th', { text: t })))),
    h('tbody', null, S.days.map((x, i) => {
      const d = i + 1, wd = (new Date(c.year, c.month - 1, d).getDay() + 6) % 7;
      const mk = k => { const sel = h('select', { 'data-d': d, 'aria-label': d + ' ' + MON[c.month - 1] + (k ? ' Servis' : ' Yoğun Bakım'), onchange: () => { S.days[i][k] = sel.value; paint(sel); dirty(); refreshCheck(); } }, opt(x[k])); paint(sel); return sel; };
      return h('tr', { class: hol.has(d) ? 'hol' : (half.has(d) ? 'half' : (wd >= 5 ? 'we' : '')) }, h('td', { class: 'd', text: GK[wd] }), h('td', { class: 'd', text: d + ' ' + MON[c.month - 1] }), h('td', null, mk(0)), h('td', null, mk(1)));
    })))));
}
function drawResult() {
  const box = document.getElementById('result'); if (!box) return;
  if (!S.days) { box.replaceChildren(h('p', { class: 'hint', text: 'Henüz liste yok. "Hazırla" ile üret ya da hazır bir Excel yükle.' })); return; }
  box.replaceChildren(
    h('div', { class: 'card noprint' }, h('div', { class: 'row' },
      h('button', { class: 'pri', text: 'Excel indir', onclick: downloadXlsx }), h('button', { text: 'Yazdır', onclick: () => window.print() }),
      h('button', { text: 'Listeyi kesinleştir', onclick: finalizeSpecial }),
      h('button', { text: 'Listeyi kaydet', onclick: () => { const f = document.getElementById('saveform'); f.hidden = !f.hidden; if (!f.hidden) f.querySelector('input').focus(); } })),
      h('form', { id: 'saveform', hidden: true, class: 'row', style: 'margin-top:8px', onsubmit: async ev => { ev.preventDefault(); const n = ev.target.querySelector('input').value.trim(); if (!n) return;
        try { await Store.saveList(n, S.cfg.year, S.cfg.month, { cfg: S.cfg, days: S.days }); ev.target.hidden = true; toast('Liste kaydedildi'); } catch (e) { toast('Kaydedilemedi: ' + e.message, true); } } },
      h('input', { maxlength: 80, value: mname(S.cfg.year, S.cfg.month) + ' taslak', 'aria-label': 'Liste adı' }), h('button', { class: 'pri', type: 'submit', text: 'Kaydet' }))),
    h('div', { class: 'card' }, h('h2', { text: 'Denetim' }), h('div', { id: 'vbox', 'aria-live': 'polite' })),
    h('div', { class: 'card' }, h('h2', { text: mname(S.cfg.year, S.cfg.month) + ' listesi' }), h('p', { class: 'hint noprint', text: 'Hücreyi değiştirince denetim anında güncellenir.' }), h('div', { id: 'daysbox' })),
    h('div', { class: 'card' }, h('h2', { text: 'Kişi başı özet' }), h('div', { id: 'sumbox' })));
  drawDays(); refreshCheck();
}
async function finalizeSpecial() {
  const c = S.cfg, rows = [], ds = [...new Set([...(c.holidays || []), ...(c.halfdays || [])])].filter(d => d >= 1 && d <= S.days.length);
  ds.forEach(d => { const k = (c.holidays || []).includes(d) ? 'tatil' : 'yarim', date = c.year + '-' + String(c.month).padStart(2, '0') + '-' + String(d).padStart(2, '0'); rows.push({ person_id: S.days[d - 1][0], date, kind: k, unit: 'YB' }, { person_id: S.days[d - 1][1], date, kind: k, unit: 'Servis' }); });
  if (!rows.length) { toast('Bu ayda özel gün yok'); return; }
  if (!confirm(mname(c.year, c.month) + ' listesi kesinleşsin mi? ' + ds.length + ' özel günün nöbetçileri geçmişe eklenir (önceki otomatik kayıtların yerine geçer).')) return;
  try { await Store.replaceSpecialMonth(c.year, c.month, rows); S.special = await Store.listSpecial(); toast('Özel günler geçmişe eklendi'); } catch (e) { toast('Eklenemedi: ' + e.message, true); }
}
async function downloadXlsx() {
  try {
    const buf = await Exc.build(Object.assign({}, S.cfg, { forbid: effForbid() }), S.days);
    const a = h('a', { href: URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), download: Exc.AY[S.cfg.month - 1] + ' ' + S.cfg.year + ' NÖBET.xlsx' });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch (e) { toast('Excel oluşturulamadı: ' + e.message, true); }
}

/* çözücü: tek Web Worker içinde HiGHS MIP (tek seferlik); ilerleme çubuğu zamana göre */
function runMip(payload, tl, onProg) {
  return new Promise((res, rej) => {
    let w; const t0 = Date.now();
    try { w = new Worker('worker.js'); } catch (e) { return rej(new Error('Web Worker açılamadı (sayfa http(s) üzerinden açılmalı)')); }
    const timer = setInterval(() => onProg(Math.min(0.97, (Date.now() - t0) / (tl * 1000 + 3000))), 300);
    const end = () => { clearInterval(timer); w.terminate(); };
    S.run = { cancel: () => { end(); rej(new Error('iptal')); } };
    w.onmessage = ev => { end(); ev.data.type === 'done' ? res(ev.data) : rej(new Error(ev.data.message)); };
    w.onerror = ev => { end(); rej(new Error(ev.message || 'Çözücü işçisi başlatılamadı')); };
    w.postMessage(Object.assign({ timeLimit: tl }, payload));
  });
}
async function solve(force) {
  const errs = validate(), box = document.getElementById('runbox');
  if (errs.length) { box.replaceChildren(h('div', { role: 'alert' }, h('strong', { text: 'Hazırlamadan önce düzelt:' }), h('ul', { class: 'v' }, errs.map(t => h('li', { class: 'k' }, t))))); return; }
  try { S.reqs = await Store.listRequests(S.cfg.year, S.cfg.month); } catch (e) { box.replaceChildren(h('div', { class: 'err', role: 'alert', text: 'İstekler okunamadı: ' + e.message })); return; }
  const conf = S.reqs.filter(r => r.status === 'sari' && r.kind === 'kesin').length, pend = S.reqs.filter(r => r.status === 'sari' && r.kind !== 'kesin').length;
  if ((pend || conf) && force !== true) {
    box.replaceChildren(h('div', { class: 'demo', role: 'alert' }, h('p', { text: [conf ? conf + ' çakışma admin kararı bekliyor (kesin gün)' : '', pend ? pend + ' bekleyen ekstra istek var' : ''].filter(Boolean).join('; ') + '. Karara bağlanmayanlar (sarı) listeye dahil edilmez.' }),
      h('div', { class: 'row' }, h('button', { class: 'pri', text: 'Yine de hazırla', onclick: () => solve(true) }), h('button', { text: 'Önce karara bağla', onclick: () => { S.tab = 'istek'; render(); } }))));
    return;
  }
  const tl = +document.getElementById('tl').value; S.tl = tl;
  const bar = h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 0, 'aria-label': 'Hazırlanıyor' }, h('div')), lab = h('span', { class: 'hint', text: 'Hazırlanıyor…' });
  box.replaceChildren(h('div', { class: 'row', style: 'align-items:center' }, bar, h('button', { text: 'İptal', onclick: () => S.run && S.run.cancel() })), lab);
  document.getElementById('go').disabled = true;
  const t0 = Date.now();
  try {
    const sc = solverCfg();
    const r = await runMip({ cfg: sc, requests: buildReqs(), manualForbid: manualForbid() }, tl, p => { bar.firstChild.style.width = (p * 100) + '%'; bar.setAttribute('aria-valuenow', Math.round(p * 100)); lab.textContent = 'Hazırlanıyor… ' + Math.round((Date.now() - t0) / 1000) + ' sn (en çok ~' + tl + ' sn)'; });
    const warn = await persistDecisions(r.decisions || {});
    const nauto = Object.keys(r.decisions || {}).filter(k => !k.startsWith('m:') && r.decisions[k].status === 'reddedildi' && r.decisions[k].auto).length;
    if (!r.days) { box.replaceChildren(h('div', { class: 'err', role: 'alert', text: 'Çözüm bulunamadı (' + r.status + '). Sayıları, yasak günleri, sabit günleri ve Perşembesiz kişiyi gözden geçir (ayda Perşembe sayısı kişi sayısından azsa biri Perşembesiz olmalı).' })); return; }
    S.days = r.days; dirty();
    box.replaceChildren(h('p', { class: 'hint', text: 'Hazır: ' + Math.round((Date.now() - t0) / 1000) + ' sn, durum: ' + r.status + '.' + (nauto ? ' ' + nauto + ' istek çakışma yüzünden otomatik reddedildi (İstekler sekmesinde gerekçesiyle).' : '') }), warn.map(w => h('div', { class: 'err', role: 'alert', text: w })));
    drawResult();
  } catch (e) {
    box.replaceChildren(e.message === 'iptal' ? h('p', { class: 'hint', text: 'İptal edildi.' }) : h('div', { class: 'err', role: 'alert', text: 'Hazırlanamadı: ' + e.message }));
  } finally { S.run = null; const g = document.getElementById('go'); if (g) g.disabled = false; }
}
async function loadXlsx(file) {
  const box = document.getElementById('runbox');
  try {
    if (file.size > 5e6) throw new Error('Dosya çok büyük');
    const r = await Exc.read(await file.arrayBuffer(), S.cfg.people);
    if (r.unknown.length) { box.replaceChildren(h('div', { class: 'err', role: 'alert', text: 'Excel\'deki şu adlar ekipte yok: ' + r.unknown.join(', ') + '. Ekip sekmesinde "Tam ad" alanını Excel\'deki gibi yaz.' })); return; }
    if (r.year !== S.cfg.year || r.month !== S.cfg.month) {
      if (S.dirty && !confirm('Excel ' + mname(r.year, r.month) + ' için. Kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?')) return;
      await openMonth(r.year, r.month);
    }
    if (r.days.length !== NN()) throw new Error('Excel ' + r.days.length + ' gün içeriyor, ay ' + NN() + ' gün');
    if (r.holidays.length && !(S.cfg.holidays || []).length) S.cfg.holidays = r.holidays;
    S.days = r.days; S.tab = 'liste'; dirty(); render();
    toast('Excel yüklendi; denetim bu ayın kısıtlarına göre yapıldı');
  } catch (e) { box.replaceChildren(h('div', { class: 'err', role: 'alert', text: 'Excel okunamadı: ' + e.message })); }
}
function tabListe(panel) {
  const file = h('input', { type: 'file', accept: '.xlsx', id: 'xl', style: 'display:none', 'aria-label': 'Excel dosyası', onchange: ev => { const f = ev.target.files[0]; if (f) loadXlsx(f); ev.target.value = ''; } });
  panel.append(h('div', { class: 'card noprint' }, h('div', { class: 'row' }, h('button', { class: 'pri', id: 'go', text: 'Hazırla', onclick: () => solve() }),
    h('div', { style: 'flex:0 1 220px' }, h('label', { for: 'tl', text: 'Süre' }), h('select', { id: 'tl' }, [[45, 'Normal (en çok 45 sn)'], [90, 'Daha iyi sonuç (90 sn)']].map(o => h('option', { value: o[0], text: o[1], selected: o[0] === S.tl })))),
    h('button', { text: 'Hazır Excel\'i yükle ve denetle', onclick: () => file.click() }), file),
    h('div', { id: 'runbox', 'aria-live': 'polite', style: 'margin-top:8px' }), h('p', { class: 'hint', text: 'Çözücü (HiGHS) tarayıcıda çalışır; verin sunucuya gönderilmez.' })),
    h('div', { id: 'result' }));
  drawResult();
}

/* ---------- Kayıtlı ve Üyeler ---------- */
async function tabKayitli(panel) {
  const box = h('div', { class: 'card' }, h('p', { class: 'hint', text: 'Yükleniyor…' })); panel.append(box);
  try {
    const lists = await Store.listLists();
    box.replaceChildren(h('h2', { text: 'Kayıtlı listeler' }), lists.length ? h('table', null, h('tbody', null, lists.map(l => h('tr', null,
      h('td', { class: 'l', text: l.name }), h('td', { text: mname(l.year, l.month) }),
      h('td', null, h('div', { class: 'row', style: 'justify-content:center' }, h('button', { class: 'sm', text: 'Aç', 'aria-label': l.name + ' aç', onclick: async () => { try { const d = await Store.getList(l.id); S.cfg = Object.assign(defaultMonth([], l.year, l.month), d.cfg); S.days = d.days; S.tab = 'liste'; S.dirty = false; render(); } catch (e) { toast('Açılamadı: ' + e.message, true); } } }),
        h('button', { class: 'sm dng', text: 'Sil', 'aria-label': l.name + ' sil', onclick: async () => { if (!confirm('"' + l.name + '" silinsin mi?')) return; try { await Store.deleteList(l.id); render(); } catch (e) { toast('Silinemedi: ' + e.message, true); } } }))))))) : h('p', { class: 'hint', text: 'Kayıtlı liste yok. Liste sekmesinden "Listeyi kaydet".' }));
  } catch (e) { box.replaceChildren(h('div', { class: 'err', role: 'alert', text: 'Yüklenemedi: ' + e.message })); }
}
async function tabUyeler(panel) {
  const box = h('div', { class: 'card' }, h('p', { class: 'hint', text: 'Yükleniyor…' })); panel.append(box);
  const draw = async () => {
    try {
      const ms = await Store.listMembers(), inp = h('input', { type: 'email', 'aria-label': 'Yeni üye e-postası', placeholder: 'ad@ornek.com', required: true }), err = h('div', { class: 'err', role: 'alert' });
      const sel = h('select', { 'aria-label': 'Bağlı kişi' }, h('option', { value: '', text: '— kişi seç —' }), (S.team || []).map(p => h('option', { value: p.id, text: p.short })));
      const psel = m => h('select', { 'aria-label': m.email + ' bağlı kişi', onchange: async ev => { try { await Store.setMemberPerson(m.email, ev.target.value); toast('Kişi bağlandı'); } catch (e) { toast('Bağlanamadı: ' + e.message, true); } } },
        h('option', { value: '', text: '— bağlı değil —' }), (S.team || []).map(p => h('option', { value: p.id, text: p.short, selected: p.id === m.person_id })));
      box.replaceChildren(h('h2', { text: 'İzinli e-postalar' }), h('p', { class: 'hint', text: 'Yalnız bu adresler giriş kodu alabilir. Her e-posta bir kişiye bağlanır; istekler o kişi adına girilir. Yönetici rolü yalnız veritabanından verilir.' }),
        h('div', { class: 'tw' }, h('table', null, h('tbody', null, ms.map(m => h('tr', null, h('td', { class: 'l', text: m.email }), h('td', { text: m.role === 'admin' ? 'yönetici' : 'üye' }), h('td', null, psel(m)),
          h('td', null, m.email === S.me.email ? null : h('button', { class: 'sm dng', text: 'Çıkar', 'aria-label': m.email + ' çıkar', onclick: async () => { if (!confirm(m.email + ' izin listesinden çıkarılsın mı?')) return; try { await Store.removeMember(m.email); draw(); } catch (e) { toast('Çıkarılamadı: ' + e.message, true); } } }))))))),
        h('form', { class: 'row', style: 'margin-top:10px', onsubmit: async ev => { ev.preventDefault(); err.textContent = ''; try { await Store.addMember(inp.value, sel.value); toast('Eklendi'); draw(); } catch (e) { err.textContent = 'Eklenemedi: ' + e.message; } } }, inp, sel, h('button', { class: 'pri', type: 'submit', text: 'Ekle' })), err);
    } catch (e) { box.replaceChildren(h('div', { class: 'err', role: 'alert', text: 'Yüklenemedi: ' + e.message })); }
  };
  draw();
}

/* ---------- İstekler ---------- */
const badge = (t, c) => h('span', { class: 'badge ' + c, text: t });
const reqBadges = r => [
  badge(r.kind === 'kesin' ? 'Kesin' : 'Ekstra', 'gray'),
  r.exception ? badge('İSTİSNA', 'bad') : null,
  badge(r.status === 'sari' && r.auto ? 'Çakışma: yönetici kararı bekliyor' : (STAT[r.status] || STAT.sari)[0], (STAT[r.status] || STAT.sari)[1]),
  r.auto && r.status !== 'kirmizi' ? badge('otomatik', 'warn') : null
];
const mazeretText = r => (r.category || r.note) ? 'Mazeret: ' + (KATEGORI[r.category] || '') + (r.note ? (r.category ? ' - ' : '') + r.note : '') : '';
const reasonLine = r => (r.status === 'reddedildi' || (r.status === 'sari' && r.auto && r.reason)) ? h('div', { class: 'why' }, h('b', { text: r.status === 'sari' ? 'Neden: ' : 'Gerekçe: ' }), r.reason || 'Gerekçe yazılmamış.') : null;

async function tabIstek(panel) {
  const { y, m } = ym(), N = Nobet.daysIn(y, m), box = h('div'); panel.append(box);
  const load = async () => {
    try { S.reqs = await Store.listRequests(y, m); return await Store.getLock(y, m); }
    catch (e) { box.replaceChildren(h('div', { class: 'err', role: 'alert', text: 'İstekler yüklenemedi: ' + e.message })); return null; }
  };
  const draw = async () => {
    const lock = await load(); if (lock === null) return;
    const me = S.me, mine = S.reqs.filter(r => r.email === me.email), kids = [];
    kids.push(h('p', { class: 'hint', text: mname(y, m) + (lock ? ' ayı isteklere KAPALI (kilitli).' : '') }));
    if (!me.personId) kids.push(h('div', { class: 'demo', text: me.isAdmin ? 'Hesabın bir kişiye bağlı değil; kendi adına istek girmek için Üyeler ekranından kişi seç.' : 'Hesabın bir kişiye bağlı değil. Yöneticiye söyle.' }));
    else {
      const inp = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: N, 'aria-label': 'İstek günü', required: true }), err = h('div', { class: 'err', role: 'alert' });
      const nK = mine.filter(r => r.kind === 'kesin').length;
      const cat = h('select', { 'aria-label': 'Mazeret türü' }, h('option', { value: '', text: '— mazeret yok —' }), Object.keys(KATEGORI).map(k => h('option', { value: k, text: KATEGORI[k] })));
      const note = h('input', { maxlength: 200, 'aria-label': 'Mazeret notu', placeholder: 'Kısa not (isteğe bağlı)' });
      kids.push(h('div', { class: 'card' }, h('h2', { text: 'Benim isteklerim' }),
        h('p', { class: 'hint', text: 'Ayda 1 gün kesin (kırmızı). Fazlası ekstra (sarı): yönetici onaylarsa kırmızı olur. Çakışma olursa sebebi burada yazar.' }),
        mine.length ? h('ul', { class: 'v' }, mine.map(r => h('li', { class: r.status === 'sari' ? 'u' : (r.status === 'reddedildi' ? 'g' : 'k'), style: 'flex-wrap:wrap;align-items:center' },
          h('b', { text: r.day + ' ' + MON[m - 1] }), reqBadges(r),
          !r.admin_decision && (!lock || me.isAdmin) ? h('button', { class: 'sm dng', style: 'margin-left:auto', text: 'Sil', 'aria-label': r.day + ' ' + MON[m - 1] + ' isteğini sil', onclick: async () => { try { await Store.deleteRequest(r.id); await draw(); } catch (e) { toast('Silinemedi: ' + e.message, true); } } }) : null,
          mazeretText(r) ? h('div', { class: 'hint', style: 'flex-basis:100%', text: mazeretText(r) }) : null, h('div', { style: 'flex-basis:100%' }, reasonLine(r))))) : h('p', { class: 'hint', text: 'Bu ay için isteğin yok.' }),
        !lock || me.isAdmin ? h('form', { style: 'margin-top:8px', onsubmit: async ev => { ev.preventDefault(); err.textContent = ''; try { await Store.addRequest(y, m, +inp.value, { category: cat.value || null, note: note.value.trim() || null }); await draw(); } catch (e) { err.textContent = e.message; } } },
          h('div', { class: 'row' }, h('div', null, h('label', { text: nK ? 'Ekstra istek günü' : 'Kesin istek günü (1-' + N + ')' }), inp),
            nK && AYAR.mazeretSor ? h('div', null, h('label', { text: 'Mazeret mi?' }), cat) : null,
            nK && AYAR.mazeretSor ? h('div', null, h('label', { text: 'Not' }), note) : null,
            h('button', { class: 'pri', type: 'submit', text: 'İstek ekle' }))) : null, err));
    }
    if (me.isAdmin) { try { S.audit = await Store.listAudit(y, m); } catch (e) { S.audit = []; } kids.push(adminReq(lock, draw)); }
    box.replaceChildren(...kids);
  };
  draw();
}

/* istek çözümleme ve çözücüye veri (Worker içinde Nobet.requests.resolve + HiGHS) */
function manualForbid() { const o = {}; S.cfg.people.forEach(p => { o[p.id] = ((S.cfg.forbid || {})[p.id] || []).slice(); }); return o; }
function buildReqs() {
  const c = S.cfg, ids = new Set(c.people.map(p => p.id));
  const real = S.reqs.filter(x => ids.has(x.person_id)).map(x => ({ id: x.id, person: x.person_id, day: x.day, kind: x.kind, exception: !!x.exception, admin: x.admin_decision || null, adminReason: x.admin_reason || '', at: Date.parse(x.created_at) || 0 }));
  const man = []; Object.keys(c.forbid || {}).forEach(pid => { if (ids.has(pid)) (c.forbid[pid] || []).forEach(d => man.push({ id: 'm:' + pid + ':' + d, person: pid, day: d, kind: 'kesin', exception: true, admin: 'onay', adminReason: '', at: 0 })); });
  return man.concat(real);
}
async function persistDecisions(decisions) {
  const warn = [];
  for (const id of Object.keys(decisions)) {
    const d = decisions[id];
    if (id.startsWith('m:')) { if (d.status === 'reddedildi') warn.push('Elle yasak gün uygulanamadı (' + id.split(':')[1] + ' ' + id.split(':')[2] + '. gün): ' + d.reason); continue; }
    const row = S.reqs.find(r => r.id === id); if (!row) continue;
    const auto = d.status !== 'kirmizi' && !!d.auto, reason = (d.status === 'reddedildi' || auto) ? d.reason : null;
    if (row.status !== d.status || (row.reason || null) !== (reason || null) || !!row.auto !== auto) {
      await Store.saveResolution(id, { status: d.status, reason, auto }); Object.assign(row, { status: d.status, reason, auto });
    }
  }
  return warn;
}
async function resolveOnly(redraw) {
  S.reqs = await Store.listRequests(S.cfg.year, S.cfg.month);
  const r = await runMip({ cfg: solverCfg(), requests: buildReqs(), manualForbid: manualForbid(), mode: 'resolve' }, 1, () => {});
  const warn = await persistDecisions(r.decisions);
  warn.forEach(w => toast(w, true)); toast('İstekler denetlendi'); await redraw();
}

function adminReq(lock, redraw) {
  const { y, m } = ym(), N = Nobet.daysIn(y, m), people = S.cfg.people;
  const rank = id => { const p = P(id); return p ? (p.r2 == null ? 99 : p.r2) : 99; };
  const act = async (r, d) => { try { await Store.decideRequest(r.id, d); await redraw(); } catch (e) { toast('Kaydedilemedi: ' + e.message, true); } };
  const letter = r => r.status === 'sari' ? 'B' : r.status === 'reddedildi' ? 'R' : (r.exception ? 'İ' : (r.kind === 'kesin' ? 'K' : 'O'));
  const cls = { kirmizi: 'rk', sari: 'ry', reddedildi: 'rg' };
  const table = h('div', { class: 'tw' }, h('table', { class: 'req' },
    h('thead', null, h('tr', null, h('th', { class: 'l', text: 'Kişi' }), Array.from({ length: N }, (_, i) => h('th', { text: i + 1 })))),
    h('tbody', null, people.map(p => h('tr', null, h('td', { class: 'l' }, h('span', { class: 'sw', style: 'background:#' + safeColor(p.color) }), p.short),
      Array.from({ length: N }, (_, i) => { const r = S.reqs.find(x => x.person_id === p.id && x.day === i + 1); return h('td', { class: r ? cls[r.status] : '', title: r ? STAT[r.status][0] : null, text: r ? letter(r) : '' }); }))))));
  const list = S.reqs.slice().sort((a, b) => rank(a.person_id) - rank(b.person_id) || a.day - b.day);
  const card = r => {
    const rejBox = h('form', { hidden: true, class: 'row', style: 'flex-basis:100%', onsubmit: ev => { ev.preventDefault(); const t = rejIn.value.trim(); if (!t) { rejIn.setAttribute('aria-invalid', 'true'); rejErr.textContent = 'Ret için kısa gerekçe yazmak zorunlu'; return; } act(r, { admin_decision: 'ret', admin_reason: t }); } });
    const rejIn = h('input', { maxlength: 300, 'aria-label': nm(r.person_id) + ' ' + r.day + ' ret gerekçesi', placeholder: 'Ret gerekçesi (zorunlu)' }), rejErr = h('div', { class: 'err', role: 'alert' });
    rejBox.append(rejIn, h('button', { class: 'sm dng', type: 'submit', text: 'Reddi kaydet' }), rejErr);
    const btn = (t, fn, c) => h('button', { class: 'sm ' + (c || ''), text: t, 'aria-label': nm(r.person_id) + ' ' + r.day + ' ' + t, onclick: fn });
    const bs = [], d = r.admin_decision;
    if (d !== 'onay' || r.exception) bs.push(btn('Onayla', () => act(r, { admin_decision: 'onay', exception: false })));
    if (AYAR.istisna && !(d === 'onay' && r.exception)) bs.push(btn('İstisna olarak onayla', () => act(r, { admin_decision: 'onay', exception: true })));
    if (d !== 'ret') bs.push(btn('Reddet…', () => { rejBox.hidden = !rejBox.hidden; if (!rejBox.hidden) rejIn.focus(); }, 'dng'));
    if (d && r.kind === 'ekstra') bs.push(btn('Beklemeye al', () => act(r, { admin_decision: null })));
    if (d && r.kind === 'kesin') bs.push(btn('Kararı geri al', () => act(r, { admin_decision: null })));
    return h('li', { class: r.status === 'sari' ? 'u' : (r.status === 'reddedildi' ? 'g' : 'k'), style: 'flex-wrap:wrap;align-items:center' },
      h('b', { text: nm(r.person_id) + ': ' + r.day + ' ' + MON[m - 1] }), reqBadges(r),
      h('span', { class: 'row', style: 'margin-left:auto;flex:0 0 auto' }, bs),
      mazeretText(r) ? h('div', { class: 'hint', style: 'flex-basis:100%', text: mazeretText(r) }) : null, h('div', { style: 'flex-basis:100%' }, reasonLine(r)), rejBox);
  };
  const au = (S.audit || []).slice(-15).reverse();
  return h('div', null,
    h('div', { class: 'card' }, h('div', { class: 'row', style: 'align-items:center' }, h('h2', { style: 'flex:1 1 auto;margin:0', text: 'Tüm istekler' }),
      h('button', { class: 'sm', text: 'İstekleri denetle (çakışma + kıdem)', onclick: async ev => { ev.target.disabled = true; try { await resolveOnly(redraw); } catch (e) { toast('Denetlenemedi: ' + e.message, true); ev.target.disabled = false; } } }),
      h('label', { class: 'chip' }, h('input', { type: 'checkbox', checked: lock, onchange: async ev => { try { await Store.setLock(y, m, ev.target.checked); await redraw(); } catch (e) { toast('Kilitlenemedi: ' + e.message, true); } } }), 'Bu ayı isteklere kapat')),
      h('p', { class: 'hint', text: 'K kesin, O onaylı ekstra, İ istisna (hepsi kırmızı: nöbet yazılmaz). B bekleyen (sarı). R reddedildi (gri). Kıdemli isteği önce uygulanır; istisna kıdemin önüne geçer.' }), table),
    h('div', { class: 'card' }, h('h2', { text: 'İstek kararları' }),
      list.length ? h('ul', { class: 'v' }, list.map(card)) : h('p', { class: 'hint', text: 'İstek yok.' })),
    h('div', { class: 'card' }, h('h2', { text: 'Karar kaydı (denetim izi)' }),
      au.length ? h('ul', { class: 'v' }, au.map(x => h('li', { class: 'g', style: 'flex-wrap:wrap' }, h('span', { class: 'hint', text: new Date(x.at).toLocaleString('tr-TR') }), h('span', { text: x.by_email + ', ' + nm(x.person_id) + ' ' + x.day + '. gün isteğini ' + (AKSIYON[x.action] || x.action) + (x.detail ? ': ' + x.detail : '') })))) : h('p', { class: 'hint', text: 'Henüz karar yok.' })));
}

/* ---------- Özel günler (geçmiş) ---------- */
const normTr = t => String(t || '').trim().toLocaleUpperCase('tr');
function parseDate(t) {
  t = String(t).trim(); let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t), y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; } else if ((m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(t))) { d = +m[1]; mo = +m[2]; y = +m[3]; } else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d)); if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d || y < 2020) return null;
  return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}
/* satır: tarih; kişi; birim (YB|Servis); tür (tam|yarım, boşsa tam) */
function parseSpecialCsv(text) {
  const rows = [], bad = [];
  text.split(/\r?\n/).map(x => x.trim()).filter(Boolean).forEach((line, i) => {
    if (/^tarih/i.test(line)) return;
    const f = line.split(/[;,\t]/).map(x => x.trim()), date = parseDate(f[0]), p = S.cfg.people.find(q => [q.id, q.short, q.full].some(n => n && normTr(n) === normTr(f[1])));
    const u = /^yb|yoğun/i.test(f[2] || '') ? 'YB' : (/^serv/i.test(f[2] || '') ? 'Servis' : null), k = /^(yar|half)/i.test(f[3] || '') ? 'yarim' : 'tatil';
    if (!date || !p || !u) bad.push((i + 1) + '. satır: ' + line.slice(0, 40)); else rows.push({ person_id: p.id, date, kind: k, unit: u });
  });
  return { rows, bad };
}
async function tabOzel(panel) {
  const box = h('div'); panel.append(box);
  const draw = async () => {
    try { S.special = await Store.listSpecial(); } catch (e) { box.replaceChildren(h('div', { class: 'err', role: 'alert', text: 'Yüklenemedi: ' + e.message })); return; }
    const list = S.special.slice().sort((a, b) => a.date < b.date ? 1 : -1), tot = {};
    list.forEach(r => { tot[r.person_id] = (tot[r.person_id] || 0) + (r.kind === 'yarim' ? 0.5 : 1); });
    const dt = h('input', { type: 'date', 'aria-label': 'Tarih', required: true }), ps = h('select', { 'aria-label': 'Kişi', required: true }, h('option', { value: '', text: '— kişi —' }), S.cfg.people.map(p => h('option', { value: p.id, text: p.short })));
    const kd = h('select', { 'aria-label': 'Tür' }, h('option', { value: 'tatil', text: 'Tam gün tatil' }), h('option', { value: 'yarim', text: 'Yarım gün' }));
    const un = h('select', { 'aria-label': 'Birim' }, h('option', { value: 'YB', text: 'Yoğun Bakım' }), h('option', { value: 'Servis', text: 'Servis' }));
    const ta = h('textarea', { rows: 4, 'aria-label': 'CSV', placeholder: 'tarih;kişi;birim;tür\n2026-07-15;KİŞİ A;YB;tam\n2026-10-28;KİŞİ B;Servis;yarım' }), csvErr = h('div', { class: 'err', role: 'alert' });
    box.replaceChildren(
      h('div', { class: 'card' }, h('h2', { text: 'Özel gün geçmişi' }), h('p', { class: 'hint', text: 'Resmî/dini tatil ve yarım gün nöbetleri. Çözücü, önceden çok tutanı bu ay özel günlerden kaçındırmaya çalışır. Liste kesinleşince o ayın özel günleri buraya otomatik eklenir.' }),
        h('div', { class: 'tw' }, h('table', null, h('thead', null, h('tr', null, ['Kişi', 'Ağırlıklı toplam'].map(t => h('th', { text: t })))),
          h('tbody', null, S.cfg.people.map(p => h('tr', null, h('td', { class: 'l', text: p.short }), h('td', { text: tot[p.id] || 0 }))))))),
      h('div', { class: 'card' }, h('h2', { text: 'Elle ekle' }), h('form', { class: 'row', onsubmit: async ev => { ev.preventDefault(); try { await Store.addSpecial([{ person_id: ps.value, date: dt.value, kind: kd.value, unit: un.value }]); toast('Eklendi'); draw(); } catch (e) { toast('Eklenemedi: ' + e.message, true); } } },
        h('div', null, h('label', { text: 'Tarih' }), dt), h('div', null, h('label', { text: 'Kişi' }), ps), h('div', null, h('label', { text: 'Tür' }), kd), h('div', null, h('label', { text: 'Birim' }), un), h('button', { class: 'pri', type: 'submit', text: 'Ekle' }))),
      h('div', { class: 'card' }, h('h2', { text: 'CSV ile yükle' }), h('p', { class: 'hint', text: 'Her satır bir nöbet: tarih;kişi;birim;tür (tür boşsa tam gün). Tarih 2026-07-15 ya da 15.07.2026.' }), ta,
        h('div', { class: 'row', style: 'margin-top:6px' }, h('button', { text: 'İçe aktar', onclick: async () => { csvErr.textContent = ''; const r = parseSpecialCsv(ta.value); if (r.bad.length) { csvErr.textContent = 'Okunamayan satırlar: ' + r.bad.join(' | '); return; } if (!r.rows.length) { csvErr.textContent = 'Satır yok'; return; } try { await Store.addSpecial(r.rows); toast(r.rows.length + ' satır eklendi'); draw(); } catch (e) { csvErr.textContent = e.message; } } })), csvErr),
      h('div', { class: 'card' }, h('h2', { text: 'Kayıtlar' }), list.length ? h('div', { class: 'tw' }, h('table', null, h('thead', null, h('tr', null, ['Tarih', 'Kişi', 'Tür', 'Birim', 'Kaynak', ''].map(t => h('th', { text: t })))),
        h('tbody', null, list.map(r => h('tr', null, h('td', { text: r.date }), h('td', { text: nm(r.person_id) }), h('td', { text: r.kind === 'yarim' ? 'Yarım gün' : 'Tam gün' }), h('td', { text: r.unit }), h('td', { text: r.src === 'liste' ? 'liste' : 'elle' }),
          h('td', null, h('button', { class: 'sm dng', text: 'Sil', 'aria-label': r.date + ' ' + r.unit + ' sil', onclick: async () => { if (!confirm(r.date + ' ' + r.unit + ' kaydı silinsin mi?')) return; try { await Store.deleteSpecial(r.id); draw(); } catch (e) { toast('Silinemedi: ' + e.message, true); } } }))))))) : h('p', { class: 'hint', text: 'Kayıt yok.' })));
  };
  draw();
}

/* ---------- başlangıç ---------- */
(async function boot() {
  if (!window.Store) { root.replaceChildren(h('p', { class: 'loading', text: 'Uygulama yapılandırılmamış (config.js).' })); return; }
  try { S.user = await Store.init(); } catch (e) { S.user = null; }
  try { S.user ? await enter() : viewLogin(); } catch (e) { root.replaceChildren(h('div', { class: 'card', role: 'alert' }, h('p', { class: 'err', text: 'Başlatılamadı: ' + e.message }), h('button', { text: 'Yeniden dene', onclick: () => location.reload() }))); }
})();
})();
