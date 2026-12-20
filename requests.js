/* İstek çözümleme: kıdem sırası, istisna önceliği, çakışma tespiti ve otomatik ret gerekçesi.
   İstek: { id, person, day, kind:'kesin'|'ekstra', exception:boolean, admin:'onay'|'ret'|null,
            adminReason:string, at:number }
   Sonuç: { id, status:'kirmizi'|'sari'|'reddedildi', reason, auto:boolean } */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const Nobet = isNode ? require('./solver.js') : root.Nobet;
  const MIP = isNode ? require('./mip.js') : root.Nobet.mip;

  function maxNonAdjacent(avail) { // gün listesi (bool dizisi), ardışık seçmeden en çok kaç gün
    let a = 0, b = 0; // a: önceki gün alınmadı, b: alındı
    for (let i = 0; i < avail.length; i++) {
      const na = Math.max(a, b), nb = avail[i] ? a + 1 : -1e9;
      a = na; b = nb;
    }
    return Math.max(a, b);
  }

  /* Hızlı, açıklanabilir kontroller. Çakışma varsa gerekçe metni döndürür, yoksa null. */
  function quickConflict(cfg, forbid, req, owners) {
    const ctx = Nobet.prepare(cfg), N = ctx.N;
    const name = id => { const p = cfg.people.find(x => x.id === id); return p ? (p.short || p.name) : id; };
    const f = {}; cfg.people.forEach(p => f[p.id] = new Set(forbid[p.id] || []));
    f[req.person].add(req.day);
    const day = req.day;
    const canY = cfg.people.filter(p => p.yb > 0 && !f[p.id].has(day));
    const canS = cfg.people.filter(p => p.sv > 0 && !f[p.id].has(day));
    const who = (unit) => (owners[day] || []).filter(o => o !== req.person);
    if (canY.length < 1 || canS.length < 1) {
      const others = (owners[day] || []).filter(o => o !== req.person).map(name);
      return `${day}. gün ${canY.length < 1 ? 'Yoğun Bakım' : 'Servis'} için nöbet tutabilecek kimse kalmıyor` +
        (others.length ? ` (${others.join(', ')} aynı gün isteği daha önce onaylandı).` : '.');
    }
    const p = cfg.people.find(x => x.id === req.person);
    const need = (p.yb | 0) + (p.sv | 0);
    const avail = []; for (let d = 1; d <= N; d++) avail.push(!f[p.id].has(d));
    const mx = maxNonAdjacent(avail);
    if (mx < need) return `${name(p.id)} için ${need} nöbet gerekiyor ama istek günleri düşünce ardışık gün olmadan en çok ${mx} gün kalıyor.`;
    return null;
  }

  /* highs: await Highs() örneği (tam MIP kontrolü için). highs yoksa yalnız hızlı kontrol. */
  function resolve(cfg, requests, opts) {
    opts = opts || {};
    const rank = {}; cfg.people.forEach(p => rank[p.id] = p.r2 == null ? 99 : p.r2);
    const nameOf = id => { const p = cfg.people.find(x => x.id === id); return p ? (p.short || p.name) : id; };
    const out = {}; requests.forEach(r => out[r.id] = null);
    const forbid = {}; cfg.people.forEach(p => forbid[p.id] = []);
    const owners = {}; // gün -> onaylananlar
    // Sıra: 1) istisna (admin onaylı), 2) kesin, 3) onaylı ekstra; her grupta kıdem sonra zaman.
    const tier = r => (r.exception && r.admin === 'onay') ? 0 : (r.kind === 'kesin' && r.admin !== 'ret') ? 1 : 2;
    const sorted = requests.slice().sort((a, b) => tier(a) - tier(b) || rank[a.person] - rank[b.person] || (a.at || 0) - (b.at || 0));
    let witness = opts.witness || null;
    for (const r of sorted) {
      if (r.admin === 'ret') { out[r.id] = { status: 'reddedildi', reason: r.adminReason || 'Yönetici tarafından reddedildi.', auto: false }; continue; }
      if (r.kind === 'ekstra' && r.admin !== 'onay') { out[r.id] = { status: 'sari', reason: 'Yönetici kararı bekleniyor.', auto: false }; continue; }
      const trial = Object.assign({}, cfg, { forbid: Object.assign({}, forbid, { [r.person]: forbid[r.person].concat([r.day]) }) });
      // 1) hızlı açıklanabilir çakışma
      // keepKesin: yönetici onayladığı kesin günde çakışma kontrolü yapılmaz (karar yöneticinin)
      const forced = opts.keepKesin && r.kind === 'kesin' && r.admin === 'onay';
      let reason = forced ? null : quickConflict(cfg, forbid, r, owners);
      // 2) tam kontrol
      if (!reason && !forced) {
        const sameDayHigher = (owners[r.day] || []).filter(o => rank[o] < rank[r.person]);
        if (witness && !witnessUses(witness, cfg, r)) { /* çözüm hâlâ geçerli */ }
        else if (opts.highs) {
          const t = MIP.solveMip(opts.highs, trial, { feasOnly: true, timeLimit: opts.feasTime || 8, gap: 1 });
          if (t.days) witness = t.days;
          else if (/infeasible/i.test(t.status || '')) {
            reason = sameDayHigher.length
              ? `${r.day}. gün için kıdemli ${sameDayHigher.map(nameOf).join(', ')} isteği öncelikli; bu istekle liste kurallara uymuyor.`
              : `Bu istekle birlikte liste kuralları (ardışık gün, sayılar, hafta içi dağılımı) sağlanamıyor.`;
          } // zaman aşımı: reddetme, uyarı olarak bırak
        }
      }
      if (reason) {
        // keepKesin: çakışan KESİN gün otomatik reddedilmez; yönetici kararı beklenir, forbid'e girmez
        if (opts.keepKesin && r.kind === 'kesin') out[r.id] = { status: 'sari', reason: 'Çakışma, yönetici kararı bekliyor: ' + reason, auto: true, conflict: true };
        else out[r.id] = { status: 'reddedildi', reason, auto: true };
        continue;
      }
      forbid[r.person].push(r.day); (owners[r.day] = owners[r.day] || []).push(r.person);
      out[r.id] = { status: 'kirmizi', reason: '', auto: false };
    }
    return { decisions: out, forbid, witness };
  }

  function witnessUses(days, cfg, r) {
    const d = days[r.day - 1]; return d && (d[0] === r.person || d[1] === r.person);
  }

  const api = { resolve, quickConflict, maxNonAdjacent };
  if (isNode) module.exports = api; else Nobet.requests = api;
})(typeof self !== 'undefined' ? self : this);
