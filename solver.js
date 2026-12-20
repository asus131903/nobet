/* Nöbet çözücü + denetleyici. Tarayıcıda ve Node'da çalışır. Veri içermez. */
(function (root) {
  'use strict';
  const HARD = 1000;
  const WD = ['PAZARTESİ', 'SALI', 'ÇARŞAMBA', 'PERŞEMBE', 'CUMA', 'CUMARTESİ', 'PAZAR'];

  function daysIn(y, m) { return new Date(y, m, 0).getDate(); }
  function dow(y, m, d) { return (new Date(y, m - 1, d).getDay() + 6) % 7; } // 0=Pzt

  function rng(seed) {
    let s = seed >>> 0 || 1;
    return function () {
      s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  /* cfg'yi indekslere çevirir */
  function prepare(cfg) {
    const N = daysIn(cfg.year, cfg.month);
    const P = cfg.people.length;
    const idx = {}; cfg.people.forEach((p, i) => idx[p.id] = i);
    const wdOf = [null]; for (let d = 1; d <= N; d++) wdOf.push(dow(cfg.year, cfg.month, d));
    const per = cfg.people.map(p => ({
      yb: p.yb | 0, sv: p.sv | 0, r2: p.r2 == null ? 0 : p.r2,
      weekend: p.weekend || [2, 2],
      thu: [].concat(cfg.thursdayless || []).indexOf(p.id) >= 0 ? 0 : 1,
      noPair: (p.noPairWith || []).map(i => idx[i]).filter(i => i !== undefined),
      strict: !!p.strictPair
    }));
    const forbid = cfg.people.map(p => new Set((cfg.forbid && cfg.forbid[p.id]) || []));
    const pref = cfg.people.map(p => (cfg.pref && cfg.pref[p.id]) || []);
    const hist = cfg.people.map(p => (cfg.hist && cfg.hist[p.id]) || []);
    const fixed = {};
    Object.keys(cfg.fixed || {}).forEach(d => {
      const f = cfg.fixed[d]; fixed[+d] = [idx[f[0]], idx[f[1]]];
    });
    const targets = (cfg.pairTargets || []).map(t => ({
      y: idx[t.y], s: idx[t.s], count: t.count, avoid: new Set(t.avoid || [])
    }));
    const special = new Set(targets.map(t => t.y * P + t.s));
    return { cfg, N, P, idx, wdOf, per, forbid, pref, hist, fixed, targets, special,
      mirrorSum: cfg.mirrorSum == null ? 21 : cfg.mirrorSum,
      mirrorOn: cfg.mirror !== false, soft: 1 };
  }

  function evaluate(ctx, Y, S, collect) {
    const { N, P, wdOf, per, forbid, pref, hist, targets, special } = ctx;
    let cost = 0; const msgs = [];
    const add = (w, text) => { cost += w; if (collect && w > 0) msgs.push({ w, text }); };
    const wk = []; for (let p = 0; p < P; p++) wk.push(new Uint8Array(N + 2));
    const wdc = []; for (let p = 0; p < P; p++) wdc.push(new Int16Array(7));
    const pairs = new Int16Array(P * P);
    const nm = i => ctx.cfg.people[i].short || ctx.cfg.people[i].name;
    for (let d = 1; d <= N; d++) {
      const y = Y[d], s = S[d];
      if (y === s) add(HARD, `${d}. gün ${nm(y)} hem YB hem Servis`);
      wk[y][d] = 1; wk[s][d] = 1;
      wdc[y][wdOf[d]]++; if (s !== y) wdc[s][wdOf[d]]++;
      pairs[y * P + s]++;
      if (ctx.mirrorOn) cost += Math.abs(per[y].r2 + per[s].r2 - ctx.mirrorSum);
      if (per[y].noPair.indexOf(s) >= 0 || per[s].noPair.indexOf(y) >= 0)
        add(500, `${d}. gün ${nm(y)} ile ${nm(s)} eşleşmemeli`);
    }
    for (let p = 0; p < P; p++) {
      const w = wk[p];
      for (let d = 1; d <= N; d++) {
        if (!w[d]) continue;
        if (forbid[p].has(d)) add(HARD, `${nm(p)} yasak günde nöbetçi: ${d}`);
        if (d >= 2 && w[d - 1]) add(HARD, `${nm(p)} ardışık: ${d - 1}-${d}`);
        if (d >= 3 && w[d - 2]) add(100, `${nm(p)} gün aşırı: ${d - 2}-${d}`);
        if (d >= 4 && w[d - 3]) cost += 3;
      }
      for (const h of hist[p]) {
        if (h === 0 && w[1]) add(HARD, `${nm(p)} ay geçişinde ardışık (önceki ay son gün, 1. gün)`);
        if ((h === 0 || h === -1) && h + 2 >= 1 && h + 2 <= N && w[h + 2])
          add(100, `${nm(p)} ay geçişinde gün aşırı: ${h + 2}. gün`);
      }
      for (const d of pref[p]) if (w[d]) cost -= 40;
      // haftanın günü
      if (per[p].thu === 0 ? wdc[p][3] !== 0 : wdc[p][3] < 1) add(ctx.soft * 60 * Math.max(wdc[p][3], 1 - wdc[p][3]), `${nm(p)} Perşembe sayısı ${wdc[p][3]} (${per[p].thu === 0 ? 'olmamalı' : 'en az 1 olmalı'})`);
      [[4, 'Cuma'], [5, 'Cumartesi'], [6, 'Pazar']].forEach(a => {
        if (wdc[p][a[0]] < 1) add(ctx.soft * 60, `${nm(p)} hiç ${a[1]} nöbeti yok`);
      });
      const we = wdc[p][5] + wdc[p][6];
      if (we < per[p].weekend[0]) add(ctx.soft * 60 * (per[p].weekend[0] - we), `${nm(p)} hafta sonu ${we} (en az ${per[p].weekend[0]})`);
      if (we > per[p].weekend[1]) add(ctx.soft * 60 * (we - per[p].weekend[1]), `${nm(p)} hafta sonu ${we} (en çok ${per[p].weekend[1]})`);
    }
    // çift tekrarı
    for (let a = 0; a < P; a++) for (let b = 0; b < P; b++) {
      const c = pairs[a * P + b];
      if (c < 2 || special.has(a * P + b)) continue;
      const cap = (per[a].strict || per[b].strict) ? 2 : 3;
      cost += 10 * (c - 2);
      if (c > cap) add(500 * (c - cap), `${nm(a)} (YB) – ${nm(b)} (Servis) ${c} kez eşleşti`);
    }
    for (const t of targets) {
      const c = pairs[t.y * P + t.s];
      if (c !== t.count) add(200 * Math.abs(c - t.count), `${nm(t.y)} (YB) – ${nm(t.s)} (Servis) ${c} kez, hedef ${t.count}`);
      for (const d of t.avoid) if (Y[d] === t.y && S[d] === t.s) add(200, `${nm(t.y)}–${nm(t.s)} istek gününe denk geldi: ${d}`);
    }
    return collect ? { cost, msgs } : cost;
  }

  function initial(ctx, rand) {
    const { N, P, per, fixed } = ctx;
    const Y = new Int16Array(N + 2), S = new Int16Array(N + 2);
    const poolY = [], poolS = [];
    for (let p = 0; p < P; p++) {
      for (let i = 0; i < per[p].yb; i++) poolY.push(p);
      for (let i = 0; i < per[p].sv; i++) poolS.push(p);
    }
    Object.keys(fixed).forEach(d => {
      const f = fixed[d]; Y[d] = f[0]; S[d] = f[1];
      let i = poolY.indexOf(f[0]); if (i < 0) throw new Error(`${d}. gün sabit YB kişisinin YB sayısı yetmiyor`); poolY.splice(i, 1);
      i = poolS.indexOf(f[1]); if (i < 0) throw new Error(`${d}. gün sabit Servis kişisinin Servis sayısı yetmiyor`); poolS.splice(i, 1);
    });
    const free = []; for (let d = 1; d <= N; d++) if (!fixed[d]) free.push(d);
    if (poolY.length !== free.length) throw new Error(`YB toplamı ${poolY.length + Object.keys(fixed).length}, gün sayısı ${N}: eşit olmalı`);
    if (poolS.length !== free.length) throw new Error(`Servis toplamı ${poolS.length + Object.keys(fixed).length}, gün sayısı ${N}: eşit olmalı`);
    const shuf = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } };
    shuf(poolY); shuf(poolS);
    free.forEach((d, i) => { Y[d] = poolY[i]; S[d] = poolS[i]; });
    return { Y, S, free };
  }

  /* Tüm ikili takasları dene, iyileşen kalmayana dek sürdür. */
  function polish(ctx, Y, S, free) {
    let cur = evaluate(ctx, Y, S, false), improved = true;
    while (improved) {
      improved = false;
      for (const arr of [Y, S]) for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
        const a = free[i], b = free[j]; if (arr[a] === arr[b]) continue;
        const t = arr[a]; arr[a] = arr[b]; arr[b] = t;
        const c = evaluate(ctx, Y, S, false);
        if (c < cur) { cur = c; improved = true; } else { arr[b] = arr[a]; arr[a] = t; }
      }
    }
    return cur;
  }

  /* Yalnız haftanın günü dağılımı maliyeti (aşama 1). */
  function wdCost(ctx, Y, S) {
    const { N, P, wdOf, per } = ctx;
    const wdc = []; for (let p = 0; p < P; p++) wdc.push(new Int16Array(7));
    let cost = 0;
    for (let d = 1; d <= N; d++) {
      if (Y[d] === S[d]) cost += HARD;
      wdc[Y[d]][wdOf[d]]++; if (S[d] !== Y[d]) wdc[S[d]][wdOf[d]]++;
    }
    for (let p = 0; p < P; p++) {
      const c = wdc[p];
      if (per[p].thu === 0 ? c[3] !== 0 : c[3] < 1) cost += 60 * Math.max(c[3], 1 - c[3]);
      for (let k = 4; k <= 6; k++) if (c[k] < 1) cost += 60;
      const we = c[5] + c[6];
      if (we < per[p].weekend[0]) cost += 60 * (per[p].weekend[0] - we);
      if (we > per[p].weekend[1]) cost += 60 * (we - per[p].weekend[1]);
    }
    return cost;
  }

  /* İki aşamalı benzetimli tavlama:
     1) yalnız Perşembe/Cuma/hafta sonu dağılımını sağlayan atama bulunur,
     2) sonra yalnız aynı hafta gününe ait günler arasında takas yapılır (dağılım bozulmaz). */
  function makeSolver(cfg, opts) {
    opts = opts || {};
    const ctx = prepare(cfg);
    const rand = rng(opts.seed || 12345);
    const restarts = opts.restarts || 4, iters = opts.iters || 250000;
    const T0 = opts.T0 || 60, T1 = opts.T1 || 1.5;
    let r = 0, it = 0, it0 = 0, phase = 0, cur, curCost, groups = null;
    let best = null, bestCost = Infinity;
    function record(c) {
      if (c < bestCost) { bestCost = c; best = { Y: Int16Array.from(cur.Y), S: Int16Array.from(cur.S) }; }
    }
    function startRestart() {
      cur = initial(ctx, rand); it = 0; phase = 0; groups = null;
      curCost = wdCost(ctx, cur.Y, cur.S);
    }
    function toPhase1() {
      phase = 1; it0 = it;
      if (curCost === 0) {
        const by = {}; cur.free.forEach(d => (by[ctx.wdOf[d]] = by[ctx.wdOf[d]] || []).push(d));
        groups = by;
      } else groups = null; // dağılım tutturulamadı: serbest takas
      curCost = evaluate(ctx, cur.Y, cur.S, false); record(curCost);
    }
    startRestart();
    return {
      ctx,
      step(n) {
        const free = cur.free, F = free.length;
        for (let k = 0; k < n && r < restarts; k++, it++) {
          if (phase === 0 && (curCost === 0 || it >= iters * 0.2)) toPhase1();
          const arr = rand() < 0.5 ? cur.Y : cur.S;
          const a = free[(rand() * F) | 0];
          let b;
          if (phase === 1 && groups && rand() < (opts.pSame || 0.85)) { const g = groups[ctx.wdOf[a]]; b = g[(rand() * g.length) | 0]; }
          else b = free[(rand() * F) | 0];
          if (a !== b && arr[a] !== arr[b]) {
            let T, c;
            const t = arr[a]; arr[a] = arr[b]; arr[b] = t;
            if (phase === 0) { T = 30 * (1 - it / (iters * 0.2)) + 1; c = wdCost(ctx, cur.Y, cur.S); }
            else { T = T0 * Math.pow(T1 / T0, (it - it0) / Math.max(1, iters - it0)); c = evaluate(ctx, cur.Y, cur.S, false); }
            if (c <= curCost || rand() < Math.exp((curCost - c) / T)) { curCost = c; if (phase === 1) record(c); }
            else { arr[b] = arr[a]; arr[a] = t; }
          }
          if (it >= iters) {
            if (phase === 0) toPhase1();
            const pc = polish(ctx, cur.Y, cur.S, cur.free);
            curCost = pc; record(pc);
            r++; if (r < restarts) startRestart(); break;
          }
        }
        return r >= restarts;
      },
      info() { return { phase, curCost, grouped: !!groups, it }; },
      progress() { return Math.min(1, (r + it / iters) / restarts); },
      best() { return best ? { Y: best.Y, S: best.S, cost: bestCost } : null; }
    };
  }

  function solve(cfg, opts) {
    const s = makeSolver(cfg, opts);
    while (!s.step(20000)) { }
    return finish(cfg, s.best());
  }

  function finish(cfg, b) {
    const ctx = prepare(cfg);
    const rep = evaluate(ctx, b.Y, b.S, true);
    const days = [];
    for (let d = 1; d <= ctx.N; d++) days.push([cfg.people[b.Y[d]].id, cfg.people[b.S[d]].id]);
    return { days, cost: rep.cost, violations: rep.msgs.sort((a, b) => b.w - a.w) };
  }

  /* Hazır bir listeyi denetle: days = [[yId,sId], ...] */
  function check(cfg, days) {
    const ctx = prepare(cfg);
    const Y = new Int16Array(ctx.N + 2), S = new Int16Array(ctx.N + 2);
    days.forEach((x, i) => { Y[i + 1] = ctx.idx[x[0]]; S[i + 1] = ctx.idx[x[1]]; });
    return evaluate(ctx, Y, S, true);
  }

  /* Kişi başı özet tablosu */
  function summary(cfg, days) {
    const N = days.length;
    return cfg.people.map(p => {
      const ds = []; let yb = 0, sv = 0;
      days.forEach((x, i) => { if (x[0] === p.id) { yb++; ds.push(i + 1); } if (x[1] === p.id) { sv++; ds.push(i + 1); } });
      ds.sort((a, b) => a - b);
      const wd = [0, 0, 0, 0, 0, 0, 0];
      ds.forEach(d => wd[dow(cfg.year, cfg.month, d)]++);
      return { id: p.id, yb, sv, total: yb + sv, days: ds, wd,
        gunAsiri: ds.filter((d, i) => i && d - ds[i - 1] === 2).length,
        ardisik: ds.filter((d, i) => i && d - ds[i - 1] === 1).length,
        weekend: wd[5] + wd[6] };
    });
  }

  const api = { prepare, solve, makeSolver, finish, check, summary, daysIn, dow, WD };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Nobet = api;
})(typeof self !== 'undefined' ? self : this);
