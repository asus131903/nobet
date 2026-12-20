/* Çözücü işçisi (HiGHS WASM): önce istek çözümleme (kıdem/istisna/çakışma), sonra MIP. Tek seferlik senkron. */
importScripts('solver.js', 'mip.js', 'requests.js', 'lib/highs.js');
onmessage = async function (e) {
  const d = e.data;
  try {
    const highs = await (self.Highs || self.Module)({ locateFile: f => 'lib/' + f });
    const N = self.Nobet;
    let res = null, cfg = d.cfg;
    if (d.requests && d.requests.length) {
      // temel kontrol: istek olmadan bile çözülemiyorsa gerekçeler yanıltıcı olur
      const base = N.mip.solveMip(highs, Object.assign({}, cfg, { forbid: d.manualForbid || {} }), { feasOnly: true, timeLimit: d.feasTime || 8, gap: 1 });
      if (!base.days && /infeasible/i.test(base.status || '')) throw new Error('İstekler hariç temel ayarlar bile çözülemiyor (sayılar, Perşembesiz kişi, elle yasak günler, sabit günler). Önce onları düzelt.');
      res = N.requests.resolve(cfg, d.requests, { highs, feasTime: d.feasTime || 6, keepKesin: true });
      cfg = Object.assign({}, cfg, { forbid: res.forbid });
    }
    if (d.mode === 'resolve') { postMessage({ type: 'done', decisions: res ? res.decisions : {}, forbid: res ? res.forbid : null }); return; }
    const r = N.mip.solveMip(highs, cfg, { timeLimit: d.timeLimit, gap: 0 });
    postMessage({ type: 'done', status: r.status, objective: r.objective, days: r.days, decisions: res ? res.decisions : {}, forbid: res ? res.forbid : null });
  } catch (er) {
    postMessage({ type: 'error', message: String((er && er.message) || er) });
  }
};
