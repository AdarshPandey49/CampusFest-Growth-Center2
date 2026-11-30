{
'use strict';
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => n == null || isNaN(n) ? '—' : Math.round(n).toLocaleString('en-IN');
const inr = n => n == null || isNaN(n) ? '—' : (n < 0 ? '−₹' : '₹') + Math.abs(Math.round(n)).toLocaleString('en-IN');
const pc = x => x == null || isNaN(x) ? '—' : (x * 100).toFixed(1) + '%';
const today = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];
const VERDICT = { 'SCALE': ['good', '▲'], 'SCALE + FIX': ['good', '▲'], 'MAINTAIN': ['neutral', '●'], 'CHANGE': ['warn', '◆'], 'CUT': ['crit', '▼'], 'INSUFFICIENT DATA': ['neutral', '?'] };

let RAW, BASE, T, M, PLAN, sourceLabel = 'Original dataset (as supplied)';
let ST = { ops: [], mgmt: {}, settings: {}, tasks: [], log: [], plan: null, seeded: false };
let asOf = null, view = 'overview', sync = { mode: 'local', doc: null, writing: false, pending: false, note: '' };
const LS = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
const App = window.App = { tools: {}, ai: { sample: null, gemini: null, server: null } };

// ---------------- persistence ----------------
function save(what) {
  if (what) logAct(what);
  LS.set('gc_state', ST);
  if (sync.mode === 'shared') queueWrite();
  recompute();
}
function logAct(text) { ST.log.unshift({ at: today(), text }); ST.log = ST.log.slice(0, 200); }
async function queueWrite() {
  if (sync.writing) { sync.pending = true; return; }
  sync.writing = true; setSync('saving…');
  try { await sync.doc.set(JSON.parse(JSON.stringify(ST))); setSync('saved · shared'); }
  catch (e) { setSync(e && e.code === 'invalid_argument' ? 'read-only · saved in this browser' : 'save failed · kept in this browser'); if (e && e.code === 'invalid_argument') sync.mode = 'local'; }
  sync.writing = false; if (sync.pending) { sync.pending = false; queueWrite(); }
}
function setSync(t) { sync.note = t; const el = $('#sync'); if (el) el.textContent = (sync.mode === 'shared' ? '● ' : '○ ') + t; }
async function initShared() {
  if (!window.claude || !window.claude.use) { setSync('local · this browser only'); return; }
  const db = await window.claude.use('db').catch(() => null);
  if (!db) { setSync('local · this browser only'); return; }
  sync.doc = db.doc('app/state'); sync.mode = 'shared'; setSync('connecting…');
  const timer = setTimeout(() => setSync('shared store not reachable yet · using this browser'), 10000);
  sync.doc.onSnapshot(snap => {
    if (!snap.metadata.fromCache) clearTimeout(timer);
    if (snap.metadata.hasPendingWrites) return;
    if (snap.exists) { const d = snap.data(); ST = Object.assign({ ops: [], mgmt: {}, settings: {}, tasks: [], log: [], plan: null }, JSON.parse(JSON.stringify(d))); LS.set('gc_state', ST); recompute(); setSync('saved · shared'); }
    else setSync('shared · nothing saved yet');
  }, e => { clearTimeout(timer); sync.mode = 'local'; setSync('local · ' + (e && e.code || 'unavailable')); });
}

// ---------------- data ----------------
function seedState() {
  if (ST.seeded) return;
  const S14 = Engine.compute(BASE, '2025-03-14', {}); const named = S14.campaigns.filter(c => c.campaign_id);
  const sp = named.reduce((a, c) => a + c.spend, 0), rg = named.reduce((a, c) => a + c.regs, 0);
  const tgt = BASE.targets.slice(-1)[0] || {};
  for (const c of named) ST.mgmt[c.campaign_id] = Object.assign({ status: 'active', plan_budget_inr: Math.round(c.spend / sp * (tgt.marketing_budget_inr || 0) / 1000) * 1000,
    target_regs: Math.round(c.regs / rg * (tgt.registration_goal || 0) / 10) * 10, target_visitors: Math.round(c.regs / rg * (tgt.unique_external_visitors_goal || 0) / 10) * 10,
    notes: 'Plan v1 (ASSUMPTION): revised targets split by share of spend/regs up to 14 Mar' }, ST.mgmt[c.campaign_id] || {});
  const t = (id, title, cid, owner, due, status, prio, src) => ({ id, title, campaign_id: cid, owner_name: owner, due_date: due, status, priority: prio, source: src || 'manual', created_at: '2025-03-15 10:00:00', notes: '' });
  ST.tasks = ST.tasks.length ? ST.tasks : [
    t('T001', 'Sign 10 more college clubs for group registration links', 'C04', 'Meera Iyer', '2025-03-25', 'doing', 'high'),
    t('T002', 'Pause Paid Social prospecting ad sets with cost/reg > 1.5x blended; keep retargeting', 'C02', 'Arjun Verma', '2025-03-20', 'todo', 'high'),
    t('T003', 'Launch squad referral reward, paid only on friend check-in', 'C05', 'Dev Malhotra', '2025-03-22', 'todo', 'high'),
    t('T004', 'WhatsApp reminder sequence D-7 / D-1 / D-0 for confirmed registrants (10% holdout)', null, 'Dev Malhotra', '2025-04-05', 'todo', 'high'),
    t('T005', 'Move creators from flat fee to per-attendee codes', 'C03', 'Nisha Rao', '2025-03-28', 'todo', 'medium'),
    t('T006', 'Ambassador leaderboard; replace bottom quartile', 'C01', 'Meera Iyer', '2025-03-30', 'todo', 'medium'),
    t('T007', 'Community groups: max 1 message/week; honour opt-outs', 'C07', 'Nisha Rao', '2025-03-18', 'done', 'low'),
    t('T008', 'Publish FAQ page from top submitted event questions (SEO)', 'C06', 'Arjun Verma', '2025-03-21', 'doing', 'medium')];
  ST.seeded = true;
}
function recompute() {
  T = Engine.applyOps(BASE, ST.ops);
  const ev = T.event[0] || {}; const lo = String(ev.history_start || '2025-01-15').slice(0, 10), hi = String(ev.history_end || '2025-04-20').slice(0, 10);
  if (!asOf || asOf < lo || asOf > hi) asOf = hi;
  const inp = $('#asof'); if (inp) { inp.min = lo; inp.max = hi; inp.value = asOf; }
  M = Engine.compute(T, asOf, { mgmt: ST.mgmt, settings: ST.settings });
  render();
}
const cname = id => (T.campaigns.find(c => c.campaign_id === id) || {}).campaign_name || (id ? id : 'All / none');
const findCampaign = q => { if (!q) return null; const s = String(q).toLowerCase(); return T.campaigns.find(c => c.campaign_id.toLowerCase() === s) || T.campaigns.find(c => c.campaign_name.toLowerCase() === s) || T.campaigns.find(c => c.campaign_name.toLowerCase().includes(s) || s.includes(c.campaign_name.toLowerCase())) || null; };
const owners = () => [...new Set(T.campaigns.map(c => c.owner_name).concat(ST.tasks.map(t => t.owner_name)).filter(Boolean))].sort();

// ---------------- charts ----------------
function lineChart(host, { labels, series, ref, fmt = num, height = 280 }) {
  host.innerHTML = '<svg role="img"></svg><div class="tip" hidden></div>'; host.style.height = height + 'px';
  const svg = $('svg', host), tip = $('.tip', host);
  const draw = () => {
    const W = host.clientWidth, H = host.clientHeight, L = 56, R = 16, Tp = 14, B = 30; if (!W) return;
    const all = series.flatMap(s => s.values).concat(ref ? [ref.value] : []).filter(v => v != null);
    const max = Math.max(1, ...all) * 1.08, n = labels.length;
    const x = i => L + (n <= 1 ? 0 : i * (W - L - R) / (n - 1)), y = v => Tp + (H - Tp - B) * (1 - v / max);
    const ticks = [0, .25, .5, .75, 1].map(f => f * max);
    let h = ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" class="ax" text-anchor="end">${esc(fmt(v))}</text>`).join('');
    const step = Math.max(1, Math.ceil(n / (W < 520 ? 4 : 8)));
    h += labels.map((l, i) => i % step ? '' : `<text x="${x(i)}" y="${H - 8}" class="ax" text-anchor="middle">${esc(l.slice(5))}</text>`).join('');
    if (ref) h += `<line x1="${L}" x2="${W - R}" y1="${y(ref.value)}" y2="${y(ref.value)}" class="ref"/><text x="${W - R}" y="${y(ref.value) - 6}" class="ax refl" text-anchor="end">${esc(ref.label)}</text>`;
    h += series.map(s => `<polyline fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" points="${s.values.map((v, i) => v == null ? '' : x(i) + ',' + y(v)).join(' ')}"/>`).join('');
    h += `<line class="cross" y1="${Tp}" y2="${H - B}" x1="-10" x2="-10"/><rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent" class="hit"/>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = h;
    const hit = $('.hit', svg), cross = $('.cross', svg);
    hit.onmousemove = e => { const r = svg.getBoundingClientRect(); const i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left - L) / ((W - L - R) / Math.max(1, n - 1)))));
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); tip.hidden = false;
      tip.innerHTML = `<b>${esc(labels[i])}</b>` + series.map(s => `<div><i style="background:${s.color}"></i>${esc(s.name)} <span>${esc(fmt(s.values[i]))}</span></div>`).join('');
      tip.style.left = Math.min(W - 190, x(i) + 10) + 'px'; tip.style.top = '8px'; };
    hit.onmouseleave = () => { tip.hidden = true; cross.setAttribute('x1', -10); cross.setAttribute('x2', -10); };
  };
  if (host._ro) host._ro.disconnect(); host._ro = new ResizeObserver(draw); host._ro.observe(host); draw();
}
const legend = series => `<div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;
const badge = v => { const [k, ic] = VERDICT[v] || ['neutral', '●']; return `<span class="badge ${k}">${ic} ${esc(v)}</span>`; };
const meter = (f, cls = '') => `<div class="meter ${cls}"><b style="width:${Math.max(0, Math.min(100, (f || 0) * 100))}%"></b></div>`;

// ---------------- views ----------------
function render() {
  if (!M) return;
  $('#phase').textContent = `${M.phase} · targets: ${M.target.target_version || 'none'}${M.target_meta.not_yet_effective ? ' (not yet effective — showing first plan)' : ''}`;
  $('#datasrc').textContent = sourceLabel + (ST.ops.length ? ` · ${ST.ops.length} edit${ST.ops.length > 1 ? 's' : ''} applied` : '');
  $$('nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + view));
  const fn = { overview: vOverview, diagnose: vDiagnose, decide: vDecide, manage: vManage, data: vData, plan: vPlan }[view] || vOverview;
  const main = $('#main'); const sy = window.scrollY; fn(main); window.scrollTo(0, sy);
}
function headline() {
  const g = M.goals, t = M.totals;
  if (M.phase === 'pre-event') { const p = g.visitors.projected, G = g.visitors.goal;
    return p >= G ? `On track: projecting ${num(p)} verified visitors against a ${num(G)} goal` : `Off track: projecting ${num(p)} verified visitors, ${num(G - p)} short of the ${num(G)} goal`; }
  return `${num(t.visitors)} verified external visitors — ${pc(g.visitors.pct)} of the ${num(g.visitors.goal)} goal; registrations ${num(t.regs)} of ${num(g.registrations.goal)}`;
}
function vOverview(el) {
  const g = M.goals, t = M.totals, p = M.pacing;
  const card = (label, a, G, sub, proj, cls) => `<div class="kpi"><div class="kl">${label}</div><div class="kv">${a}</div><div class="ks">${G}</div>${meter(cls.f, cls.c)}<div class="kp">${proj}</div><div class="ks">${sub}</div></div>`;
  const vc = g.visitors.pct >= 1 ? 'okm' : g.visitors.pct >= .9 ? 'warnm' : 'critm';
  el.innerHTML = `<section class="band"><h1>${esc(headline())}</h1>
  <p class="lede">As of ${esc(asOf)} (end of day IST). ${esc(M.pacing.projected_visitors_basis)}.</p>
  <div class="kpis">
    ${card('Verified external visitors', num(t.visitors), `goal ${num(g.visitors.goal)} · ${pc(g.visitors.pct)}`, `${num(t.registered_visitors)} registered + ${num(t.walkin_visitors)} walk-in`, `${M.phase === 'pre-event' ? 'Projected' : 'Final'}: <b>${num(g.visitors.projected)}</b>`, { f: g.visitors.pct, c: vc })}
    ${card('Registered people', num(t.regs), `goal ${num(g.registrations.goal)} · ${pc(g.registrations.pct)}`, `${num(p.regs_last_14d)} in last 14 days · ${p.reg_rate_per_day_14d}/day${p.required_reg_rate_per_day != null ? ` (need ${p.required_reg_rate_per_day}/day)` : ''}`, `At event: <b>${num(g.registrations.projected)}</b>`, { f: g.registrations.pct, c: g.registrations.pct >= 1 ? 'okm' : 'warnm' })}
    ${card('Identified external people', num(t.people), `goal ${num(g.identified_people.goal)} · ${pc(g.identified_people.pct)}`, `${num(p.people_last_14d)} new in last 14 days`, `People→registration <b>${pc(t.reg_rate)}</b>`, { f: g.identified_people.pct, c: g.identified_people.pct >= 1 ? 'okm' : 'warnm' })}
    ${card('Marketing spend', inr(t.spend), `budget ${inr(g.budget.budget)} · ${pc(g.budget.pct)}`, `${inr(p.spend_last_14d)} in last 14 days`, `Projected: <b>${inr(g.budget.projected)}</b>${g.budget.projected > g.budget.budget ? ' <span class="badge crit">▲ over budget</span>' : ''}`, { f: g.budget.pct, c: g.budget.projected > g.budget.budget ? 'critm' : 'okm' })}
  </div></section>
  <section class="band two"><div><h2>Funnel</h2><p class="note">Grey stages are anonymous platform events (not people). Black stages are distinct identified external people.</p><div id="funnel"></div></div>
  <div><h2>Cumulative registrations vs goal</h2>${legend([{ name: 'Registered people', color: SERIES[0] }, { name: 'Verified visitors', color: SERIES[1] }])}<div class="fig" id="cum"></div></div></section>
  <section class="band"><h2>Campaign scoreboard</h2><p class="note">Visitors are attributed to the registration source campaign, else first-touch campaign; walk-ins are unattributed. Verdicts use the thresholds on the Decide tab.</p><div class="scroll">${scoreTable()}</div></section>`;
  const f = M.funnel, maxv = f[0].value || 1, idMax = f[4].value || 1;
  $('#funnel').innerHTML = f.map((s, i) => { const anon = i < 4; const w = anon ? s.value / maxv : s.value / idMax; const conv = i > 0 && f[i - 1].value ? s.value / f[i - 1].value : null;
    return `<div class="frow ${anon ? 'anon' : ''}"><span class="fl">${esc(s.stage)}</span><span class="fb"><b style="width:${Math.max(1, w * 100)}%"></b></span><span class="fv">${num(s.value)}</span><span class="fc">${i && i !== 4 ? pc(conv) : ''}</span></div>`; }).join('');
  const W = Engine.weekly(T, asOf); let a = 0, b = 0;
  lineChart($('#cum'), { labels: W.weeks, series: [{ name: 'Registered people', color: SERIES[0], values: W.weeks.map(w => a += W.regs[w]) }, { name: 'Verified visitors', color: SERIES[1], values: W.weeks.map(w => b += W.visitors[w]) }], ref: { value: g.registrations.goal || 0, label: 'registration goal ' + num(g.registrations.goal) } });
}
function scoreTable() {
  const rec = new Map(M.recommendations.map(r => [r.campaign_id, r]));
  return `<table class="num"><thead><tr><th class="l">Campaign</th><th class="l">Status</th><th>Spend</th><th>Plan budget</th><th>People</th><th>Regs</th><th>Target regs</th><th>Confirmed</th><th>Visitors</th><th>Cost / confirmed</th><th>Cost / visitor</th><th>Show rate</th><th>Opt-out</th><th class="l">Verdict</th></tr></thead><tbody>${M.campaigns.map(c => `<tr><td class="l"><b>${esc(c.campaign_name)}</b><br><small>${esc(c.owner_name || '')}</small></td><td class="l">${esc(c.status)}</td><td>${inr(c.spend)}</td><td>${c.plan_budget_inr ? inr(c.plan_budget_inr) + `<br><small>${pc(c.budget_used)} used</small>` : '—'}</td><td>${num(c.people)}</td><td>${num(c.regs)}</td><td>${c.target_regs ? num(c.target_regs) + `<br><small>${pc(c.regs / c.target_regs)}</small>` : '—'}</td><td>${num(c.confirmed)}</td><td>${num(c.visitors)}</td><td>${inr(c.cost_per_confirmed)}</td><td>${c.visitors && c.spend ? inr(c.cpv) : '—'}</td><td>${pc(c.show_rate)}</td><td>${pc(c.optout_rate)}</td><td class="l">${c.campaign_id ? badge((rec.get(c.campaign_id) || {}).verdict || '—') : ''}</td></tr>`).join('')}
  <tr class="tot"><td class="l"><b>Total</b></td><td></td><td>${inr(M.totals.spend)}</td><td></td><td>${num(M.totals.people)}</td><td>${num(M.totals.regs)}</td><td></td><td>${num(M.totals.confirmed)}</td><td>${num(M.totals.visitors)}</td><td>${inr(M.totals.cost_per_confirmed)}</td><td>${M.totals.visitors ? inr(M.totals.cpv) : '—'}</td><td>${pc(M.totals.show_rate)}</td><td>${pc(M.totals.optout_rate)}</td><td></td></tr></tbody></table>`;
}
let dMetric = 'regs';
function vDiagnose(el) {
  const named = M.campaigns.filter(c => c.campaign_id); const post = M.totals.visitors > 0;
  const outK = post ? 'visitors' : 'confirmed', sp = named.reduce((a, c) => a + c.spend, 0), out = named.reduce((a, c) => a + c[outK], 0);
  el.innerHTML = `<section class="band"><h1>Where the money goes vs where the ${post ? 'visitors' : 'confirmed registrants'} come from</h1>
  <p class="lede">A campaign whose spend share is far above its ${post ? 'visitor' : 'confirmed'} share is buying expensive results. Blended ${esc(M.blended.cost_metric)}: ${inr(M.blended.cost)}.</p>
  ${legend([{ name: 'Share of spend', color: SERIES[1] }, { name: `Share of ${post ? 'visitors' : 'confirmed'}`, color: SERIES[0] }])}
  <div class="pairs">${named.map(c => `<div class="pair"><span class="pl">${esc(c.campaign_name)}</span><div><div class="pb"><b style="width:${c.spend / sp * 100}%;background:${SERIES[1]}"></b><em>${pc(c.spend / sp)}</em></div><div class="pb"><b style="width:${(c[outK] / out || 0) * 100}%;background:${SERIES[0]}"></b><em>${pc(c[outK] / out)}</em></div></div></div>`).join('')}</div></section>
  <section class="band two"><div><h2>Weakest funnel stage per campaign</h2><p class="note">Stage rate vs the all-campaign rate; the most negative gap is the bottleneck to fix first.</p><div class="scroll"><table class="num"><thead><tr><th class="l">Campaign</th><th class="l">Bottleneck</th><th>Rate</th><th>Blended</th><th>Gap</th></tr></thead><tbody>${M.bottlenecks.map(b => b.weakest_stage ? `<tr><td class="l">${esc(b.campaign_name)}</td><td class="l">${esc(b.weakest_stage.stage)}</td><td>${pc(b.weakest_stage.value)}</td><td>${pc(b.weakest_stage.blended)}</td><td class="${b.weakest_stage.gap < -0.1 ? 'neg' : ''}">${pc(b.weakest_stage.gap)}</td></tr>` : '').join('')}</tbody></table></div></div>
  <div><h2>What is driving change</h2><p class="note">Registrations in the 14 days to ${esc(asOf)} vs the 14 days before.</p><div class="scroll"><table class="num"><thead><tr><th class="l">Campaign</th><th>Last 14d</th><th>Prior 14d</th><th>Change</th></tr></thead><tbody>${M.drivers.map(d => `<tr><td class="l">${esc(d.campaign_name)}</td><td>${num(d.regs_last_14d)}</td><td>${num(d.regs_prior_14d)}</td><td class="${d.change < 0 ? 'neg' : 'pos'}">${d.change > 0 ? '+' : ''}${num(d.change)}</td></tr>`).join('')}</tbody></table></div></div></section>
  <section class="band"><h2>Weekly trend by campaign</h2><div class="row"><label>Metric <select id="dm">${['regs', 'people', 'confirmations', 'cancellations', 'spend', 'visitors', 'optouts', 'clicks'].map(m => `<option ${m === dMetric ? 'selected' : ''}>${m}</option>`).join('')}</select></label></div><div id="dleg"></div><div class="fig" id="trend"></div></section>
  <section class="band"><h2>Data quality & definitions</h2><div class="dq">
   <div><b>De-duplication</b>${Object.entries(M.quality).map(([k, q]) => `<div>${esc(k)}: ${num(q.raw)} rows → ${num(q.rows)} (${num(q.duplicates_removed)} import copies removed)</div>`).join('')}</div>
   <div><b>Check-ins</b><div>${num(M.checkins.admitted_verified_events)} admitted+verified events (${num(M.checkins.manual)} manual)</div><div>${num(M.checkins.denied)} denied, ${num(M.checkins.pending_unverified)} pending/unverified — excluded</div><div>${num(M.checkins.non_external_verified_people_excluded)} internal/staff/test people excluded</div><div>Unique external visitors per day: ${Object.entries(M.daily_unique_visitors).map(([d, v]) => esc(d) + ': ' + num(v)).join(', ') || '—'}</div></div>
   <div><b>Definitions</b><div>Registrations goal = distinct external people with a registration created by the as-of date.</div><div>Status = latest status version effective by the as-of date.</div><div>Spend = net posted debits less credits (credits can be negative).</div><div>Anonymous counts are events, not people; attribution is a source relationship, not causal proof.</div></div></div></section>`;
  $('#dm').onchange = e => { dMetric = e.target.value; render(); };
  const W0 = Engine.weekly(T, asOf); const sers = named.map((c, i) => { const W = Engine.weekly(T, asOf, c.campaign_id); return { name: c.campaign_name, color: SERIES[i % 8], values: W.weeks.map(w => W[dMetric][w]) }; });
  $('#dleg').innerHTML = legend(sers);
  lineChart($('#trend'), { labels: W0.weeks, series: sers, fmt: dMetric === 'spend' ? inr : num });
}
function vDecide(el) {
  const st = M.settings, named = M.campaigns.filter(c => c.campaign_id);
  const groups = ['CUT', 'CHANGE', 'SCALE + FIX', 'SCALE', 'MAINTAIN', 'INSUFFICIENT DATA'];
  const recs = M.recommendations.slice().sort((a, b) => groups.indexOf(a.verdict) - groups.indexOf(b.verdict));
  el.innerHTML = `<section class="band"><h1>Scale, change or stop — ${esc(asOf)}</h1>
  <p class="lede">Basis: ${M.blended.cost_metric === 'cpv' ? 'cost per verified visitor and visitors per registration (event data available)' : 'cost per confirmed registration and confirm rate (pre-event, no attendance yet)'}. Blended cost ${inr(M.blended.cost)}, quality ${pc(M.blended.quality)}.</p>
  <div class="recs">${recs.map(r => `<article class="rec"><header>${badge(r.verdict)}<h3>${esc(r.campaign_name)}</h3><small>${esc(r.owner_name || '')}</small></header><ul>${r.reasons.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p><b>Action:</b> ${esc(r.action)}</p>
   <div class="acts"><button class="btn" data-rtask="${esc(r.campaign_id)}">Create task</button>${r.verdict === 'CUT' ? `<button class="btn ghost" data-rpause="${esc(r.campaign_id)}">Set status: paused</button>` : ''}</div></article>`).join('')}</div></section>
  <section class="band two"><div><h2>Reallocation simulator</h2><p class="note">Uses each campaign's observed unit cost. Receiving side gets a diminishing-returns factor (assumption).</p>
   <form id="sim" class="form"><label>From <select name="from">${named.map((c, i) => `<option value="${esc(c.campaign_id)}" ${i === 1 ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select></label>
   <label>To <select name="to">${named.map((c, i) => `<option value="${esc(c.campaign_id)}" ${i === 3 ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select></label>
   <label>Amount ₹ <input name="amt" type="number" value="20000" step="1000" min="0"></label><label>Diminishing factor <input name="df" type="number" value="0.7" step="0.05" min="0.1" max="1"></label><button class="btn">Simulate</button></form><div id="simout" class="out"></div></div>
  <div><h2>Thresholds in force</h2><p class="note">Change them to test a different risk appetite; every view and the AI analyst use these.</p>
   <form id="th" class="form">${[['scale_cost_ratio', 'Scale if unit cost ≤ x blended'], ['stop_cost_ratio', 'Cut if unit cost ≥ x blended'], ['max_optout_rate', 'Max opt-out rate'], ['max_cancel_rate', 'Max cancellation rate'], ['reg_rate_gap_pp', 'Flag reg-rate gap (pp)'], ['min_regs_for_verdict', 'Min regs for a verdict'], ['show_rate_assumption', 'Show-rate ASSUMPTION (pre-event)'], ['expected_walkins', 'Expected walk-ins ASSUMPTION']].map(([k, l]) => `<label>${l}<input name="${k}" type="number" step="any" value="${esc(st[k])}"></label>`).join('')}<button class="btn">Save thresholds</button> <button class="btn ghost" type="button" id="thr">Reset</button></form></div></section>`;
  $$('[data-rtask]').forEach(b => b.onclick = () => { const r = M.recommendations.find(x => x.campaign_id === b.dataset.rtask);
    addTask({ title: `${r.verdict}: ${cname(r.campaign_id)} — ${r.action}`, campaign_id: r.campaign_id, owner_name: r.owner_name, due_date: Engine.addDays(asOf, 7), priority: r.verdict === 'CUT' ? 'high' : 'medium', source: 'rule', notes: r.reasons.join('; ') }); toast('Task created from recommendation'); });
  $$('[data-rpause]').forEach(b => b.onclick = () => { setMgmt(b.dataset.rpause, { status: 'paused' }, 'rule'); toast('Campaign paused'); });
  $('#sim').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target); const r = simulate({ from: f.get('from'), to: f.get('to'), amount_inr: +f.get('amt'), diminishing_factor: +f.get('df') });
    $('#simout').innerHTML = r.error ? esc(r.error) : `<b>${r.net_change_visitors_est >= 0 ? '+' : ''}${num(r.net_change_visitors_est)}</b> ${esc(r.unit)} (lose ${num(r.lost_from_source)}, gain ${num(r.gained_at_destination)}).<br><small>${esc(r.assumptions.join(' '))}</small>`; };
  $('#th').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target); ST.settings = {}; for (const [k, v] of f) ST.settings[k] = +v; save('Thresholds updated'); toast('Thresholds saved'); };
  $('#thr').onclick = () => { ST.settings = {}; save('Thresholds reset to defaults'); };
}
function simulate({ from, to, amount_inr, diminishing_factor = 0.7, as_of }) {
  const MM = as_of && as_of !== asOf ? Engine.compute(T, as_of, { mgmt: ST.mgmt, settings: ST.settings }) : M;
  const a = MM.campaigns.find(c => c.campaign_id === (findCampaign(from) || {}).campaign_id), b = MM.campaigns.find(c => c.campaign_id === (findCampaign(to) || {}).campaign_id);
  if (!a || !b) return { error: 'Unknown campaign. Use a campaign name or id.' };
  const post = MM.phase === 'post-event', k = post ? 'cpv' : 'cost_per_confirmed';
  if (!a[k] || !b[k]) return { error: `No ${k} available for one of the campaigns at ${MM.asOf}.` };
  if(a.campaign_id === b.campaign_id || !a.campaign_id || !b.campaign_id) return {error:'Choose two different named campaigns'}; if(!Number.isFinite(amount_inr) || amount_inr <= 0 || !Number.isFinite(diminishing_factor) || diminishing_factor <= 0 || diminishing_factor > 1) return {error:'Use a positive amount and diminishing factor in (0, 1]'}; const amt = Math.min(amount_inr, Math.max(0,a.spend)); const lost = amt / a[k], gained = amt / b[k] * diminishing_factor;
  return { as_of: MM.asOf, unit: post ? 'verified visitors (est.)' : 'confirmed registrations (est.)', from: a.campaign_name, to: b.campaign_name, amount_inr: amt,
    source_unit_cost: a[k], destination_unit_cost: b[k], lost_from_source: Math.round(lost), gained_at_destination: Math.round(gained), net_change_visitors_est: Math.round(gained - lost),
    assumptions: [`EVIDENCE: observed ${k} ${inr(a[k])} (${a.campaign_name}) and ${inr(b[k])} (${b.campaign_name}) as of ${MM.asOf}.`, `ASSUMPTION: removing spend loses results at the source's average cost (generous to the source).`, `ASSUMPTION: extra spend at the destination converts at ${diminishing_factor}x its average efficiency (diminishing returns; capacity e.g. number of partner colleges may cap it).`, 'Not causal: attribution is a recorded source relationship.'] };
}
let tf = { status: '', campaign: '', owner: '' }, editTask = null;
function vManage(el) {
  const tasks = ST.tasks.filter(t => (!tf.status || t.status === tf.status) && (!tf.campaign || (t.campaign_id || '') === tf.campaign) && (!tf.owner || t.owner_name === tf.owner));
  const camps = T.campaigns; const opts = (sel) => `<option value="">— none —</option>` + camps.map(c => `<option value="${esc(c.campaign_id)}" ${sel === c.campaign_id ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('');
  const et = editTask ? ST.tasks.find(t => t.id === editTask) || {} : {};
  el.innerHTML = `<section class="band"><h1>Campaigns</h1><p class="lede">Status, plan budget and per-campaign targets are management fields (not in the source data). Edits update every view and the AI analyst.</p>
  <div class="scroll"><table class="num edit"><thead><tr><th class="l">Campaign</th><th class="l">Channel</th><th class="l">Owner</th><th class="l">Status</th><th>Plan budget ₹</th><th>Spend</th><th>Target regs</th><th>Regs</th><th>Target visitors</th><th>Visitors</th><th class="l">Notes</th></tr></thead><tbody>
  ${M.campaigns.filter(c => c.campaign_id).map(c => `<tr data-cid="${esc(c.campaign_id)}"><td class="l"><b>${esc(c.campaign_name)}</b><br><small>${esc(c.campaign_id)}</small></td><td class="l">${esc(c.channel)}</td><td class="l">${esc(c.owner_name)}</td>
   <td class="l"><select data-f="status">${['planned', 'active', 'paused', 'stopped'].map(s => `<option ${s === c.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
   <td><input data-f="plan_budget_inr" type="number" value="${esc(c.plan_budget_inr ?? '')}"></td><td>${inr(c.spend)}</td><td><input data-f="target_regs" type="number" value="${esc(c.target_regs ?? '')}"></td><td>${num(c.regs)}</td><td><input data-f="target_visitors" type="number" value="${esc(c.target_visitors ?? '')}"></td><td>${num(c.visitors)}</td><td class="l"><input data-f="notes" value="${esc(c.notes ?? '')}" class="wide"></td></tr>`).join('')}</tbody></table></div>
  <details class="add"><summary>Add a campaign</summary><form id="nc" class="form"><label>Name<input name="campaign_name" required></label><label>Channel<input name="channel" placeholder="e.g. whatsapp"></label><label>Owner<select name="owner">${owners().map(o => `<option>${esc(o)}</option>`).join('')}</select></label><label>Target audience<input name="target_audience"></label><label>Plan budget ₹<input name="plan_budget_inr" type="number"></label><label>Start<input name="planned_start_at" type="date"></label><label>End<input name="planned_end_at" type="date"></label><button class="btn">Add campaign</button></form></details></section>
  <section class="band two"><div><h2>Tasks <small>(${tasks.length} of ${ST.tasks.length})</small></h2>
   <div class="row"><select id="fs"><option value="">All statuses</option>${['todo', 'doing', 'blocked', 'done'].map(s => `<option ${tf.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select><select id="fc"><option value="">All campaigns</option>${camps.map(c => `<option value="${esc(c.campaign_id)}" ${tf.campaign === c.campaign_id ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select><select id="fo"><option value="">All owners</option>${owners().map(o => `<option ${tf.owner === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>
   <ul class="tasks">${tasks.map(t => { const late = t.status !== 'done' && t.due_date && t.due_date < asOf; return `<li class="${esc(t.status)}"><select data-ts="${esc(t.id)}">${['todo', 'doing', 'blocked', 'done'].map(s => `<option ${s === t.status ? 'selected' : ''}>${s}</option>`).join('')}</select><div><b>${esc(t.title)}</b><small>${esc(t.id)} · ${esc(cname(t.campaign_id))} · ${esc(t.owner_name || 'unassigned')} · due ${esc(t.due_date || '—')}${late ? ' <span class="badge crit">▼ overdue</span>' : ''} · ${esc(t.priority)} · ${esc(t.source)}</small>${t.notes ? `<small class="tn">${esc(t.notes)}</small>` : ''}</div><button class="btn ghost sm" data-te="${esc(t.id)}">Edit</button><button class="btn ghost sm" data-td="${esc(t.id)}" aria-label="Delete task">✕</button></li>`; }).join('') || '<li class="empty">No tasks match these filters.</li>'}</ul></div>
  <div><h2>${editTask ? 'Edit task ' + esc(editTask) : 'New task'}</h2><form id="tform" class="form"><label>Title<input name="title" required value="${esc(et.title || '')}"></label><label>Campaign<select name="campaign_id">${opts(et.campaign_id)}</select></label><label>Owner<select name="owner_name">${owners().map(o => `<option ${o === et.owner_name ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label><label>Due<input name="due_date" type="date" value="${esc(et.due_date || Engine.addDays(asOf, 7))}"></label><label>Priority<select name="priority">${['high', 'medium', 'low'].map(p => `<option ${p === (et.priority || 'medium') ? 'selected' : ''}>${p}</option>`).join('')}</select></label><label>Notes<input name="notes" value="${esc(et.notes || '')}"></label><button class="btn">${editTask ? 'Save task' : 'Add task'}</button>${editTask ? ' <button type="button" class="btn ghost" id="tcancel">Cancel</button>' : ''}</form>
   <h2>Activity log</h2><ul class="log">${ST.log.slice(0, 25).map(l => `<li><small>${esc(l.at)}</small> ${esc(l.text)}</li>`).join('') || '<li class="empty">No changes yet.</li>'}</ul></div></section>`;
  $$('tr[data-cid] [data-f]').forEach(inp => inp.onchange = () => { const cid = inp.closest('tr').dataset.cid, f = inp.dataset.f; let v = inp.value; if (inp.type === 'number') v = v === '' ? null : +v; setMgmt(cid, { [f]: v }, 'manual'); });
  $('#nc').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const n = T.campaigns.length + 1; let id = 'C' + String(n).padStart(2, '0'); while (T.campaigns.some(c => c.campaign_id === id)) id = 'C' + String(+id.slice(1) + 1).padStart(2, '0');
    const owner = f.owner, oid = (T.campaigns.find(c => c.owner_name === owner) || {}).owner_id || null;
    ST.ops.push({ t: 'campaigns', op: 'upsert', id, row: { campaign_name: f.campaign_name, channel: f.channel || 'other', target_audience: f.target_audience, objective: '', owner_name: owner, owner_id: oid, created_at: today(), planned_start_at: f.planned_start_at ? f.planned_start_at + ' 09:00:00' : null, planned_end_at: f.planned_end_at ? f.planned_end_at + ' 20:00:00' : null } });
    ST.mgmt[id] = { status: 'planned', plan_budget_inr: f.plan_budget_inr ? +f.plan_budget_inr : null }; save(`Campaign ${id} "${f.campaign_name}" added`); toast('Campaign added'); };
  $('#fs').onchange = e => { tf.status = e.target.value; render(); }; $('#fc').onchange = e => { tf.campaign = e.target.value; render(); }; $('#fo').onchange = e => { tf.owner = e.target.value; render(); };
  $$('[data-ts]').forEach(s => s.onchange = () => { const t = ST.tasks.find(x => x.id === s.dataset.ts); t.status = s.value; save(`Task ${t.id} → ${s.value}`); });
  $$('[data-td]').forEach(b => b.onclick = () => { const i = ST.tasks.findIndex(x => x.id === b.dataset.td); const [t] = ST.tasks.splice(i, 1); save(`Task ${t.id} deleted`); toast('Task deleted', () => { ST.tasks.splice(i, 0, t); save(`Task ${t.id} restored`); }); });
  $$('[data-te]').forEach(b => b.onclick = () => { editTask = b.dataset.te; render(); $('#tform').scrollIntoView({ block: 'center' }); });
  if ($('#tcancel')) $('#tcancel').onclick = () => { editTask = null; render(); };
  $('#tform').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); f.campaign_id = f.campaign_id || null;
    if (editTask) { Object.assign(ST.tasks.find(t => t.id === editTask), f); save(`Task ${editTask} edited`); editTask = null; } else addTask(Object.assign(f, { source: 'manual' })); };
}
function addTask(t) { const n = ST.tasks.reduce((a, x) => Math.max(a, +String(x.id).replace(/\D/g, '') || 0), 0) + 1; const id = 'T' + String(n).padStart(3, '0');
  ST.tasks.unshift(Object.assign({ id, status: 'todo', priority: 'medium', source: 'manual', created_at: today(), notes: '' }, t, { id })); save(`Task ${id} created (${t.source || 'manual'}): ${t.title}`); return id; }
function setMgmt(cid, patch, src) { ST.mgmt[cid] = Object.assign({}, ST.mgmt[cid] || {}, patch); save(`${cname(cid)}: ${Object.entries(patch).map(([k, v]) => k + ' = ' + v).join(', ')} (${src})`); }

let dt = 'daily', dq = '', dpage = 0, drow = null;
function vData(el) {
  const key = Engine.ID[dt]; const opsFor = new Map(ST.ops.filter(o => o.t === dt).map(o => [String(o.id), o.op]));
  const rows = T[dt].filter(r => !dq || Object.values(r).some(v => String(v ?? '').toLowerCase().includes(dq.toLowerCase())));
  const cols = T[dt][0] ? Object.keys(T[dt][0]) : (RAW[dt] && RAW[dt].cols) || [key];
  const page = rows.slice(dpage * 25, dpage * 25 + 25); const editing = drow === '__new' ? {} : drow != null ? T[dt].find(r => String(r[key]) === drow) : null;
  el.innerHTML = `<section class="band"><h1>Source data — edit, add, import</h1><p class="lede">${esc(sourceLabel)}. Edits are stored as a change log on top of the source (${ST.ops.length} so far) so the original stays available. Every change re-computes all analytics and the AI analyst's answers.</p>
  <div class="row"><label>Table <select id="dtab">${Engine.TABLES.map(t => `<option ${t === dt ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label>Search <input id="dq" value="${esc(dq)}" placeholder="any value"></label><button class="btn" id="dadd">Add row</button>
  <label class="btn ghost file">Import changed .xlsx<input type="file" id="dimp" accept=".xlsx,.xls"></label><button class="btn ghost" id="drev" ${ST.ops.length ? '' : 'disabled'}>Revert all edits</button><button class="btn ghost" id="dorig">Use original dataset</button><button class="btn ghost" id="dexp">Export state</button></div>
  ${editing ? `<form id="dform" class="form grid">${cols.map(c => `<label>${esc(c)}<input name="${esc(c)}" value="${esc(editing[c] ?? '')}" ${c === key && drow !== '__new' ? 'readonly' : ''}></label>`).join('')}<div><button class="btn">${drow === '__new' ? 'Add row' : 'Save row'}</button> <button type="button" class="btn ghost" id="dcan">Cancel</button>${drow !== '__new' ? ' <button type="button" class="btn ghost" id="ddel">Delete row</button>' : ''}</div></form>` : ''}
  <p class="note">${num(rows.length)} rows (de-duplicated) · showing ${num(dpage * 25 + 1)}–${num(dpage * 25 + page.length)} <button class="btn ghost sm" id="dprev" ${dpage ? '' : 'disabled'}>‹ Prev</button><button class="btn ghost sm" id="dnext" ${(dpage + 1) * 25 < rows.length ? '' : 'disabled'}>Next ›</button></p>
  <div class="scroll"><table class="data"><thead><tr><th></th>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${page.map(r => `<tr class="${opsFor.has(String(r[key])) ? 'edited' : ''}"><td><button class="btn ghost sm" data-dr="${esc(r[key])}">Edit</button></td>${cols.map(c => `<td>${esc(r[c] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div id="dexpout"></div></section>`;
  $('#dtab').onchange = e => { dt = e.target.value; dpage = 0; drow = null; render(); };
  $('#dq').onchange = e => { dq = e.target.value; dpage = 0; render(); };
  $('#dadd').onclick = () => { drow = '__new'; render(); };
  $('#dprev').onclick = () => { dpage--; render(); }; $('#dnext').onclick = () => { dpage++; render(); };
  $$('[data-dr]').forEach(b => b.onclick = () => { drow = b.dataset.dr; render(); window.scrollTo(0, 0); });
  if ($('#dcan')) $('#dcan').onclick = () => { drow = null; render(); };
  if ($('#ddel')) $('#ddel').onclick = () => { ST.ops.push({ t: dt, op: 'delete', id: drow }); save(`${dt} row ${drow} deleted`); drow = null; };
  if ($('#dform')) $('#dform').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const ref = T[dt][0] || {};
    for (const c of Object.keys(f)) { if (f[c] === '') f[c] = null; else if (typeof ref[c] === 'number' || (/(_inr|impressions|clicks|reach|sessions|starts|goal)$/.test(c) && !isNaN(+f[c]))) f[c] = +f[c]; else if (typeof ref[c] === 'boolean') f[c] = f[c] === 'true'; }
    const id = f[key] || (dt + '-' + Date.now()); if (drow === '__new' && T[dt].some(r => String(r[key]) === String(id))) { toast(`${key} ${id} already exists`); return; }
    ST.ops.push({ t: dt, op: 'upsert', id, row: f }); save(`${dt} row ${id} ${drow === '__new' ? 'added' : 'edited'}`); drow = null; };
  $('#drev').onclick = () => { const n = ST.ops.length; ST.ops = []; save(`Reverted ${n} data edits`); };
  $('#dorig').onclick = async () => { LS.del('gc_upload'); ST.ops = []; await loadData(true); save('Switched to the original dataset; source edits cleared'); };
  $('#dexp').onclick = () => { $('#dexpout').innerHTML = `<p class="note">State JSON (tasks, campaign fields, thresholds, data edits). Copy it to back up or move to another deployment.</p><button class="btn sm" id="dcopy">Copy</button><textarea readonly rows="8">${esc(JSON.stringify(ST))}</textarea>`; $('#dcopy').onclick = () => navigator.clipboard.writeText(JSON.stringify(ST)).then(() => toast('Copied'), () => toast('Copy blocked — select the text instead')); };
  $('#dimp').onchange = e => importXlsx(e.target.files[0]);
}
const SHEETS = { 'Event': 'event', 'Targets': 'targets', 'Campaigns': 'campaigns', 'Daily Marketing': 'daily', 'People': 'people', 'Interest and Engagement': 'interactions', 'Registrations': 'registrations', 'Registration History': 'reg_history', 'Check-ins': 'checkins' };
async function importXlsx(file) {
  if (!file) return; if (!window.XLSX) { toast('Spreadsheet reader did not load'); return; }
  try {
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' }); const raw = {}; const missing = [];
    const ser = v => { const d = new Date(Math.round((v - 25569) * 864e5)); return d.toISOString().slice(0, 19).replace('T', ' '); };
    for (const [sheet, key] of Object.entries(SHEETS)) {
      const ws = wb.Sheets[sheet]; if (!ws) { missing.push(sheet); raw[key] = RAW[key]; continue; }
      const rows = XLSX.utils.sheet_to_json(ws, { raw: true, defval: null });
      raw[key] = rows.map(r => { const o = {}; for (const [k, v] of Object.entries(r)) { const dateCol = /(_at|_date|history_start|history_end)$/.test(k); o[k] = dateCol && typeof v === 'number' ? (k === 'activity_date' ? ser(v).slice(0, 10) : ser(v)) : (dateCol && typeof v === 'string' ? v.replace('T', ' ').replace(/\+05:30$/, '').slice(0, 19) : v); } return o; });
    }
    ST.ops = []; RAW = raw; BASE = Engine.load(RAW); sourceLabel = `Imported: ${file.name}` + (missing.length ? ` (kept original for ${missing.join(', ')})` : '');
    if (!LS.set('gc_upload', { name: sourceLabel, raw })) toast('Imported for this session (too large to keep in browser storage)');
    asOf = null; save(`Imported dataset ${file.name}`); toast('Dataset imported — all analytics recomputed');
  } catch (err) { toast('Import failed: ' + err.message); }
}
let planScenario = 'base';
function planModel() {
  const P = ST.plan || {}; const def = planScenario === 'base' ? PLAN.base_model : PLAN.stretch_model;
  const ch = Object.fromEntries(Object.entries(def).map(([k, v]) => [k, Object.assign({}, v, (P[planScenario] || {})[k] || {})]));
  const su = Object.assign({}, planScenario === 'base' ? PLAN.showup : PLAN.showup_stretch, (P[planScenario] || {})._showup || {});
  const walk = (P[planScenario] || {})._walkins ?? PLAN.walkins[planScenario];
  let tp = 0, tr = 0, tv = 0, ts = 0; const rows = Object.entries(ch).map(([k, v]) => { const regs = v.people * v.r, s = Math.min(0.95, v.s + su.uplift_pp), vis = regs * s; tp += v.people; tr += regs; tv += vis; ts += v.spend; return { k, v, regs, s, vis }; });
  ts += su.spend; tv += walk; return { rows, su, walk, tp: tp + walk, tr, tv, ts };
}
function vPlan(el) {
  const m = planModel(), cap = PLAN.cap, daily = m.tv * cap.peak_day_share;
  el.innerHTML = `<section class="band"><h1>2026 plan, Bengaluru: ${num(m.tv)} verified visitors for ${inr(m.ts)} (${planScenario})</h1>
  <p class="lede">Driver model built from 2025 per-channel conversion rates. Edit any input — totals, budget and capacity checks update and are saved. 2025 actual: ${num(PLAN.hist.vis)} visitors for ${inr(PLAN.hist.spend)} (${inr(PLAN.hist.cpv)}/visitor).</p>
  <div class="row"><button class="btn ${planScenario === 'base' ? '' : 'ghost'}" data-sc="base">Base case</button><button class="btn ${planScenario === 'stretch' ? '' : 'ghost'}" data-sc="stretch">Stretch</button><button class="btn ghost" id="preset">Reset this scenario</button></div>
  <div class="kpis"><div class="kpi"><div class="kl">Projected visitors</div><div class="kv">${num(m.tv)}</div><div class="ks">${pc(m.tv / PLAN.hist.vis - 1)} vs 2025</div></div><div class="kpi"><div class="kl">Registrations</div><div class="kv">${num(m.tr)}</div><div class="ks">identified people ${num(m.tp)}</div></div><div class="kpi"><div class="kl">Budget</div><div class="kv">${inr(m.ts)}</div><div class="ks">${m.ts > PLAN.budget ? `<span class="badge ${planScenario === 'base' ? 'crit' : 'warn'}">▲ ${inr(m.ts - PLAN.budget)} over the ₹3,00,000 base budget${planScenario === 'stretch' ? ' (sponsor co-funded)' : ''}</span>` : 'within ₹3,00,000'}</div></div><div class="kpi"><div class="kl">Cost per visitor</div><div class="kv">${inr(m.ts / m.tv)}</div><div class="ks">estimated busiest day ≈ ${num(daily)} of ${num(cap.daily_gate_capacity)} gate capacity ${daily > cap.daily_gate_capacity ? '<span class="badge crit">▲ over</span>' : '<span class="badge good">▲ OK</span>'}</div></div></div>
  <div class="scroll"><table class="num edit"><thead><tr><th class="l">Channel</th><th>Identified people</th><th>Reg rate</th><th>Show rate (pre-uplift)</th><th>Spend ₹</th><th>Registrations</th><th>Visitors</th><th>₹ / visitor</th><th class="l">Driver note</th></tr></thead><tbody>
  ${m.rows.map(r => `<tr data-ch="${esc(r.k)}"><td class="l"><b>${esc(r.k)}</b><br><small>2025: ${num(PLAN.hist_ch[r.k].people)} ppl · ${pc(PLAN.hist_ch[r.k].reg_rate)} · ${pc(PLAN.hist_ch[r.k].show_rate)} · ${inr(PLAN.hist_ch[r.k].cpv)}</small></td><td><input data-p="people" type="number" value="${r.v.people}"></td><td><input data-p="r" type="number" step="0.01" value="${r.v.r}"></td><td><input data-p="s" type="number" step="0.01" value="${r.v.s}"></td><td><input data-p="spend" type="number" step="1000" value="${r.v.spend}"></td><td>${num(r.regs)}</td><td>${num(r.vis)}</td><td>${inr(r.v.spend / r.vis)}</td><td class="l"><small>${esc(r.v.note || '')}</small></td></tr>`).join('')}
  <tr data-ch="_showup"><td class="l"><b>Show-Up Engine</b><br><small>adds pp to every channel's show rate</small></td><td></td><td></td><td><input data-p="uplift_pp" type="number" step="0.01" value="${m.su.uplift_pp}"></td><td><input data-p="spend" type="number" step="1000" value="${m.su.spend}"></td><td></td><td></td><td></td><td class="l"><small>${esc(PLAN.showup.note)}</small></td></tr>
  <tr data-ch="_walkins"><td class="l"><b>Walk-ins</b></td><td></td><td></td><td></td><td></td><td></td><td><input data-p="walk" type="number" value="${m.walk}"></td><td></td><td class="l"><small>2025: 125 (ASSUMPTION for 2026)</small></td></tr></tbody></table></div></section>
  <section class="band"><h2>Five bets, ranked</h2><div class="recs">${PLAN.strategies.map(s => `<article class="rec"><header><span class="badge ${s.incr_budget < 0 ? 'warn' : 'good'}">#${s.rank} ${esc(s.verdict)}</span><h3>${esc(s.name)}</h3></header><p>${esc(s.concept)}</p><p><b>Contribution:</b> ${s.incr_visitors > 0 ? '+' : ''}${num(s.incr_visitors)} visitors · ${s.incr_budget >= 0 ? '+' : ''}${inr(s.incr_budget)} vs 2025 · confidence ${pc(s.confidence)}</p><p><b>KPIs:</b> ${esc(s.kpis)}</p><p><b>Scale</b> ${esc(s.scale)} · <b>Change</b> ${esc(s.change)} · <b>Stop</b> ${esc(s.stop)}</p></article>`).join('')}</div></section>`;
  $$('[data-sc]').forEach(b => b.onclick = () => { planScenario = b.dataset.sc; render(); });
  $('#preset').onclick = () => { ST.plan = ST.plan || {}; delete ST.plan[planScenario]; save(`Plan ${planScenario} reset`); };
  $$('tr[data-ch] input').forEach(inp => inp.onchange = () => { const ch = inp.closest('tr').dataset.ch, p = inp.dataset.p; ST.plan = ST.plan || {}; const sc = ST.plan[planScenario] = ST.plan[planScenario] || {};
    const v = Number(inp.value); if(!inp.value.trim() || !Number.isFinite(v) || v < 0 || (['r','s','uplift_pp'].includes(p) && v > 1)) {toast('Enter a non-negative value; rates must be 0–1'); render(); return;} if (ch === '_walkins') sc._walkins = v; else { sc[ch] = sc[ch] || {}; sc[ch][p] = v; } save(`Plan ${planScenario}: ${ch} ${p} = ${inp.value}`); });
}

// ---------------- AI tools (used by the copilot) ----------------
const ctxAsOf = i => (i && i.as_of && /^\d{4}-\d{2}-\d{2}$/.test(i.as_of)) ? i.as_of : asOf;
const MM = i => { const d = ctxAsOf(i); return d === asOf ? M : Engine.compute(T, d, { mgmt: ST.mgmt, settings: ST.settings }); };
const pickC = c => ({ campaign: c.campaign_name, id: c.campaign_id, owner: c.owner_name, status: c.status, spend_inr: c.spend, plan_budget_inr: c.plan_budget_inr, target_regs: c.target_regs, target_visitors: c.target_visitors, impressions: c.impressions, clicks: c.clicks, landing_sessions: c.landing_page_sessions, form_starts: c.registration_starts, identified_people: c.people, registered_people: c.regs, confirmed: c.confirmed, cancelled: c.cancelled, waitlisted: c.waitlisted, interested: c.interested, verified_visitors: c.visitors, optouts: c.optouts, emails_sent: c.emails_sent, emails_opened: c.emails_opened, questions: c.questions, ctr: c.ctr, reg_rate: c.reg_rate, confirm_rate: c.confirm_rate, cancel_rate: c.cancel_rate, show_rate_confirmed_to_visit: c.show_rate, visit_per_reg: c.visit_per_reg, optout_rate: c.optout_rate, cpl: c.cpl, cost_per_reg: c.cpr, cost_per_confirmed: c.cost_per_confirmed, cpv: c.cpv });
Object.assign(App.tools, {
  get_overview: i => { const m = MM(i); return { as_of: m.asOf, phase: m.phase, active_target: m.target, goals: m.goals, totals: { identified_people: m.totals.people, registered_people: m.totals.regs, registrations: m.totals.registrations, confirmed: m.totals.confirmed, cancelled: m.totals.cancelled, waitlisted: m.totals.waitlisted, verified_visitors: m.totals.visitors, registered_visitors: m.totals.registered_visitors, walkin_visitors: m.totals.walkin_visitors, spend_inr: m.totals.spend, cpv: m.totals.cpv, cost_per_confirmed: m.totals.cost_per_confirmed, reg_rate: m.totals.reg_rate, show_rate: m.totals.show_rate }, pacing: m.pacing, checkin_quality: m.checkins, daily_unique_visitors: m.daily_unique_visitors, assumptions_in_force: { show_rate_assumption: m.settings.show_rate_assumption, expected_walkins: m.settings.expected_walkins } }; },
  get_campaign_metrics: i => { const m = MM(i); let cs = m.campaigns; if (i.campaign) { const c = findCampaign(i.campaign); if (!c && !/walk|unattr/i.test(i.campaign)) return { error: `No campaign matches "${i.campaign}". Campaigns: ${T.campaigns.map(c => c.campaign_name).join(', ')}` }; cs = cs.filter(x => c ? x.campaign_id === c.campaign_id : !x.campaign_id); } return { as_of: m.asOf, campaigns: cs.map(pickC), note: 'Visitors attributed to registration source campaign, else first-touch; walk-ins unattributed.' }; },
  get_recommendations: i => { const m = MM(i); return { as_of: m.asOf, basis: m.blended, thresholds: m.settings, recommendations: m.recommendations }; },
  get_diagnostics: i => { const m = MM(i); return { as_of: m.asOf, funnel: m.funnel, bottlenecks: m.bottlenecks, drivers_last14_vs_prior14: m.drivers }; },
  get_timeseries: i => { const d = ctxAsOf(i); let cid; if (i.campaign) { const c = findCampaign(i.campaign); if (!c) return { error: 'Unknown campaign ' + i.campaign }; cid = c.campaign_id; } const W = Engine.weekly(T, d, cid); if (!W[i.metric]) return { error: `Unknown metric. Use one of: people, regs, confirmations, cancellations, spend, visitors, optouts, clicks, impressions` }; return { as_of: d, metric: i.metric, campaign: cid ? cname(cid) : 'all', week_starting: W.weeks.map(w => ({ week: w, value: W[i.metric][w] })) }; },
  query_data: i => { const spec = Object.assign({}, i); if (spec.filters) spec.filters = spec.filters.map(f => Object.assign({}, f, { op: f.op || 'eq' })); return Engine.query(T, spec, ctxAsOf(i), { mgmt: ST.mgmt, tasks: ST.tasks }); },
  get_data_catalog: () => ({ event: T.event[0], tables: Object.fromEntries(Engine.TABLES.map(k => [k, { rows_after_dedupe: T[k].length, fields: T[k][0] ? Object.keys(T[k][0]) : [], time_field: Engine.TIME[k] || null }])), quality: T._quality, edits_applied: ST.ops.length, data_source: sourceLabel,
    derived_fields: { registrations: ['status_as_of', 'visited', 'person_type', 'campaign_name'], people: ['is_registered', 'is_verified_visitor', 'first_campaign_name'], checkins: ['person_type'] },
    management_fields: ['campaign status', 'plan_budget_inr', 'target_regs', 'target_visitors', 'notes', 'tasks (title, owner, due, status, priority, source)'],
    NOT_AVAILABLE: ['person demographics (age, gender, college name, year, location/area, city)', 'ticket prices or revenue (event is free)', 'sponsor money (separate sponsor dataset, not loaded)', 'unique people behind impressions/clicks/reach', 'causal/incremental uplift of any campaign', 'creative-level or ad-set-level performance', 'costs other than marketing spend (venue, staff)', 'attendee satisfaction or dwell time', '2026 actuals (the 2026 plan is a model)'] }),
  list_tasks: i => { const c = i.campaign ? findCampaign(i.campaign) : null; return { as_of: asOf, tasks: ST.tasks.filter(t => (!i.status || t.status === i.status) && (!c || t.campaign_id === c.campaign_id) && (!i.owner || String(t.owner_name).toLowerCase().includes(String(i.owner).toLowerCase()))).map(t => Object.assign({ campaign_name: cname(t.campaign_id), overdue: t.status !== 'done' && t.due_date < asOf }, t)) }; },
  propose_task: i => { const c = i.campaign ? findCampaign(i.campaign) : null; const p = { id: 'P' + Date.now().toString(36), kind: 'task', payload: { title: i.title, campaign_id: c ? c.campaign_id : null, owner_name: i.owner_name || (c && c.owner_name) || owners()[0], due_date: i.due_date || Engine.addDays(asOf, 7), priority: i.priority || 'medium', notes: i.rationale, source: 'ai' }, rationale: i.rationale }; Chat.propose(p); return { status: 'awaiting_user_confirmation', proposal_id: p.id, preview: p.payload }; },
  propose_campaign_change: i => { const c = findCampaign(i.campaign); if (!c) return { error: 'Unknown campaign ' + i.campaign }; const patch = {}; for (const k of ['status', 'plan_budget_inr', 'target_regs', 'target_visitors', 'notes']) if (i[k] != null) patch[k] = i[k]; if (patch.status && !['planned', 'active', 'paused', 'stopped'].includes(patch.status)) return { error: 'status must be planned|active|paused|stopped' }; const p = { id: 'P' + Date.now().toString(36), kind: 'campaign', payload: { campaign_id: c.campaign_id, patch, before: ST.mgmt[c.campaign_id] || {} }, rationale: i.rationale }; Chat.propose(p); return { status: 'awaiting_user_confirmation', proposal_id: p.id, preview: p.payload }; },
  simulate_reallocation: i => simulate(i),
  calculate: i => { const ex = String(i.expression || '').replace(/\bMath\./g, ''); if (!/^[\d\s+\-*/().,eE%]*$/.test(ex.replace(/\b(round|min|max|abs|sqrt|pow)\b/g, ''))) return { error: 'Only numbers, + - * / ( ) and round/min/max/abs/sqrt/pow are allowed' };
    try { const v = Function('round,min,max,abs,sqrt,pow', '"use strict";return (' + ex.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)') + ')')(Math.round, Math.min, Math.max, Math.abs, Math.sqrt, Math.pow); return { expression: ex, result: v }; } catch (e) { return { error: e.message }; } },
  get_growth_plan: () => { const cur = planScenario; const out = {}; for (const sc of ['base', 'stretch']) { planScenario = sc; const m = planModel(); out[sc] = { visitors: Math.round(m.tv), registrations: Math.round(m.tr), identified_people: Math.round(m.tp), spend_inr: m.ts, cpv: Math.round(m.ts / m.tv), channels: m.rows.map(r => ({ channel: r.k, people: r.v.people, reg_rate: r.v.r, show_rate_incl_uplift: Math.round(r.s * 1000) / 1000, spend: r.v.spend, regs: Math.round(r.regs), visitors: Math.round(r.vis) })), show_up_engine: m.su, walkins: m.walk }; } planScenario = cur;
    return { city: 'Bengaluru', history_2025: PLAN.hist, capacity: {...PLAN.cap, base_peak_day_estimate:Math.round(out.base.visitors*PLAN.cap.peak_day_share), stretch_peak_day_estimate:Math.round(out.stretch.visitors*PLAN.cap.peak_day_share)}, plan: out, strategies: PLAN.strategies, rejected: PLAN.rejected, note: 'All 2026 figures are MODEL ASSUMPTIONS built from 2025 per-channel rates; not actuals.' }; }
});

// ---------------- Copilot UI ----------------
const Chat = { history: [], busy: false, ctrl: null, pendingNotes: [],
  el: () => $('#msgs'),
  add(role, html, cls = '') { const d = document.createElement('div'); d.className = 'msg ' + role + ' ' + cls; d.innerHTML = html; this.el().appendChild(d); this.el().scrollTop = 1e9; return d; },
  propose(p) { const d = this.add('ai', '', 'prop'); const pl = p.payload; const body = p.kind === 'task' ? `<b>Proposed task</b><div>${esc(pl.title)}</div><small>${esc(cname(pl.campaign_id))} · ${esc(pl.owner_name)} · due ${esc(pl.due_date)} · ${esc(pl.priority)}</small>` : `<b>Proposed change · ${esc(cname(pl.campaign_id))}</b><div>${Object.entries(pl.patch).map(([k, v]) => `${esc(k)}: ${esc(pl.before[k] ?? '—')} → <b>${esc(v)}</b>`).join('<br>')}</div>`;
    d.innerHTML = `${body}<small class="why">${esc(p.rationale || '')}</small><div class="acts"><button class="btn sm" data-ok>Confirm</button><button class="btn ghost sm" data-no>Reject</button></div>`;
    $('[data-ok]', d).onclick = () => { let note; if (p.kind === 'task') { const id = addTask(pl); note = `[User confirmed proposal ${p.id}: task ${id} "${pl.title}" was created.]`; } else { setMgmt(pl.campaign_id, pl.patch, 'ai, user-confirmed'); note = `[User confirmed proposal ${p.id}: ${cname(pl.campaign_id)} updated ${JSON.stringify(pl.patch)}.]`; } $('.acts', d).innerHTML = '<span class="badge good">▲ Confirmed</span>'; this.pendingNotes.push(note); };
    $('[data-no]', d).onclick = () => { $('.acts', d).innerHTML = '<span class="badge neutral">● Rejected</span>'; this.pendingNotes.push(`[User rejected proposal ${p.id}.]`); };
  },
  async send(text) {
    if (this.busy || !text.trim()) return; const prov = App.provider();
    if (prov.kind === 'none') { this.add('ai', 'No AI model connected. For the local demo, set GEMINI_API_KEY in your terminal and run python3 server.py. On a static host, use your own session key in settings.'); $('#aiset').open = true; return; }
    const content = (this.pendingNotes.length ? this.pendingNotes.join('\n') + '\n\n' : '') + text; this.pendingNotes = [];
    this.add('user', esc(text)); this.history.push({ role: 'user', content });
    const d = this.add('ai', '<span class="think">Analysing…</span>'); const trail = []; this.busy = true; $('#send').textContent = 'Stop'; this.ctrl = new AbortController();
    const showTrail = () => trail.length ? `<details class="trail"><summary>Evidence: ${trail.length} data call${trail.length > 1 ? 's' : ''}</summary>${trail.map(t => `<code>${esc(t)}</code>`).join('')}</details>` : '';
    try {
      const out = await AI.run(this.history, { asOf, event: (T.event[0] || {}).event_name, source: sourceLabel + (ST.ops.length ? ` + ${ST.ops.length} edits` : '') + ' (refresh tools for this turn)'  },
        txt => { d.innerHTML = md(txt) + showTrail(); this.el().scrollTop = 1e9; }, (name, input) => { trail.push(name + ' ' + JSON.stringify(input || {})); }, this.ctrl.signal);
      d.innerHTML = md(out || '(no answer)') + showTrail(); this.history.push({ role: 'assistant', content: out || '(no answer)' });
    } catch (e) {
      const msg = e && e.code === 'not_granted' ? 'AI access was not granted in this view.' : e && e.code === 'rate_limited' ? 'Rate limited — wait a moment and try again.' : e && e.name === 'AbortError' ? 'Stopped.' : 'Error: ' + (e && (e.message || e.code) || e);
      d.innerHTML = esc(msg) + showTrail(); this.history.pop();
    }
    this.busy = false; $('#send').textContent = 'Send';
  }
};
function md(s) {
  const lines = esc(s).split('\n'); let h = '', list = false, table = [];
  const inl = t => t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const flushT = () => { if (!table.length) return; const rows = table.filter(r => !/^\|\s*:?-/.test(r)).map(r => r.replace(/^\||\|$/g, '').split('|').map(c => inl(c.trim()))); h += `<div class="scroll"><table class="mini"><thead><tr>${rows[0].map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; table = []; };
  for (const l of lines) {
    if (/^\s*\|/.test(l)) { if (list) { h += '</ul>'; list = false; } table.push(l.trim()); continue; } flushT();
    const m = /^\s*(?:[-*•]|\d+\.)\s+(.*)/.exec(l); if (m) { if (!list) { h += '<ul>'; list = true; } h += `<li>${inl(m[1])}</li>`; continue; }
    if (list) { h += '</ul>'; list = false; }
    const hd = /^#{1,4}\s+(.*)/.exec(l); if (hd) { h += `<p><b>${inl(hd[1])}</b></p>`; continue; }
    if (l.trim()) h += `<p>${inl(l)}</p>`;
  }
  flushT(); if (list) h += '</ul>'; return h;
}
App.provider = () => { if (App.ai.server?.configured) return {kind:'gemini-server', model:App.ai.server.model}; if (App.ai.sample) return { kind: 'claude', sample: App.ai.sample }; const g = App.ai.gemini; if (g && g.key) return { kind: 'gemini', key: g.key, model: g.model || 'gemini-flash-latest' }; return { kind: 'none' }; };
function providerLabel() { const p = App.provider(); $('#prov').textContent = p.kind === 'claude' ? 'Model: Claude (your claude.ai account)' : p.kind === 'gemini-server' ? 'Model: Gemini (server) · ' + p.model : p.kind === 'gemini' ? 'Model: Gemini (session key) · ' + p.model : 'No model connected'; }

// ---------------- shell ----------------
let toastT;
function toast(text, undo) { const t = $('#toast'); t.innerHTML = esc(text) + (undo ? ' <button class="btn sm ghost" id="undo">Undo</button>' : ''); t.hidden = false; if (undo) $('#undo').onclick = () => { undo(); t.hidden = true; }; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 5000); }
async function loadData(forceOriginal) {
  const up = forceOriginal ? null : LS.get('gc_upload');
  if (up && up.raw) { RAW = up.raw; sourceLabel = up.name; } else { RAW = await (await fetch('data.json')).json(); sourceLabel = 'Original dataset (as supplied)'; }
  BASE = Engine.load(RAW);
}
async function boot() {
  try {
    [PLAN] = await Promise.all([fetch('plan.json').then(r => r.json()), loadData()]);
    const saved = LS.get('gc_state'); if (saved) ST = Object.assign(ST, saved);
    seedState(); asOf = (LS.get('gc_asof') || null);
    view = (location.hash || '#overview').slice(1); recompute();
  } catch (e) { $('#main').innerHTML = `<section class="band"><h1>Could not load data</h1><p>${esc(e.message)}</p><p>Serve the folder over http (see README) so data.json can be fetched.</p></section>`; return; }
  window.addEventListener('hashchange', () => { view = location.hash.slice(1) || 'overview'; render(); });
  $('#asof').onchange = e => { asOf = e.target.value; LS.set('gc_asof', asOf); recompute(); };
  $('#preset-d').onchange = e => { if (e.target.value) { asOf = e.target.value; LS.set('gc_asof', asOf); recompute(); } e.target.value = ''; };
  $('#copilot-btn').onclick = () => document.body.classList.toggle('chat-open');
  $('#chat-close').onclick = () => document.body.classList.remove('chat-open');
  $('#chatform').onsubmit = e => { e.preventDefault(); if (Chat.busy) { Chat.ctrl && Chat.ctrl.abort(); return; } const q = $('#q'); Chat.send(q.value); q.value = ''; };
  $$('.chips button').forEach(b => b.onclick = () => Chat.send(b.textContent));
  $('#gform').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target); App.ai.gemini = f.get('key') ? { key: f.get('key'), model: f.get('model') || 'gemini-flash-latest' } : null; LS.del('gc_gemini'); e.target.elements.key.value = ''; providerLabel(); toast(App.ai.gemini ? 'Gemini key active for this page session only' : 'Gemini key removed'); };
  $('#reset-chat').onclick = () => { Chat.history = []; Chat.pendingNotes = []; $('#msgs').innerHTML = ''; };
  LS.del('gc_gemini'); providerLabel(); initShared();
  fetch('/api/status', {cache:'no-store'}).then(r => r.ok ? r.json() : null).then(v => { if(v?.configured) {App.ai.server = v; providerLabel();} }).catch(() => {});
  if (window.claude && window.claude.use) window.claude.use('sample').then(s => { if (s) { App.ai.sample = s; providerLabel(); } }).catch(() => {});
}
boot();
}
