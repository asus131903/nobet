/* Nöbet MIP modeli (LP metni üretir, HiGHS ile çözülür). solver.js'den sonra yüklenir. */
(function (root) {
  'use strict';
  const Nobet = typeof module !== 'undefined' && module.exports ? require('./solver.js') : root.Nobet;

  function buildLP(cfg, bo) {
    bo = bo || {};
    const ctx = Nobet.prepare(cfg);
    const { N, P, per, wdOf, forbid, pref, hist, fixed, targets, special } = ctx;
    const cons = [], bounds = [], bins = [], obj = new Map();
    const okY = per.map(q => q.yb > 0), okS = per.map(q => q.sv > 0);
    const X = (p, d, u) => ((u === 'Y' ? okY[p] : okS[p]) ? `x${p}_${d}${u}` : null);
    const W = (p, d) => ['Y', 'S'].map(u => X(p, d, u)).filter(Boolean);
    let cn = 0;
    const con = (terms, sense, rhs) => {
      const m = new Map();
      terms.forEach(t => { if (t[1]) m.set(t[1], (m.get(t[1]) || 0) + t[0]); });
      if (!m.size) return;
      cons.push(` c${cn++}: ` + [...m].map(([n, c]) => `${c < 0 ? '-' : '+'} ${Math.abs(c)} ${n}`).join(' ') + ` ${sense} ${rhs}`);
    };
    const cost = (name, c) => obj.set(name, (obj.get(name) || 0) + c);
    const wt = (p, d, k) => W(p, d).map(n => [k || 1, n]);

    for (let p = 0; p < P; p++) for (let d = 1; d <= N; d++) for (const u of ['Y', 'S']) { const n = X(p, d, u); if (n) bins.push(n); }
    for (let d = 1; d <= N; d++) {
      con([...Array(P).keys()].map(p => [1, X(p, d, 'Y')]), '=', 1);
      con([...Array(P).keys()].map(p => [1, X(p, d, 'S')]), '=', 1);
    }
    for (let p = 0; p < P; p++) {
      for (let d = 1; d <= N; d++) {
        con(wt(p, d), '<=', 1);
        if (forbid[p].has(d)) con(wt(p, d), '=', 0);
        if (d >= 2) con([...wt(p, d), ...wt(p, d - 1)], '<=', 1);
      }
      con([...Array(N).keys()].map(i => [1, X(p, i + 1, 'Y')]), '=', per[p].yb);
      con([...Array(N).keys()].map(i => [1, X(p, i + 1, 'S')]), '=', per[p].sv);
      for (const h of hist[p]) {
        if (h === 0) con(wt(p, 1), '=', 0);
        if ((h === 0 || h === -1) && h + 2 >= 1 && h + 2 <= N) wt(p, h + 2).forEach(t => cost(t[1], 100));
      }
      for (const d of pref[p]) wt(p, d).forEach(t => cost(t[1], -40));
      for (let d = 3; d <= N; d++) {
        const g = `g${p}_${d}`; bounds.push(` 0 <= ${g} <= 1`);
        con([[1, g], ...wt(p, d, -1), ...wt(p, d - 2, -1)], '>=', -1); cost(g, 100);
      }
      for (let d = 4; d <= N; d++) {
        const g = `h${p}_${d}`; bounds.push(` 0 <= ${g} <= 1`);
        con([[1, g], ...wt(p, d, -1), ...wt(p, d - 3, -1)], '>=', -1); cost(g, 3);
      }
      const onWd = k => { const t = []; for (let d = 1; d <= N; d++) if (wdOf[d] === k) t.push(...wt(p, d)); return t; };
      if (per[p].thu === 0) con(onWd(3), '=', 0); else con(onWd(3), '>=', 1);
      for (const k of [4, 5, 6]) con(onWd(k), '>=', 1);
      con([...onWd(5), ...onWd(6)], '>=', per[p].weekend[0]);
      con([...onWd(5), ...onWd(6)], '<=', per[p].weekend[1]);
      for (const q of per[p].noPair) for (let d = 1; d <= N; d++) {
        con([[1, X(p, d, 'Y')], [1, X(q, d, 'S')]], '<=', 1);
        con([[1, X(q, d, 'Y')], [1, X(p, d, 'S')]], '<=', 1);
      }
    }
    Object.keys(fixed).forEach(d => { con([[1, X(fixed[d][0], +d, 'Y')]], '=', 1); con([[1, X(fixed[d][1], +d, 'S')]], '=', 1); });

    // özel günler (tatil/yarım gün): daha önce çok tutana ek maliyet, aynı ay birden fazlasına ceza
    const spDays = cfg.specialDays || [], spHist = cfg.specialHist || {};
    for (let p = 0; p < P; p++) {
      const h = spHist[cfg.people[p].id] || 0, terms = [];
      for (const sd of spDays) {
        if (sd.day < 1 || sd.day > N) continue;
        const wgt = sd.weight == null ? 1 : sd.weight;
        wt(p, sd.day).forEach(t => { cost(t[1], Math.round(15 * h * wgt + 3 * wgt)); terms.push([-wgt, t[1]]); });
      }
      if (spDays.length > 1) {
        const e = `sp${p}`; bounds.push(` 0 <= ${e} <= 5`);
        con([[1, e], ...terms], '>=', -1); cost(e, 80);
      }
    }
    // çift değişkenleri
    const pv = (a, b, d) => `v${a}_${b}_${d}`;
    const tgt = new Map(targets.map(t => [t.y * P + t.s, t]));
    for (let a = 0; a < P; a++) for (let b = 0; b < P; b++) {
      if (a === b || !okY[a] || !okS[b]) continue;
      const mc = ctx.mirrorOn ? Math.abs(per[a].r2 + per[b].r2 - ctx.mirrorSum) : 0;
      const t = tgt.get(a * P + b), isSp = special.has(a * P + b);
      const cap = (per[a].strict || per[b].strict) ? 2 : 3;
      const names = [];
      for (let d = 1; d <= N; d++) {
        const v = pv(a, b, d); names.push(v); bounds.push(` 0 <= ${v} <= 1`);
        con([[1, v], [-1, X(a, d, 'Y')], [-1, X(b, d, 'S')]], '>=', -1);
        if (t) { con([[1, v], [-1, X(a, d, 'Y')]], '<=', 0); con([[1, v], [-1, X(b, d, 'S')]], '<=', 0); }
        if (mc) cost(v, mc);
        if (t && t.avoid.has(d)) con([[1, v]], '=', 0);
      }
      if (t) con(names.map(n => [1, n]), '=', t.count);
      else if (!isSp) {
        con(names.map(n => [1, n]), '<=', cap);
        const e = `e${a}_${b}`; bounds.push(` 0 <= ${e} <= 10`);
        con([[1, e], ...names.map(n => [-1, n])], '>=', -2); cost(e, 10);
      }
    }
    const objS = bo.feasOnly ? '+ 0 x0_1Y' : [...obj].filter(([, c]) => c).map(([n, c]) => `${c < 0 ? '-' : '+'} ${Math.abs(c)} ${n}`).join(' ');
    const lp = `Minimize\n obj: ${objS}\nSubject To\n${cons.join('\n')}\nBounds\n${bounds.join('\n')}\nBinary\n ${bins.join(' ')}\nEnd\n`;
    return { lp, ctx };
  }

  /* HiGHS örneği (await Highs()) ile çöz; days döndür. */
  function solveMip(highs, cfg, opts) {
    opts = opts || {};
    const { lp, ctx } = buildLP(cfg, { feasOnly: !!opts.feasOnly });
    const res = highs.solve(lp, { output_flag: false, time_limit: opts.timeLimit || 60, mip_rel_gap: opts.gap == null ? 0.01 : opts.gap, threads: 1 });
    if (!res.Columns || !/Optimal|Time|Iteration|Feasible/i.test(res.Status || '') || (res.Columns && !Object.keys(res.Columns).length)) return { status: res.Status, days: null };
    const days = [];
    for (let d = 1; d <= ctx.N; d++) {
      let y = null, s = null;
      for (let p = 0; p < ctx.P; p++) {
        const cy = res.Columns[`x${p}_${d}Y`], cs = res.Columns[`x${p}_${d}S`];
        if (cy && cy.Primal > 0.5) y = cfg.people[p].id;
        if (cs && cs.Primal > 0.5) s = cfg.people[p].id;
      }
      days.push([y, s]);
    }
    if (days.some(x => !x[0] || !x[1])) return { status: res.Status + ' (çözüm okunamadı)', days: null };
    return { status: res.Status, objective: res.ObjectiveValue, days };
  }

  const api = { buildLP, solveMip };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else Nobet.mip = api;
})(typeof self !== 'undefined' ? self : this);
