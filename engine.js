/* Growth Center analytics engine — pure functions, no DOM.
   Works in the browser (window.Engine) and in Node (module.exports) for testing. */
(function (root) {
  'use strict';
  const ID = { event: 'event_name', targets: 'effective_at', campaigns: 'campaign_id', daily: 'activity_id', people: 'person_id',
    interactions: 'interaction_id', registrations: 'registration_id', reg_history: 'history_id', checkins: 'event_id' };
  const TIME = { targets: 'effective_at', daily: 'activity_date', people: 'first_seen_at', interactions: 'occurred_at',
    registrations: 'registered_at', reg_history: 'effective_at', checkins: 'occurred_at', campaigns: 'created_at' };
  const TABLES = Object.keys(ID);

  // ---------- loading / dedupe / ops ----------
  function toObjects(t) { return t.rows.map(r => { const o = {}; t.cols.forEach((c, i) => o[c] = r[i]); return o; }); }
  function load(raw) {
    const T = {}, dq = {};
    for (const k of TABLES) {
      const rows = raw[k] ? (Array.isArray(raw[k]) ? raw[k] : toObjects(raw[k])) : [];
      const seen = new Set(), out = []; let dup = 0;
      for (const r of rows) { const id = r[ID[k]]; if (id != null && seen.has(id)) { dup++; continue; } if (id != null) seen.add(id); out.push(r); }
      T[k] = out; dq[k] = { raw: rows.length, duplicates_removed: dup, rows: out.length };
    }
    T._quality = dq;
    return T;
  }
  // ops: [{t, op:'upsert'|'delete', id, row}]
  function applyOps(T0, ops) {
    const T = { _quality: T0._quality };
    for (const k of TABLES) T[k] = T0[k].slice();
    for (const o of ops || []) {
      if (!T[o.t]) continue; const key = ID[o.t]; const arr = T[o.t];
      const i = arr.findIndex(r => String(r[key]) === String(o.id));
      if (o.op === 'delete') { if (i >= 0) arr.splice(i, 1); }
      else if (i >= 0) arr[i] = Object.assign({}, arr[i], o.row);
      else arr.push(Object.assign({ [key]: o.id }, o.row));
    }
    return T;
  }

  // ---------- date helpers (all source times are naive IST strings) ----------
  const D = s => new Date(s.slice(0, 10) + 'T00:00:00Z');
  const iso = d => d.toISOString().slice(0, 10);
  const addDays = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const diffDays = (a, b) => Math.round((D(b) - D(a)) / 864e5);
  const weekStart = s => { const d = D(s); const w = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - w); return iso(d); };
  const endOf = asOf => asOf + ' 23:59:59';
  const le = (v, end) => v != null && String(v) <= end;

  const div = (a, b) => (b ? a / b : null);
  const r1 = x => (x == null ? null : Math.round(x * 10) / 10);
  const r3 = x => (x == null ? null : Math.round(x * 1000) / 1000);

  // ---------- core snapshot ----------
  function snapshot(T, asOf) {
    const end = endOf(asOf);
    const ptype = new Map(T.people.map(p => [p.person_id, p.person_type]));
    const pFirst = new Map(T.people.map(p => [p.person_id, p.first_campaign_id || null]));
    const isExt = id => ptype.get(id) === 'external';
    // latest status per registration at asOf
    const latest = new Map();
    for (const h of T.reg_history) {
      if (!le(h.effective_at, end)) continue;
      const c = latest.get(h.registration_id);
      if (!c || h.effective_at > c.effective_at || (h.effective_at === c.effective_at && h.history_id > c.history_id)) latest.set(h.registration_id, h);
    }
    const regs = T.registrations.filter(r => le(r.registered_at, end)).map(r => Object.assign({}, r, {
      person_type: ptype.get(r.person_id) || 'unknown', status: (latest.get(r.registration_id) || {}).status || 'no_status' }));
    const regExt = regs.filter(r => r.person_type === 'external');
    const regCamp = new Map();
    for (const r of regExt.slice().sort((a, b) => a.registered_at < b.registered_at ? -1 : 1)) if (!regCamp.has(r.person_id)) regCamp.set(r.person_id, r.campaign_id || null);
    const visitors = new Map(); // person -> first verified admission
    const checkinsAll = T.checkins.filter(c => le(c.occurred_at, end));
    const ev = T.event[0] || {}; const eventStart = String(ev.event_starts_at || '').slice(0,10), eventEnd = String(ev.event_ends_at || '').slice(0,10);
    const inEvent = c => { const d=String(c.occurred_at).slice(0,10); return (!eventStart || d >= eventStart) && (!eventEnd || d <= eventEnd); };
    for (const c of checkinsAll) {
      if (!inEvent(c) || c.result !== 'admitted' || c.verification !== 'verified' || !isExt(c.person_id)) continue;
      const v = visitors.get(c.person_id); if (!v || c.occurred_at < v) visitors.set(c.person_id, c.occurred_at);
    }
    const attr = p => regCamp.get(p) || pFirst.get(p) || null;
    return {
      asOf, end, inEvent, ptype, pFirst, isExt, regs, regExt, regCamp, visitors, attr, checkinsAll,
      people: T.people.filter(p => le(p.first_seen_at, end)),
      daily: T.daily.filter(d => d.activity_date != null && String(d.activity_date).slice(0, 10) <= asOf),
      inter: T.interactions.filter(i => le(i.occurred_at, end))
    };
  }

  function activeTarget(T, asOf) {
    const end = endOf(asOf);
    const ts = T.targets.slice().sort((a, b) => a.effective_at < b.effective_at ? -1 : 1);
    let t = null; for (const x of ts) if (x.effective_at <= end) t = x;
    return { target: t || null, not_yet_effective: !t, all: ts };
  }

  function campaignRows(T, S, mgmt) {
    const camps = T.campaigns.map(c => Object.assign({}, c, (mgmt || {})[c.campaign_id] || {}));
    const ids = camps.map(c => c.campaign_id).concat([null]);
    const rows = ids.map(id => {
      const c = camps.find(x => x.campaign_id === id) || { campaign_id: null, campaign_name: 'Walk-in / unattributed', channel: 'none', owner_name: '—' };
      return { campaign_id: id, campaign_name: c.campaign_name, channel: c.channel, owner_name: c.owner_name, owner_id: c.owner_id,
        status: c.status || (id ? 'active' : 'n/a'), plan_budget_inr: c.plan_budget_inr ?? null, target_regs: c.target_regs ?? null,
        target_visitors: c.target_visitors ?? null, impressions: 0, clicks: 0, reported_reach: 0, landing_page_sessions: 0,
        registration_starts: 0, spend: 0, people: 0, regs: 0, confirmed: 0, cancelled: 0, waitlisted: 0, interested: 0, visitors: 0,
        optouts: 0, emails_sent: 0, emails_opened: 0, emails_clicked: 0, questions: 0, brochures: 0, page_visits: 0, id_form_starts: 0 };
    });
    const by = new Map(rows.map(r => [r.campaign_id, r]));
    const get = id => by.get(id) || by.get(null);
    for (const d of S.daily) { const r = get(d.campaign_id); for (const k of ['impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts']) r[k] += +d[k] || 0; r.spend += +d.marketing_spend_inr || 0; }
    for (const p of S.people) if (p.person_type === 'external') get(p.first_campaign_id || null).people++;
    const regPeople = new Map();
    for (const r of S.regExt) { const x = get(r.campaign_id || null); if (!regPeople.has(x)) regPeople.set(x, new Set()); regPeople.get(x).add(r.person_id);
      if (r.status === 'confirmed') x.confirmed++; else if (r.status === 'cancelled') x.cancelled++; else if (r.status === 'waitlisted') x.waitlisted++; else x.interested++; }
    for (const [x, s] of regPeople) x.regs = s.size;
    for (const p of S.visitors.keys()) get(S.attr(p)).visitors++;
    const opt = new Map(), map = { nurture_email_sent: 'emails_sent', nurture_email_opened: 'emails_opened', nurture_email_clicked: 'emails_clicked', event_question_submitted: 'questions', brochure_download: 'brochures', page_visit: 'page_visits', registration_start: 'id_form_starts' };
    for (const i of S.inter) {
      if (!S.isExt(i.person_id)) continue; const x = get(i.campaign_id || null);
      if (i.event_type === 'opted_out') { if (!opt.has(x)) opt.set(x, new Set()); opt.get(x).add(i.person_id); }
      else if (map[i.event_type]) x[map[i.event_type]]++;
    }
    for (const [x, s] of opt) x.optouts = s.size;
    for (const r of rows) Object.assign(r, rates(r));
    return rows.filter(r => r.campaign_id || r.people || r.visitors || r.regs);
  }
  function rates(r) {
    return { ctr: r3(div(r.clicks, r.impressions)), session_per_click: r3(div(r.landing_page_sessions, r.clicks)), start_per_session: r3(div(r.registration_starts, r.landing_page_sessions)),
      reg_rate: r3(div(r.regs, r.people)), confirm_rate: r3(div(r.confirmed, r.regs)), cancel_rate: r3(div(r.cancelled, r.regs)),
      show_rate: r3(div(r.visitors, r.confirmed)), visit_per_reg: r3(div(r.visitors, r.regs)), optout_rate: r3(div(r.optouts, r.people)),
      email_open_rate: r3(div(r.emails_opened, r.emails_sent)), cpl: r1(div(r.spend, r.people)), cpr: r1(div(r.spend, r.regs)),
      cost_per_confirmed: r1(div(r.spend, r.confirmed)), cpv: r1(div(r.spend, r.visitors)),
      budget_used: r3(r.plan_budget_inr ? r.spend / r.plan_budget_inr : null) };
  }

  function weekly(T, S, asOf, campaignId) {
    const ev = T.event[0] || {}; const start = String(ev.history_start || asOf).slice(0, 10);
    const weeks = []; for (let w = weekStart(start); w <= asOf; w = addDays(w, 7)) weeks.push(w);
    const blank = () => Object.fromEntries(weeks.map(w => [w, 0]));
    const out = { weeks, people: blank(), regs: blank(), confirmations: blank(), cancellations: blank(), spend: blank(), visitors: blank(), optouts: blank(), clicks: blank(), impressions: blank() };
    const ok = c => campaignId === undefined || (c || null) === campaignId;
    const add = (k, t, v = 1) => { const w = weekStart(String(t).slice(0, 10)); if (w in out[k]) out[k][w] += v; };
    for (const p of S.people) if (p.person_type === 'external' && ok(p.first_campaign_id)) add('people', p.first_seen_at);
    for (const r of S.regExt) if (ok(r.campaign_id)) add('regs', r.registered_at);
    const extReg = new Set(S.regExt.filter(r => ok(r.campaign_id)).map(r => r.registration_id));
    for (const h of T.reg_history) if (extReg.has(h.registration_id) && le(h.effective_at, S.end)) { if (h.status === 'confirmed') add('confirmations', h.effective_at); if (h.status === 'cancelled') add('cancellations', h.effective_at); }
    for (const d of S.daily) if (ok(d.campaign_id)) { add('spend', d.activity_date, +d.marketing_spend_inr || 0); add('clicks', d.activity_date, +d.clicks || 0); add('impressions', d.activity_date, +d.impressions || 0); }
    for (const [p, t] of S.visitors) if (ok(S.attr(p))) add('visitors', t);
    for (const i of S.inter) if (i.event_type === 'opted_out' && S.isExt(i.person_id) && ok(i.campaign_id)) add('optouts', i.occurred_at);
    return out;
  }

  const DEFAULT_SETTINGS = { show_rate_assumption: 0.72, expected_walkins: 0, scale_cost_ratio: 0.8, stop_cost_ratio: 1.5, max_optout_rate: 0.05, max_cancel_rate: 0.10, min_regs_for_verdict: 20, reg_rate_gap_pp: 0.10 };

  function compute(T, asOf, ctx) {
    ctx = ctx || {}; const st = Object.assign({}, DEFAULT_SETTINGS, ctx.settings || {});
    const S = snapshot(T, asOf); const ev = T.event[0] || {};
    const evStart = String(ev.event_starts_at || '').slice(0, 10), evEnd = String(ev.event_ends_at || '').slice(0, 10);
    const phase = asOf < evStart ? 'pre-event' : asOf <= evEnd ? 'during-event' : 'post-event';
    const tg = activeTarget(T, asOf), t = tg.target || {};
    const camps = campaignRows(T, S, ctx.mgmt);
    const tot = camps.reduce((a, r) => { for (const k of ['impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts', 'spend', 'people', 'confirmed', 'cancelled', 'waitlisted', 'interested', 'visitors', 'optouts', 'emails_sent', 'emails_opened']) a[k] = (a[k] || 0) + r[k]; return a; }, {});
    tot.regs = new Set(S.regExt.map(r => r.person_id)).size; tot.registrations = S.regExt.length;
    Object.assign(tot, rates(tot));
    tot.walkin_visitors = (camps.find(c => c.campaign_id === null) || {}).visitors || 0;
    tot.registered_visitors = tot.visitors - tot.walkin_visitors;
    tot.internal_registrations = S.regs.filter(r => r.person_type !== 'external').length;
    const nonExtVisitors = new Set(S.checkinsAll.filter(c => c.result === 'admitted' && c.verification === 'verified' && !S.isExt(c.person_id)).map(c => c.person_id)).size;
    const checkStats = { admitted_verified_events: S.checkinsAll.filter(c => c.result === 'admitted' && c.verification === 'verified').length,
      denied: S.checkinsAll.filter(c => c.result === 'denied').length, pending_unverified: S.checkinsAll.filter(c => c.result === 'pending' || c.verification === 'unverified').length,
      manual: S.checkinsAll.filter(c => c.source === 'manual' && c.result === 'admitted').length, non_external_verified_people_excluded: nonExtVisitors };
    const days = {}; for (const c of S.checkinsAll) if (S.inEvent(c) && c.result === 'admitted' && c.verification === 'verified' && S.isExt(c.person_id)) { const d = String(c.occurred_at).slice(0, 10); (days[d] = days[d] || new Set()).add(c.person_id); }
    const daily_unique_visitors = Object.fromEntries(Object.entries(days).sort().map(([d, s]) => [d, s.size]));

    // pacing
    const daysLeft = Math.max(0, diffDays(asOf, evStart));
    const from14 = addDays(asOf, -13) + ' 00:00:00';
    const regs14 = new Set(S.regExt.filter(r => r.registered_at >= from14).map(r => r.person_id)).size;
    const spend14 = S.daily.filter(d => String(d.activity_date) >= from14.slice(0, 10)).reduce((a, d) => a + (+d.marketing_spend_inr || 0), 0);
    const people14 = S.people.filter(p => p.person_type === 'external' && p.first_seen_at >= from14).length;
    const regRate = regs14 / 14, spendRate = spend14 / 14;
    const projRegs = Math.round(tot.regs + regRate * daysLeft);
    const confirmShare = tot.regs ? tot.confirmed / tot.regs : 0;
    let projVisitors, projBasis;
    if (phase === 'pre-event') { projVisitors = Math.round((tot.confirmed + regRate * daysLeft * confirmShare) * st.show_rate_assumption + st.expected_walkins);
      projBasis = `ASSUMPTION: (confirmed now ${tot.confirmed} + ${r1(regRate)} regs/day x ${daysLeft} days x confirm share ${r3(confirmShare)}) x show-rate assumption ${st.show_rate_assumption} + expected walk-ins ${st.expected_walkins}`; }
    else { projVisitors = tot.visitors; projBasis = phase === 'post-event' ? 'ACTUAL verified unique external visitors (event finished)' : 'ACTUAL so far (event in progress; day-2 not complete)'; }
    const budget = t.marketing_budget_inr || 0;
    const projSpend = Math.round(tot.spend + spendRate * Math.max(0, diffDays(asOf, evEnd)));
    const pacing = { phase, event_start: evStart, days_to_event: daysLeft, regs_last_14d: regs14, people_last_14d: people14, reg_rate_per_day_14d: r1(regRate),
      required_reg_rate_per_day: daysLeft ? r1(Math.max(0, (t.registration_goal || 0) - tot.regs) / daysLeft) : null,
      projected_regs_at_event: phase === 'pre-event' ? projRegs : tot.regs, projected_visitors: projVisitors, projected_visitors_basis: projBasis,
      spend_last_14d: spend14, spend_rate_per_day_14d: Math.round(spendRate), projected_spend_by_event_end: phase === 'post-event' ? tot.spend : projSpend };
    const goals = {
      identified_people: { actual: tot.people, goal: t.identified_external_people_goal ?? null },
      registrations: { actual: tot.regs, goal: t.registration_goal ?? null, projected: pacing.projected_regs_at_event },
      visitors: { actual: tot.visitors, goal: t.unique_external_visitors_goal ?? null, projected: projVisitors },
      budget: { spent: tot.spend, budget: budget || null, projected: pacing.projected_spend_by_event_end }
    };
    for (const g of Object.values(goals)) { const a = g.actual ?? g.spent, G = g.goal ?? g.budget; g.pct = G ? r3(a / G) : null; g.gap = G != null ? G - a : null; }

    // recommendations
    const basisPost = phase === 'post-event';
    const costKey = basisPost ? 'cpv' : 'cost_per_confirmed', qualKey = basisPost ? 'visit_per_reg' : 'confirm_rate';
    const named = camps.filter(c => c.campaign_id);
    const blended = { cost: div(named.reduce((a, c) => a + c.spend, 0), named.reduce((a, c) => a + (basisPost ? c.visitors : c.confirmed), 0)),
      quality: div(named.reduce((a, c) => a + (basisPost ? c.visitors : c.confirmed), 0), named.reduce((a, c) => a + c.regs, 0)),
      reg_rate: div(named.reduce((a, c) => a + c.regs, 0), named.reduce((a, c) => a + c.people, 0)) };
    const recs = named.map(c => {
      const why = [], flags = []; let verdict = 'MAINTAIN';
      if (c.regs < st.min_regs_for_verdict || c[costKey] == null) return { campaign_id: c.campaign_id, campaign_name: c.campaign_name, verdict: 'INSUFFICIENT DATA', reasons: [`Only ${c.regs} registrations (need ${st.min_regs_for_verdict}) or no ${costKey}`], action: 'Keep running at current level until the sample is large enough.', metrics: {} };
      const cr = blended.cost > 0 ? c[costKey] / blended.cost : Infinity, q = c[qualKey], bq = blended.quality;
      if (cr <= st.scale_cost_ratio && q >= bq - 0.02) { verdict = 'SCALE'; why.push(`${costKey} Rs ${c[costKey]} is ${Math.round(cr * 100)}% of blended Rs ${r1(blended.cost)} (scale threshold <= ${st.scale_cost_ratio * 100}%)`, `${qualKey} ${pct(q)} vs blended ${pct(bq)}`); }
      else if (cr >= st.stop_cost_ratio && q < bq) { verdict = 'CUT'; why.push(`${costKey} Rs ${c[costKey]} is ${Math.round(cr * 100)}% of blended Rs ${r1(blended.cost)} (cut threshold >= ${st.stop_cost_ratio * 100}%)`, `${qualKey} ${pct(q)} vs blended ${pct(bq)} (below)`); }
      else why.push(`${costKey} Rs ${c[costKey]} = ${Math.round(cr * 100)}% of blended; ${qualKey} ${pct(q)} vs blended ${pct(bq)}`);
      if (c.optout_rate > st.max_optout_rate) flags.push(`Opt-out rate ${pct(c.optout_rate)} > ${pct(st.max_optout_rate)} limit`);
      if (c.cancel_rate > st.max_cancel_rate) flags.push(`Cancellation rate ${pct(c.cancel_rate)} > ${pct(st.max_cancel_rate)} limit`);
      if (c.reg_rate != null && c.reg_rate < blended.reg_rate - st.reg_rate_gap_pp) flags.push(`People->registration ${pct(c.reg_rate)} is >${st.reg_rate_gap_pp * 100}pp below blended ${pct(blended.reg_rate)}`);
      if (flags.length && verdict !== 'CUT') verdict = verdict === 'SCALE' ? 'SCALE + FIX' : 'CHANGE';
      const action = { 'SCALE': 'Increase budget ~25% and add capacity (more colleges/ambassadors/referral rewards).', 'SCALE + FIX': 'Scale, but fix the flagged leak first (frequency cap / reminders).',
        'CUT': 'Cut spend 50%: keep only retargeting / pay-per-result; move budget to SCALE campaigns.', 'CHANGE': 'Keep budget flat; fix the flagged stage (creative, targeting, reminders, frequency) and re-check in 7 days.', 'MAINTAIN': 'Hold budget; monitor weekly.' }[verdict];
      return { campaign_id: c.campaign_id, campaign_name: c.campaign_name, owner_name: c.owner_name, verdict, reasons: why.concat(flags), action,
        metrics: { [costKey]: c[costKey], [qualKey]: q, spend: c.spend, regs: c.regs, visitors: c.visitors, optout_rate: c.optout_rate, cancel_rate: c.cancel_rate } };
    });

    // bottleneck (stage vs blended), and drivers of change (last 14d vs prior 14d registrations)
    const stages = [['ctr', 'Impression->click'], ['session_per_click', 'Click->landing session'], ['start_per_session', 'Session->form start'], ['reg_rate', 'Identified person->registration'], ['confirm_rate', 'Registration->confirmed'], ['show_rate', 'Confirmed->verified visitor']];
    const bottlenecks = named.map(c => {
      let worst = null; for (const [k, label] of stages) { if ((!basisPost && k === 'show_rate') || c[k] == null || tot[k] == null || !tot[k]) continue; const gap = c[k] / tot[k] - 1; if (!worst || gap < worst.gap) worst = { stage: label, metric: k, value: c[k], blended: tot[k], gap: r3(gap) }; }
      return { campaign_id: c.campaign_id, campaign_name: c.campaign_name, weakest_stage: worst };
    });
    const prevFrom = addDays(asOf, -27) + ' 00:00:00';
    const drivers = named.map(c => { const cur = S.regExt.filter(r => r.campaign_id === c.campaign_id && r.registered_at >= from14).length;
      const prev = S.regExt.filter(r => r.campaign_id === c.campaign_id && r.registered_at >= prevFrom && r.registered_at < from14).length;
      return { campaign_id: c.campaign_id, campaign_name: c.campaign_name, regs_last_14d: cur, regs_prior_14d: prev, change: cur - prev }; }).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));

    const funnel = [
      { stage: 'Impressions', value: tot.impressions, kind: 'anonymous events' }, { stage: 'Clicks', value: tot.clicks, kind: 'anonymous events' },
      { stage: 'Landing sessions', value: tot.landing_page_sessions, kind: 'anonymous events' }, { stage: 'Form starts', value: tot.registration_starts, kind: 'anonymous events' },
      { stage: 'Identified people', value: tot.people, kind: 'distinct external people' }, { stage: 'Registered', value: tot.regs, kind: 'distinct external people' },
      { stage: 'Confirmed', value: tot.confirmed, kind: 'current status at as-of date' }, { stage: 'Verified visitors', value: tot.visitors, kind: 'distinct external people, admitted+verified' }];
    return { asOf, phase, settings: st, target: t, target_meta: { not_yet_effective: tg.not_yet_effective, versions: tg.all }, totals: tot, goals, pacing, campaigns: camps,
      recommendations: recs, blended: { cost_metric: costKey, cost: r1(blended.cost), quality_metric: qualKey, quality: r3(blended.quality), reg_rate: r3(blended.reg_rate) },
      bottlenecks, drivers, funnel, checkins: checkStats, daily_unique_visitors, quality: T._quality, S };
  }
  function pct(x) { return x == null ? 'n/a' : (Math.round(x * 1000) / 10) + '%'; }

  // ---------- generic query over enriched tables ----------
  function enriched(T, asOf, ctx) {
    const S = snapshot(T, asOf), cname = new Map(T.campaigns.map(c => [c.campaign_id, c.campaign_name]));
    const visit = S.visitors, regP = new Set(S.regExt.map(r => r.person_id));
    const cn = id => cname.get(id) || (id ? id : 'Walk-in / unattributed');
    return {
      people: S.people.map(p => Object.assign({}, p, { first_campaign_name: cn(p.first_campaign_id), is_registered: regP.has(p.person_id), is_verified_visitor: visit.has(p.person_id) })),
      registrations: S.regs.map(r => ({ registration_id: r.registration_id, person_id: r.person_id, person_type: r.person_type, campaign_id: r.campaign_id, campaign_name: cn(r.campaign_id), registered_at: r.registered_at, status_as_of: r.status, visited: visit.has(r.person_id) })),
      reg_history: T.reg_history.filter(h => le(h.effective_at, S.end)).map(h => Object.assign({}, h, { campaign_name: cn(h.campaign_id) })),
      checkins: S.checkinsAll.map(c => Object.assign({}, c, { person_type: S.ptype.get(c.person_id) || 'unknown', campaign_name: c.campaign_id ? cn(c.campaign_id) : 'unattributed' })),
      interactions: S.inter.map(i => Object.assign({}, i, { campaign_name: cn(i.campaign_id), person_type: S.ptype.get(i.person_id) || 'unknown' })),
      daily: S.daily.map(d => Object.assign({}, d, { campaign_name: cn(d.campaign_id) })),
      campaigns: T.campaigns.map(c => Object.assign({}, c, (ctx && ctx.mgmt || {})[c.campaign_id] || {})),
      targets: T.targets.filter(t => le(t.effective_at, S.end)), tasks: (ctx && ctx.tasks) || []
    };
  }
  function fieldVal(row, f) {
    const m = /^(date|week|month)\((\w+)\)$/.exec(f); if (!m) return row[f];
    const v = row[m[2]]; if (v == null) return null; const s = String(v).slice(0, 10);
    return m[1] === 'date' ? s : m[1] === 'week' ? weekStart(s) : s.slice(0, 7);
  }
  function match(row, flt) {
    const v = fieldVal(row, flt.field), x = flt.value;
    switch (flt.op) {
      case 'eq': return String(v) === String(x); case 'neq': return String(v) !== String(x);
      case 'gt': return v != null && (typeof v === 'number' ? v > +x : String(v) > String(x));
      case 'gte': return v != null && (typeof v === 'number' ? v >= +x : String(v) >= String(x));
      case 'lt': return v != null && (typeof v === 'number' ? v < +x : String(v) < String(x));
      case 'lte': return v != null && (typeof v === 'number' ? v <= +x : String(v) <= String(x));
      case 'in': return (Array.isArray(x) ? x : [x]).map(String).includes(String(v));
      case 'contains': return v != null && String(v).toLowerCase().includes(String(x).toLowerCase());
      case 'is_null': return v == null || v === ''; case 'not_null': return v != null && v !== '';
      default: throw new Error('Unknown filter op ' + flt.op);
    }
  }
  function query(T, spec, asOf, ctx) {
    const E = enriched(T, asOf, ctx); const rows0 = E[spec.table];
    if (!rows0) throw new Error(`Unknown table "${spec.table}". Available: ${Object.keys(E).join(', ')}`);
    const fields = rows0.length ? Object.keys(rows0[0]) : [];
    for (const f of (spec.filters || []).map(x => x.field).concat(spec.group_by || [], spec.agg && spec.agg.field ? [spec.agg.field] : [])) {
      const base = (/^(?:date|week|month)\((\w+)\)$/.exec(f) || [])[1] || f; if (rows0.length && !fields.includes(base)) throw new Error(`Unknown field "${base}" in ${spec.table}. Fields: ${fields.join(', ')}`);
    }
    const rows = rows0.filter(r => (spec.filters || []).every(f => match(r, f)));
    const agg = spec.agg || { fn: 'count' }; const gb = spec.group_by || [];
    const groups = new Map();
    for (const r of rows) { const k = JSON.stringify(gb.map(g => fieldVal(r, g))); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    const red = arr => { const vals = arr.map(r => r[agg.field]).filter(v => v != null && v !== '');
      switch (agg.fn) { case 'count': return arr.length; case 'count_distinct': return new Set(vals.map(String)).size; case 'sum': return vals.reduce((a, b) => a + +b, 0);
        case 'avg': return vals.length ? r3(vals.reduce((a, b) => a + +b, 0) / vals.length) : null; case 'min': return vals.length ? vals.reduce((a, b) => a < b ? a : b) : null;
        case 'max': return vals.length ? vals.reduce((a, b) => a > b ? a : b) : null; case 'list': return arr.slice(0, 25); default: throw new Error('Unknown agg ' + agg.fn); } };
    let out = [...groups.entries()].map(([k, arr]) => { const o = {}; JSON.parse(k).forEach((v, i) => o[gb[i]] = v); o.value = red(arr); return o; });
    if (!gb.length && agg.fn !== 'list') out = [{ value: red(rows) }];
    if (gb.length) out.sort((a, b) => spec.sort === 'key' ? (JSON.stringify(gb.map(g => a[g])) < JSON.stringify(gb.map(g => b[g])) ? -1 : 1) : (b.value - a.value));
    const lim = Math.min(spec.limit || 50, 200);
    return { table: spec.table, as_of: asOf, matched_rows: rows.length, groups: out.length, result: out.slice(0, lim), truncated: out.length > lim };
  }

  const api = { ID, TIME, TABLES, load, applyOps, compute, weekly: (T, asOf, cid) => weekly(T, snapshot(T, asOf), asOf, cid), query, enriched, addDays, diffDays, weekStart, DEFAULT_SETTINGS, pct };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof window !== 'undefined' ? window : globalThis);
