/* AI Growth Analyst — tool definitions + model providers (Claude via artifact `sample`, or Gemini API key when self-hosted). */
(function () {
  'use strict';
  const A = window.AI = {};

  A.system = (ctx) => `You are the embedded AI Growth Analyst & Copilot inside "CampusFest Growth Center", the command center for Challenge A (attendee growth) of a college festival.
Today in the app the selected AS-OF DATE is ${ctx.asOf} (end of day, IST). Event: ${ctx.event}. Data source: ${ctx.source}.

RULES
1. Ground every number in a tool result from THIS conversation turn (always refresh after edits or date changes). Never use generic marketing knowledge as if it were data. If you have not called a tool for a figure, call one.
2. For arithmetic (ratios, sums, % changes, reallocations) call the calculate tool; do not do mental math.
3. Separate EVIDENCE (from tools/data) from ASSUMPTIONS (settings like show-rate assumption, benchmarks, your judgement). Label assumptions explicitly.
4. If the data cannot answer (e.g. demographics, college names, ticket revenue, causal uplift, sponsor money, anything not in get_data_catalog), say so plainly, explain what data would be needed, and offer the closest answer the data does support.
5. Definitions: "visitors" = distinct external people with an admitted+verified check-in; registrations goal counts distinct external people with a registration; anonymous counts (impressions, clicks, sessions, form starts, reach) are events, not people; campaign attribution is a recorded source relationship, not proof of causality.
6. Respect the as-of date: no later outcome may be used for an earlier snapshot. If the user asks about another date, pass as_of to the tools.
7. To turn insights into execution, use propose_task or propose_campaign_change. These only create a proposal card — the user must click Confirm. Never claim a task was created until you see a confirmation note in the conversation.
8. Be concise and decision-oriented: lead with the answer, then 2-5 bullets of supporting numbers (cite the tool/table), then a recommended next step. Use INR (Rs) and Indian number formatting. Use markdown bullets/tables sparingly.
9. When evidence is thin (small samples < 20 registrations, pre-event visitor projections, short windows), state your confidence level.`;

  const S = (props, req) => ({ type: 'object', properties: props, required: req || [] });
  const asOf = { as_of: { type: 'string', description: 'YYYY-MM-DD snapshot date; defaults to the dashboard as-of date' } };
  A.toolDefs = [
    { name: 'get_overview', description: 'Headline KPIs vs active targets, pacing, projections (with their basis), budget burn, check-in quality stats and phase for a date.', schema: S(asOf) },
    { name: 'get_campaign_metrics', description: 'Per-campaign funnel and efficiency: spend, impressions, clicks, sessions, form starts, identified people, registrations, confirmed, cancelled, waitlisted, verified visitors, opt-outs, email stats, rates (ctr, reg_rate, confirm_rate, show_rate, visit_per_reg, optout_rate), unit costs (cpl, cpr, cost_per_confirmed, cpv), management fields (status, plan budget, targets). Optionally filter by campaign name or id.', schema: S(Object.assign({ campaign: { type: 'string', description: 'Campaign name or id (optional)' } }, asOf)) },
    { name: 'get_recommendations', description: 'Rules-engine verdicts (SCALE / CUT / CHANGE / MAINTAIN / INSUFFICIENT DATA) per campaign with numeric reasons and the thresholds in force.', schema: S(asOf) },
    { name: 'get_diagnostics', description: 'Full funnel, each campaign\'s weakest funnel stage vs blended, and drivers of change (registrations last 14 days vs prior 14 days by campaign).', schema: S(asOf) },
    { name: 'get_timeseries', description: 'Weekly series (week starting Monday) of one metric: people, regs, confirmations, cancellations, spend, visitors, optouts, clicks, impressions. Optionally for one campaign.', schema: S(Object.assign({ metric: { type: 'string' }, campaign: { type: 'string' } }, asOf), ['metric']) },
    { name: 'query_data', description: 'Flexible query over de-duplicated, as-of-filtered tables. Tables: people, registrations (status_as_of, visited), reg_history, checkins (result, verification, source, person_type), interactions (event_type), daily (marketing rows), campaigns, targets, tasks. filters: [{field, op(eq|neq|gt|gte|lt|lte|in|contains|is_null|not_null), value}]. group_by: up to 2 fields; may use date(f), week(f), month(f). agg: {fn: count|count_distinct|sum|avg|min|max|list, field}. sort: "value" (default, desc) or "key".', schema: S(Object.assign({ table: { type: 'string' }, filters: { type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, op: { type: 'string' }, value: {} } } }, group_by: { type: 'array', items: { type: 'string' } }, agg: { type: 'object', properties: { fn: { type: 'string' }, field: { type: 'string' } } }, sort: { type: 'string' }, limit: { type: 'number' } }, asOf), ['table']) },
    { name: 'get_data_catalog', description: 'What data exists (tables, fields, coverage, row counts, duplicates removed, edits applied) and what is NOT available. Call this when unsure whether the data can answer a question.', schema: S({}) },
    { name: 'list_tasks', description: 'Tasks in the management tool, optionally filtered.', schema: S({ status: { type: 'string' }, campaign: { type: 'string' }, owner: { type: 'string' } }) },
    { name: 'propose_task', description: 'Propose a new task. Shows a card the user must confirm. Use for turning an insight into an action.', schema: S({ title: { type: 'string' }, campaign: { type: 'string' }, owner_name: { type: 'string' }, due_date: { type: 'string', description: 'YYYY-MM-DD' }, priority: { type: 'string', description: 'high|medium|low' }, rationale: { type: 'string', description: 'Data-backed reason' } }, ['title', 'rationale']) },
    { name: 'propose_campaign_change', description: 'Propose changing a campaign\'s management fields (status active|paused|stopped|planned, plan_budget_inr, target_regs, target_visitors, notes). Shows a card the user must confirm.', schema: S({ campaign: { type: 'string' }, status: { type: 'string' }, plan_budget_inr: { type: 'number' }, target_regs: { type: 'number' }, target_visitors: { type: 'number' }, notes: { type: 'string' }, rationale: { type: 'string' } }, ['campaign', 'rationale']) },
    { name: 'simulate_reallocation', description: 'Estimate the effect of moving budget between campaigns using each campaign\'s observed unit cost (cpv post-event, cost per confirmed pre-event) with a diminishing-returns factor on the receiving side. Returns estimate + explicit assumptions.', schema: S(Object.assign({ from: { type: 'string' }, to: { type: 'string' }, amount_inr: { type: 'number' }, diminishing_factor: { type: 'number', description: 'Marginal efficiency of extra spend vs average, default 0.7' } }, asOf), ['from', 'to', 'amount_inr']) },
    { name: 'calculate', description: 'Evaluate an arithmetic expression exactly. Supports + - * / ( ) and functions round, min, max, abs, sqrt, pow.', schema: S({ expression: { type: 'string' } }, ['expression']) },
    { name: 'get_growth_plan', description: 'The 2026 Bengaluru growth plan model (base and stretch): per-channel volumes, conversion assumptions, spend, projected visitors, capacity check, and its five ranked strategies with KPIs and thresholds.', schema: S({}) }
  ];

  // execution is delegated to the app (window.App.tools)
  const exec = async (name, input) => {
    const fn = window.App.tools[name]; if (!fn) throw new Error('Unknown tool ' + name);
    const res = await fn(input || {}); return res;
  };

  A.run = async function (history, ctx, onText, onTool, signal) {
    const provider = window.App.provider();
    if (provider.kind === 'claude') {
      const tools = A.toolDefs.map(t => ({ name: t.name, description: t.description, inputSchema: t.schema,
        execute: async (input) => { onTool(t.name, input); try { const r = await exec(t.name, input); return trim(r); } catch (e) { return { error: String(e.message || e) }; } } }));
      const msgs = [{ role: 'user', content: A.system(ctx) + '\n\n(Conversation follows. Answer the last user message.)' }, { role: 'assistant', content: 'Understood. I will ground answers in tool results.' }].concat(history);
      const res = await provider.sample(msgs, { tools, cache: false, signal, onText: ({ text }) => onText(text) });
      return res.text;
    }
    if (provider.kind === 'gemini' || provider.kind === 'gemini-server') return gemini(provider, history, ctx, onText, onTool, signal);
    throw Object.assign(new Error('No AI provider available'), { code: 'no_provider' });
  };

  function trim(r) { const s = JSON.stringify(r); return s.length > 24000 ? { note: 'Result truncated to fit; narrow your query.', partial: s.slice(0, 24000) } : r; }

  function gSchema(s) { // Gemini-compatible schema
    if (!s || typeof s !== 'object') return s; const o = {};
    for (const [k, v] of Object.entries(s)) {
      if (k === 'type') o.type = String(v).toUpperCase();
      else if (k === 'properties') o.properties = Object.fromEntries(Object.entries(v).map(([p, d]) => [p, Object.keys(d).length ? gSchema(d) : { type: 'STRING' }]));
      else if (k === 'items') o.items = gSchema(v); else if (k === 'required') { if (v.length) o.required = v; } else o[k] = v;
    }
    return o;
  }
  async function gemini(p, history, ctx, onText, onTool, signal) {
    const contents = history.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const decl = A.toolDefs.map(t => ({ name: t.name, description: t.description, parameters: gSchema(t.schema) }));
    for (let i = 0; i < 10; i++) {
      const endpoint = p.kind === 'gemini-server' ? '/api/gemini' : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.model)}:generateContent`;
      const headers = { 'Content-Type': 'application/json' }; if (p.kind !== 'gemini-server') headers['x-goog-api-key'] = p.key;
      const r = await fetch(endpoint, {
        method: 'POST', headers, signal,
        body: JSON.stringify({ systemInstruction: { parts: [{ text: A.system(ctx) }] }, contents, tools: [{ functionDeclarations: decl }], generationConfig: { temperature: 0.2 } }) });
      if (!r.ok) throw new Error('Gemini error ' + r.status + ': ' + (await r.text()).slice(0, 300));
      const j = await r.json(); const parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
      const calls = parts.filter(x => x.functionCall);
      if (!calls.length) { const text = parts.filter(x => !x.thought).map(x => x.text || '').join(''); if (!text.trim()) throw new Error('Gemini returned no answer (' + (j.candidates?.[0]?.finishReason || 'unknown reason') + ')'); onText(text); return text; }
      contents.push({ role: 'model', parts });
      const resp = [];
      for (const c of calls) { onTool(c.functionCall.name, c.functionCall.args); let out; try { out = trim(await exec(c.functionCall.name, c.functionCall.args || {})); } catch (e) { out = { error: String(e.message || e) }; }
        resp.push({ functionResponse: { name: c.functionCall.name, ...(c.functionCall.id ? {id:c.functionCall.id} : {}), response: { result: out } } }); }
      contents.push({ role: 'user', parts: resp });
    }
    return 'Stopped after 10 tool rounds without a final answer. Please narrow the question.';
  }
})();
