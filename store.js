/* Soyut giriş + veri katmanı. İki uygulama: Supabase (gerçek) ve Demo (localStorage, sahte veri).
   Arayüz yalnız window.Store çağırır. Veri sunucuda RLS ile korunur; burada sır yok. */
(function () {
  'use strict';
  const cfg = window.NOBET_CONFIG || {};
  const isLocal = ['localhost', '127.0.0.1', ''].includes(location.hostname);
  const useSupabase = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);
  const norm = e => String(e || '').trim().toLowerCase();
  const err = (code, message) => Object.assign(new Error(message || code), { code });

  /* ---------- DEMO ---------- */
  const DEMO_TEAM = [
    { id: 'KİŞİ A', short: 'KİŞİ A', full: 'DENEME KİŞİ A', color: '3EEED1', yb: 5, sv: 0, r2: 3, weekend: [2, 2] },
    { id: 'KİŞİ B', short: 'KİŞİ B', full: 'DENEME KİŞİ B', color: '3333CC', yb: 5, sv: 0, r2: 3, weekend: [2, 2] },
    { id: 'KİŞİ C', short: 'KİŞİ C', full: 'DENEME KİŞİ C', color: 'CC66FF', yb: 6, sv: 0, r2: 6, weekend: [2, 2] },
    { id: 'KİŞİ D', short: 'KİŞİ D', full: 'DENEME KİŞİ D', color: 'FF66CC', yb: 7, sv: 0, r2: 8, weekend: [2, 2] },
    { id: 'KİŞİ E', short: 'KİŞİ E', full: 'DENEME KİŞİ E', color: '66CCFF', yb: 4, sv: 3, r2: 10, weekend: [2, 2] },
    { id: 'KİŞİ F', short: 'KİŞİ F', full: 'DENEME KİŞİ F', color: 'FF99CC', yb: 4, sv: 4, r2: 10, weekend: [2, 2] },
    { id: 'KİŞİ G', short: 'KİŞİ G', full: 'DENEME KİŞİ G', color: 'CC99FF', yb: 0, sv: 8, r2: 15, weekend: [2, 3] },
    { id: 'KİŞİ H', short: 'KİŞİ H', full: 'DENEME KİŞİ H', color: '3AB03A', yb: 0, sv: 8, r2: 15, weekend: [2, 3] },
    { id: 'KİŞİ I', short: 'KİŞİ I', full: 'DENEME KİŞİ I', color: 'F4B183', yb: 0, sv: 8, r2: 18, weekend: [3, 3], noPairWith: ['KİŞİ E', 'KİŞİ F'], strictPair: true }
  ];
  const DEMO_CODE = '123456';
  const DEMO_ADMIN = 'demo@example.com';
  const DEMO_MEMBERS = [
    { email: DEMO_ADMIN, role: 'admin', person_id: 'KİŞİ A' },
    { email: 'bas@example.com', role: 'admin', person_id: 'KİŞİ B' },
    { email: 'uye1@example.com', role: 'uye', person_id: 'KİŞİ C' },
    { email: 'uye2@example.com', role: 'uye', person_id: 'KİŞİ E' },
    { email: 'bagsiz@example.com', role: 'uye', person_id: null }
  ];

  function demo() {
    const K = 'nobet-demo:';
    const get = (k, d) => { try { const v = localStorage.getItem(K + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
    const set = (k, v) => localStorage.setItem(K + k, JSON.stringify(v));
    const members = () => get('members', DEMO_MEMBERS);
    const reqs = () => get('reqs', []);
    const meRow = () => members().find(x => x.email === get('session', null));
    const adm = () => { const m = meRow(); return !!m && m.role === 'admin'; };
    const locked = (y, m) => !!get('locks', {})[y + '-' + m];
    const flaky = () => { if (new URLSearchParams(location.search).get('fail') === '1') throw err('network', 'Sunucuya ulaşılamadı (demo hata)'); };
    return {
      mode: 'demo',
      async init() { const e = get('session', null); return e ? { email: e } : null; },
      async sendCode(email) {
        flaky();
        if (new URLSearchParams(location.search).get('rate') === '1') throw err('rate', 'Çok fazla deneme, biraz sonra tekrar dene (ücretsiz e-posta saatte az sayıda kod gönderir).');
        if (!members().some(m => m.email === norm(email))) throw err('forbidden', 'Bu e-posta için giriş izni yok');
      },
      async verify(email, code) {
        flaky();
        if (String(code).trim() !== DEMO_CODE) throw err('bad_code', 'Kod hatalı ya da süresi geçmiş');
        set('session', norm(email)); return { email: norm(email) };
      },
      async signOut() { localStorage.removeItem(K + 'session'); },
      async me() {
        const m = meRow();
        if (!m) { localStorage.removeItem(K + 'session'); throw err('forbidden', 'İzin yok'); }
        return { email: m.email, isAdmin: m.role === 'admin', personId: m.person_id || null };
      },
      async getTeam() { flaky(); return get('team', null) || DEMO_TEAM; },
      async saveTeam(p) { flaky(); set('team', p); },
      async getMonth(y, m) { flaky(); return get('month:' + y + '-' + m, null); },
      async saveMonth(y, m, d) { flaky(); set('month:' + y + '-' + m, d); },
      async listLists() { return get('lists', []).map(l => ({ id: l.id, name: l.name, year: l.year, month: l.month, created_at: l.created_at })); },
      async saveList(name, y, m, data) {
        flaky(); const a = get('lists', []);
        a.unshift({ id: 'l' + Date.now(), name, year: y, month: m, data, created_at: new Date().toISOString() }); set('lists', a);
      },
      async getList(id) { const l = get('lists', []).find(x => x.id === id); if (!l) throw err('missing', 'Liste bulunamadı'); return l.data; },
      async deleteList(id) { set('lists', get('lists', []).filter(x => x.id !== id)); },
      async listMembers() { return members(); },
      async addMember(email, personId) {
        if (!adm()) throw err('rls', 'Yetki yok');
        const e = norm(email); const a = members();
        if (a.some(m => m.email === e)) return; a.push({ email: e, role: 'uye', person_id: personId || null }); set('members', a);
      },
      async setMemberPerson(email, personId) {
        if (!adm()) throw err('rls', 'Yetki yok');
        set('members', members().map(m => m.email === norm(email) ? Object.assign({}, m, { person_id: personId || null }) : m));
      },
      /* istekler: sunucu tetikleyicilerinin birebir benzetimi */
      async listRequests(y, m) {
        const me = get('session', null);
        return reqs().filter(r => r.year === y && r.month === m && (adm() || r.email === me));
      },
      async addRequest(y, m, day, extra) {
        const me = meRow(); if (!me) throw err('rls', 'Yetki yok');
        if (!me.person_id) throw err('unlinked', 'Hesabın bir kişiye bağlı değil, yöneticiye söyle');
        const nd = new Date(y, m, 0).getDate();
        if (!Number.isInteger(day) || day < 1 || day > nd) throw err('day', 'Bu ayda ' + nd + ' gün var');
        if (me.role !== 'admin' && locked(y, m)) throw err('locked', 'Bu ay isteklere kapalı');
        const a = reqs(); extra = extra || {};
        if (a.some(r => r.year === y && r.month === m && r.email === me.email && r.day === day)) throw err('dup', 'Bu gün için zaten istek var');
        if (extra.note && extra.note.length > 200) throw err('note', 'Not en çok 200 karakter');
        const hasK = a.some(r => r.year === y && r.month === m && r.email === me.email && r.kind === 'kesin');
        a.push({ id: 'r' + Date.now() + Math.random().toString(36).slice(2, 6), year: y, month: m, day, email: me.email, person_id: me.person_id,
          kind: hasK ? 'ekstra' : 'kesin', category: hasK ? (extra.category || null) : null, note: hasK ? (extra.note || null) : null,
          exception: false, admin_decision: null, admin_reason: null, status: hasK ? 'sari' : 'kirmizi', reason: null, auto: false,
          decided_by: null, decided_at: null, created_at: new Date().toISOString() });
        set('reqs', a);
      },
      async deleteRequest(id) {
        const me = meRow(); let a = reqs(); const r = a.find(x => x.id === id);
        if (!r) return;
        if (me.role !== 'admin') {
          if (r.email !== me.email || r.admin_decision) throw err('rls', 'Bu isteği silemezsin');
          if (locked(r.year, r.month)) throw err('locked', 'Bu ay isteklere kapalı');
        }
        a = a.filter(x => x.id !== id);
        if (r.kind === 'kesin') {
          const nx = a.filter(x => x.year === r.year && x.month === r.month && x.email === r.email && x.kind === 'ekstra' && !x.admin_decision).sort((p, q) => p.created_at < q.created_at ? -1 : 1)[0];
          if (nx) { nx.kind = 'kesin'; nx.status = 'kirmizi'; nx.category = null; nx.note = null; }
        }
        set('reqs', a);
      },
      /* yönetici kararı: {admin_decision:'onay'|'ret'|null, admin_reason, exception} */
      async decideRequest(id, d) {
        if (!adm()) throw err('rls', 'Yetki yok');
        const a = reqs(), r = a.find(x => x.id === id); if (!r) throw err('rls', 'İstek yok');
        const dec = d.admin_decision || null, reason = (d.admin_reason || '').trim();
        if (dec === 'ret' && !reason) throw err('reason', 'Ret için kısa gerekçe yazmak zorunlu');
        if (reason.length > 300) throw err('reason', 'Gerekçe en çok 300 karakter');
        const oldEx = r.exception; let ex = !!d.exception;
        if (dec !== 'onay') ex = false;
        r.admin_decision = dec; r.admin_reason = dec === 'ret' ? reason : null; r.exception = ex;
        let act;
        if (dec === 'ret') { r.status = 'reddedildi'; r.reason = reason; r.auto = false; act = 'ret'; }
        else if (dec === 'onay') { r.status = 'kirmizi'; r.reason = null; r.auto = false; act = ex ? 'istisna' : 'onay'; }
        else { r.status = r.kind === 'kesin' ? 'kirmizi' : 'sari'; r.reason = null; r.auto = false; act = oldEx ? 'istisna_kaldir' : 'beklemeye_al'; }
        r.decided_by = get('session', null); r.decided_at = new Date().toISOString();
        set('reqs', a);
        const au = get('audit', []); au.push({ id: au.length + 1, request_id: id, year: r.year, month: r.month, person_id: r.person_id, day: r.day, at: r.decided_at, by_email: r.decided_by, action: act, detail: r.admin_reason }); set('audit', au);
      },
      /* çözücü sonucu (otomatik ret gerekçesi dahil) */
      async saveResolution(id, d) {
        if (!adm()) throw err('rls', 'Yetki yok');
        const a = reqs(), r = a.find(x => x.id === id); if (!r) return;
        if (!['kirmizi', 'sari', 'reddedildi'].includes(d.status)) throw err('rls', 'Geçersiz durum');
        r.status = d.status; r.reason = d.reason || null; r.auto = !!d.auto; set('reqs', a);
      },
      async listAudit(y, m) { if (!adm()) throw err('rls', 'Yetki yok'); return get('audit', []).filter(x => x.year === y && x.month === m); },
      /* özel gün geçmişi (yalnız yönetici) */
      async listSpecial() { if (!adm()) throw err('rls', 'Yetki yok'); return get('special', []); },
      async addSpecial(rows) {
        if (!adm()) throw err('rls', 'Yetki yok');
        const a = get('special', []);
        rows.forEach(r => { const i = a.findIndex(x => x.date === r.date && x.unit === r.unit); const rec = Object.assign({ id: 's' + Date.now() + Math.random().toString(36).slice(2, 6), src: 'elle' }, r); if (i >= 0) a[i] = Object.assign(a[i], r); else a.push(rec); });
        set('special', a);
      },
      async deleteSpecial(id) { if (!adm()) throw err('rls', 'Yetki yok'); set('special', get('special', []).filter(x => x.id !== id)); },
      async replaceSpecialMonth(y, m, rows) {
        if (!adm()) throw err('rls', 'Yetki yok');
        const pre = y + '-' + String(m).padStart(2, '0') + '-';
        const a = get('special', []).filter(x => !(x.src === 'liste' && x.date.startsWith(pre)));
        rows.forEach(r => { const i = a.findIndex(x => x.date === r.date && x.unit === r.unit); if (i >= 0) a.splice(i, 1); a.push(Object.assign({ id: 's' + Date.now() + Math.random().toString(36).slice(2, 6), src: 'liste' }, r)); });
        set('special', a);
      },
      async getLock(y, m) { return locked(y, m); },
      async setLock(y, m, v) { if (!adm()) throw err('rls', 'Yetki yok'); const l = get('locks', {}); l[y + '-' + m] = !!v; set('locks', l); },
      async removeMember(email) {
        const e = norm(email); const me = get('session', null);
        if (!adm()) throw err('rls', 'Yetki yok');
        if (e === me) throw err('self', 'Kendini silemezsin'); set('members', members().filter(m => m.email !== e));
      }
    };
  }

  /* ---------- SUPABASE ---------- */
  function supa() {
    const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY,
      { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    const ok = r => { if (r.error) throw err(r.error.code || 'db', r.error.message); return r.data; };
    return {
      mode: 'supabase',
      async init() { const { data } = await sb.auth.getSession(); return data.session ? { email: norm(data.session.user.email) } : null; },
      async sendCode(email) {
        const { error } = await sb.auth.signInWithOtp({ email: norm(email), options: { shouldCreateUser: true } });
        if (error) {
          if (error.status === 429 || /rate.?limit|too many|seconds/i.test((error.code || '') + ' ' + (error.message || ''))) throw err('rate', 'Çok fazla deneme, biraz sonra tekrar dene (ücretsiz e-posta saatte az sayıda kod gönderir).');
          throw err('forbidden', 'Kod gönderilemedi (e-posta izinli olmayabilir)');
        }
      },
      async verify(email, code) {
        const { data, error } = await sb.auth.verifyOtp({ email: norm(email), token: String(code).trim(), type: 'email' });
        if (error || !data.session) throw err('bad_code', 'Kod hatalı ya da süresi geçmiş');
        return { email: norm(data.session.user.email) };
      },
      async signOut() { await sb.auth.signOut(); },
      async me() {
        const { data: s } = await sb.auth.getUser(); const e = norm(s.user && s.user.email);
        const { data, error } = await sb.from('allowed_emails').select('email,role,person_id').eq('email', e).maybeSingle();
        if (error) throw err('db', error.message);
        if (!data) { await sb.auth.signOut(); throw err('forbidden', 'İzin yok'); }
        return { email: data.email, isAdmin: data.role === 'admin', personId: data.person_id || null };
      },
      async getTeam() {
        const u = ok(await sb.from('team').select('people').eq('id', 1).maybeSingle());
        if (u) return u.people;
        const d = ok(await sb.from('default_team').select('people').eq('id', 1).maybeSingle());
        return d ? d.people : [];
      },
      async saveTeam(people) { ok(await sb.from('team').upsert({ id: 1, people })); },
      async getMonth(y, m) { const r = ok(await sb.from('month_settings').select('data').eq('year', y).eq('month', m).maybeSingle()); return r ? r.data : null; },
      async saveMonth(y, m, data) { ok(await sb.from('month_settings').upsert({ year: y, month: m, data })); },
      async listLists() { return ok(await sb.from('saved_lists').select('id,name,year,month,created_at').order('created_at', { ascending: false }).limit(100)); },
      async saveList(name, y, m, data) { ok(await sb.from('saved_lists').insert({ name, year: y, month: m, data })); },
      async getList(id) { return ok(await sb.from('saved_lists').select('data').eq('id', id).single()).data; },
      async deleteList(id) { ok(await sb.from('saved_lists').delete().eq('id', id)); },
      async listMembers() { return ok(await sb.from('allowed_emails').select('email,role,person_id').order('created_at')); },
      async addMember(email, personId) { ok(await sb.from('allowed_emails').insert({ email: norm(email), person_id: personId || null })); },
      async setMemberPerson(email, personId) { ok(await sb.from('allowed_emails').update({ person_id: personId || null }).eq('email', norm(email))); },
      async listRequests(y, m) { return ok(await sb.from('requests').select('*').eq('year', y).eq('month', m).order('created_at')); },
      async addRequest(y, m, day, extra) { extra = extra || {}; ok(await sb.from('requests').insert({ year: y, month: m, day, category: extra.category || null, note: extra.note || null })); },
      async deleteRequest(id) { ok(await sb.from('requests').delete().eq('id', id)); },
      async decideRequest(id, d) {
        const dec = d.admin_decision || null, reason = (d.admin_reason || '').trim();
        if (dec === 'ret' && !reason) throw err('reason', 'Ret için kısa gerekçe yazmak zorunlu');
        ok(await sb.from('requests').update({ admin_decision: dec, admin_reason: dec === 'ret' ? reason : null, exception: dec === 'onay' && !!d.exception }).eq('id', id));
      },
      async saveResolution(id, d) { ok(await sb.from('requests').update({ status: d.status, reason: d.reason || null, auto: !!d.auto }).eq('id', id)); },
      async listAudit(y, m) { return ok(await sb.from('request_audit').select('*').eq('year', y).eq('month', m).order('at')); },
      async listSpecial() { return ok(await sb.from('special_history').select('id,person_id,date,kind,unit,src').order('date', { ascending: false })); },
      async addSpecial(rows) { ok(await sb.from('special_history').upsert(rows.map(r => ({ person_id: r.person_id, date: r.date, kind: r.kind, unit: r.unit, src: 'elle' })), { onConflict: 'date,unit' })); },
      async deleteSpecial(id) { ok(await sb.from('special_history').delete().eq('id', id)); },
      async replaceSpecialMonth(y, m, rows) {
        const pre = y + '-' + String(m).padStart(2, '0');
        const first = pre + '-01', last = pre + '-' + String(new Date(y, m, 0).getDate()).padStart(2, '0');
        ok(await sb.from('special_history').delete().eq('src', 'liste').gte('date', first).lte('date', last));
        if (rows.length) ok(await sb.from('special_history').upsert(rows.map(r => ({ person_id: r.person_id, date: r.date, kind: r.kind, unit: r.unit, src: 'liste' })), { onConflict: 'date,unit' }));
      },
      async getLock(y, m) { const r = ok(await sb.from('month_locks').select('locked').eq('year', y).eq('month', m).maybeSingle()); return !!(r && r.locked); },
      async setLock(y, m, v) { ok(await sb.from('month_locks').upsert({ year: y, month: m, locked: !!v })); },
      async removeMember(email) { ok(await sb.from('allowed_emails').delete().eq('email', norm(email))); }
    };
  }

  if (useSupabase) window.Store = supa();
  else if (isLocal) window.Store = demo();
  else window.Store = null; // yapılandırılmamış canlı sitede hiçbir şey çalışmaz
})();
