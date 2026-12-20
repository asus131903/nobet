/* Excel çıktısı ve okuma (ExcelJS). build.py düzeninin birebir portu; kişi sayısı değişkendir. */
(function () {
  'use strict';
  const AY = ['OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];
  const GUN = ['PAZARTESİ', 'SALI', 'ÇARŞAMBA', 'PERŞEMBE', 'CUMA', 'CUMARTESİ', 'PAZAR'];
  const col = n => { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
  const wdOf = (y, m, d) => (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  const THIN = { style: 'thin' };
  const BORDER = { left: THIN, right: THIN, top: THIN, bottom: THIN };
  const fill = c => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + c } });

  function cell(ws, ref, v, sz, bold, f, fmt) {
    const c = ws.getCell(ref);
    c.value = v == null ? null : v;
    c.font = { name: 'Calibri', size: sz == null ? 14 : sz, bold: bold !== false };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.border = BORDER;
    if (f) c.fill = fill(f);
    if (fmt) c.numFmt = fmt;
    return c;
  }

  /* cfg: {year,month,people[{id,short,full,color}],forbid,holidays}, days: [[ybId,svId],...] */
  async function build(cfg, days) {
    const N = days.length, Y = cfg.year, M = cfg.month, P = cfg.people;
    const full = id => (P.find(p => p.id === id) || {}).full || id;
    const color = id => ((P.find(p => p.id === id) || {}).color || 'FFFFFF').replace('#', '').toUpperCase();
    const hol = new Set(cfg.holidays || []), half = new Set(cfg.halfdays || []);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(AY[M - 1] + ' NÖBET');

    [['A1', null], ['B1', null], ['C1', 'YOĞUN BAKIM'], ['D1', 'SERVİS']].forEach(a => cell(ws, a[0], a[1], 20));
    ws.getRow(1).height = 32;
    for (let d = 1; d <= N; d++) {
      const row = d + 1, wd = wdOf(Y, M, d), h = hol.has(d);
      const hf = half.has(d) && !h;
      cell(ws, 'A' + row, new Date(Date.UTC(Y, M - 1, d)), 14, true, h ? 'FF0000' : (hf ? 'FF9999' : null), 'dd.mm.yyyy');
      cell(ws, 'B' + row, GUN[wd], 14, true, h ? 'FF0000' : (hf ? 'FF9999' : (wd >= 5 ? 'A6A6A6' : null)));
      cell(ws, 'C' + row, full(days[d - 1][0]), 14, true, color(days[d - 1][0]));
      cell(ws, 'D' + row, full(days[d - 1][1]), 14, true, color(days[d - 1][1]));
      ws.getRow(row).height = 21;
    }
    cell(ws, 'F1', null, 14);
    P.forEach((p, i) => cell(ws, col(7 + i) + '2', p.short, 14, true, color(p.id)));
    const has = (p, d) => days[d - 1][0] === p.id || days[d - 1][1] === p.id;
    for (let wd = 0; wd < 7; wd++) {
      const row = 3 + wd;
      cell(ws, 'F' + row, GUN[wd], 14, wd >= 5, wd >= 5 ? '777777' : null);
      P.forEach((p, i) => {
        let n = 0; for (let d = 1; d <= N; d++) if (wdOf(Y, M, d) === wd && has(p, d)) n++;
        cell(ws, col(7 + i) + row, n, 11);
      });
    }
    cell(ws, 'F10', 'TOPLAM', 14, false);
    const dayList = p => { const a = []; for (let d = 1; d <= N; d++) if (has(p, d)) a.push(d); return a; };
    cell(ws, 'F12', 'GÜN AŞIRI SAYISI', 14, false);
    cell(ws, 'F13', 'ARDIŞIK GÜN', 14, false);
    cell(ws, 'F14', 'HAFTA SONU', 14, false);
    P.forEach((p, i) => {
      let yb = 0, sv = 0; days.forEach(x => { if (x[0] === p.id) yb++; if (x[1] === p.id) sv++; });
      const t = yb + sv, c = col(7 + i), ds = dayList(p);
      cell(ws, c + '10', yb && sv ? t + '(' + yb + 'YB+' + sv + 'S)' : t, 14);
      cell(ws, c + '12', ds.filter((d, k) => k && d - ds[k - 1] === 2).length, 14);
      cell(ws, c + '13', ds.filter((d, k) => k && d - ds[k - 1] === 1).length, 14);
      cell(ws, c + '14', ds.filter(d => wdOf(Y, M, d) >= 5).length, 14);
    });
    const mn = AY[M - 1].charAt(0) + AY[M - 1].slice(1).toLocaleLowerCase('tr');
    const hl = [...hol].filter(d => d >= 1 && d <= N).sort((a, b) => a - b), hh = [...half].filter(d => d >= 1 && d <= N && !hol.has(d)).sort((a, b) => a - b);
    const note = cell(ws, 'F16', (hl.length ? hl.join(', ') + ' ' + mn + ': resmî tatil. ' : '') + (hh.length ? hh.join(', ') + ' ' + mn + ': yarım gün.' : '') || null, 11, false);
    note.alignment = { horizontal: 'left', vertical: 'middle' };
    [['A', 14.3], ['B', 16], ['C', 30], ['D', 30], ['E', 3], ['F', 24]].forEach(a => ws.getColumn(a[0]).width = a[1]);
    for (let i = 0; i < P.length; i++) ws.getColumn(7 + i).width = 15;
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1, paperSize: 9 };
    ws.pageSetup.printArea = 'A1:' + col(6 + P.length) + (N + 2);

    const k = wb.addWorksheet('KİŞİYE GÖRE');
    cell(k, 'A1', 'TARİH', 12); cell(k, 'B1', 'GÜN', 12);
    P.forEach((p, i) => cell(k, col(3 + i) + '1', p.short, 12, true, color(p.id)));
    for (let d = 1; d <= N; d++) {
      const row = d + 1, wd = wdOf(Y, M, d);
      cell(k, 'A' + row, new Date(Date.UTC(Y, M - 1, d)), 12, true, null, 'dd.mm.yyyy');
      cell(k, 'B' + row, GUN[wd], 12, true, wd >= 5 ? 'A6A6A6' : null);
      P.forEach((p, i) => {
        const on = has(p, d), red = ((cfg.forbid || {})[p.id] || []).includes(d);
        cell(k, col(3 + i) + row, on ? 'X' : null, 12, true, on ? color(p.id) : (red ? 'FF0000' : null));
      });
    }
    cell(k, 'B' + (N + 2), 'TOPLAM', 12); cell(k, 'B' + (N + 3), 'YB+S', 12, true, null).font = { name: 'Calibri', size: 11, bold: true };
    P.forEach((p, i) => {
      let yb = 0, sv = 0; days.forEach(x => { if (x[0] === p.id) yb++; if (x[1] === p.id) sv++; });
      cell(k, col(3 + i) + (N + 2), yb + sv, 12); cell(k, col(3 + i) + (N + 3), yb + 'YB+' + sv + 'S', 11);
    });
    k.getColumn('A').width = 13; k.getColumn('B').width = 14;
    for (let i = 0; i < P.length; i++) k.getColumn(3 + i).width = 11;
    k.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1, paperSize: 9 };
    return wb.xlsx.writeBuffer();
  }

  const key = s => String(s == null ? '' : s).toLocaleUpperCase('tr').replace(/\s+/g, ' ').trim();
  const text = c => (c && c.text != null ? String(c.text) : (c && c.value != null ? String(c.value) : ''));

  /* Hazır Excel'i oku: {year,month,days,holidays,unknown[]} */
  async function read(buffer, people) {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buffer);
    const ws = wb.worksheets[0]; if (!ws) throw new Error('Dosyada sayfa yok');
    const map = {};
    people.forEach(p => { [p.full, p.short, p.id].forEach(n => { if (n) map[key(n)] = p.id; }); });
    let year = 0, month = 0; const days = [], unknown = new Set(), holidays = [];
    for (let r = 2; r <= 40; r++) {
      const a = ws.getCell('A' + r).value; if (a == null || a === '') break;
      let dt = null;
      if (a instanceof Date) dt = { y: a.getUTCFullYear(), m: a.getUTCMonth() + 1, d: a.getUTCDate() };
      else { const m = /^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/.exec(String(a).trim()); if (m) dt = { y: +m[3], m: +m[2], d: +m[1] }; }
      if (!dt) throw new Error('A' + r + ' tarih değil: ' + String(a).slice(0, 20));
      if (!year) { year = dt.y; month = dt.m; }
      if (dt.d !== days.length + 1 || dt.m !== month) throw new Error('A' + r + ': günler sırayla değil');
      const yn = text(ws.getCell('C' + r)), sn = text(ws.getCell('D' + r));
      const y = map[key(yn)], s = map[key(sn)];
      if (!y) unknown.add(yn.trim() || '(boş)'); if (!s) unknown.add(sn.trim() || '(boş)');
      days.push([y, s]);
      const f = ws.getCell('A' + r).fill;
      if (f && f.fgColor && String(f.fgColor.argb || '').toUpperCase() === 'FFFF0000') holidays.push(dt.d);
    }
    if (!days.length) throw new Error('Nöbet satırı bulunamadı (A2 hücresinden başlayan tarihler beklenir)');
    return { year, month, days, holidays, unknown: [...unknown] };
  }

  window.Exc = { build, read, AY };
})();
