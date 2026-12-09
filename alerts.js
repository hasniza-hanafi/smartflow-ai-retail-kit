/* ════════════════════════════════════════════════════════════════════════════
   SmartFlow AI · Component 3: Alerts & Recommendations
   ----------------------------------------------------------------------------
   Input : one zone-metrics object per second from component 2 (processing.js).
   Output: alert objects (data dictionary, section 14b) and their changes.

   Usage:
     const alerts = SmartFlowAlerts.create();
     const changes = alerts.evaluate(metrics);   // [{ kind: 'raised' | 'resolved', alert }]
     alerts.takeAction(t)   // operator pressed the alert's action button → returns { alert, command } or null
     alerts.acknowledge(t)  // operator acknowledged the top alert
     alerts.list()          // all alerts from the last 10 minutes
     alerts.lastSpill       // the most recent queue-spill alert (for the replay panel)

   How it decides:
     • Each rule has an "on" condition and an "off" condition, each of which must
       hold for a few seconds. One person stepping over a line never raises an alert.
     • An alert lives through: active → actioned / acknowledged → resolved.
     • The recommendation fits the situation and steps up while the alert is active:
       a counter still closed → "open the next counter"; all 4 open → "send staff to manage the line".
     • A zone whose camera is offline is not monitored: alerts that depend on it are neither raised nor
       resolved until the camera is back, so a dead camera never causes a false alarm or a false "all clear".
     • SmartFlowAlerts.recommend(alert, metrics) can be replaced, e.g. to ask an AI
       model for the wording; return { key, action, text } (text optional).

   To replace this file with your own: keep the same functions and alert format.
   ════════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  const RULES = {
    holdS: 3,              // a condition must last this long before an alert is raised or resolved
    spillMin: 2,           // queue spill: at least this many people from the line standing in the Entrance
    buildAt: 8,            // line building: this many in line (and no spill)
    buildClearBelow: 6,    // ...resolved when the line is shorter than this
    deskWaiting: 4,        // desks overloaded: this many waiting with both desks busy
    deskLongWaitS: 60,     // ...or someone has waited this long
    keepResolvedS: 600,    // keep resolved alerts in the list for 10 minutes
    escalateS: 20,         // a counter was opened but the problem is still there after this long: ask again (next counter, or manage the line)
    walkwayHoldS: 14,     // walkway blocked: a group must stand in a walkway this long (people often stop briefly)
    cameraHoldS: 2,        // camera offline: raised this long after processing.js marks it offline (which already waits 5 s)
    capacity: 50,          // store capacity (people); set by the store manager on the dashboard
    nearCapacity: 0.9,     // near capacity from 90% of capacity
    nearClearBelow: 0.85,  // ...cleared below 85%
    overClearBelow: 0.9,   // over capacity cleared below 90%
  };

  const SEVERITY = { queue_spill: 'high', capacity_over: 'high', camera_offline: 'medium', walkway_blocked: 'medium', queue_building: 'medium', capacity_near: 'medium', desk_busy: 'medium' };
  const ORDER = { queue_spill: 0, capacity_over: 1, camera_offline: 2, walkway_blocked: 3, queue_building: 4, capacity_near: 5, desk_busy: 6 };
  // zones each alert depends on: while any of their cameras is offline the alert is frozen (not raised, not resolved)
  const NEEDS = { queue_spill: ['checkout', 'entrance'], queue_building: ['checkout', 'entrance'], desk_busy: ['consult'], walkway_blocked: ['device', 'entrance'] };

  // Default, rule-based recommendation. Replace SmartFlowAlerts.recommend to customise.
  function recommend(alert, m) {
    const L = m.lanes || {}, open = L.open ?? (L.lane2_open ? 2 : 1), total = L.total ?? 2, more = open < total;
    if (alert.type === 'queue_spill') return more ? { key: 'reco_open_lane', action: 'open_lane' } : { key: 'reco_all_open', action: null };
    if (alert.type === 'queue_building') return more ? { key: 'reco_ready_lane', action: 'open_lane' } : { key: 'reco_guide_line', action: null };
    if (alert.type === 'desk_busy') return { key: 'reco_desk_help', action: null };
    if (alert.type === 'walkway_blocked') return { key: 'reco_walkway', action: null };
    if (alert.type === 'camera_offline') return { key: 'reco_camera', action: null };
    if (alert.type === 'capacity_near') return { key: 'reco_capacity_near', action: null };
    if (alert.type === 'capacity_over') return m.store && m.store.entry_paused ? { key: 'reco_capacity_paused', action: null } : { key: 'reco_capacity_over', action: 'pause_entry' };
    return { key: '', action: null };
  }

  function create(opts = {}) {
    const R = Object.assign({}, RULES, opts.rules || {});
    let alerts, cand, seq, lastSpill, lastT;

    function reset() { alerts = []; cand = {}; seq = 0; lastSpill = null; lastT = null; }
    reset();

    function refresh(a, m) {   // live numbers, peaks and recommendation of an alert
      const L = m.lanes || {}, open = L.open ?? (L.lane2_open ? 2 : 1);
      a.params = { queue: m.queue.length, in_entrance: m.queue.in_entrance, waiting: m.desks.waiting, longest_wait_s: m.desks.longest_wait_s || 0,
                   lanes_open: open, lanes_total: L.total ?? 2, next_lane: Math.min(open + 1, L.total ?? 2),
                   inside: m.store.inside_now, capacity: R.capacity, pct: Math.round(100 * m.store.inside_now / R.capacity), partial: !!m.store.partial };
      if (a.type === 'walkway_blocked') {
        const g = biggest(m.gatherings, a.key);
        if (g) { a.params.area = g.area; a.params.size = g.size; a.params.x = g.x; a.params.y = g.y; } else Object.assign(a.params, a.lastGroup || {});
        if (g) a.lastGroup = { area: g.area, size: g.size, x: g.x, y: g.y };
        a.params.mins = Math.max(0, Math.round((m.t - a.started_at) / 1000));
      }
      if (a.type === 'camera_offline') {
        const c = (m.cameras || []).find(q => q.camera_id === a.key) || {};
        a.params.camera = a.key; a.params.zone = c.zone_id; a.params.offline_since = c.offline_since ?? a.started_at;
      }
      a.peak.queue = Math.max(a.peak.queue, m.queue.length);
      a.peak.in_entrance = Math.max(a.peak.in_entrance, m.queue.in_entrance);
      a.peak.waiting = Math.max(a.peak.waiting, m.desks.waiting);
      a.peak.inside = Math.max(a.peak.inside || 0, m.store.inside_now);
      const rec = global.SmartFlowAlerts.recommend(a, m) || {};
      a.recommendation = rec.key || ''; a.action = rec.action || null;
      // still not fixed some time after staff acted: raise it again, so the next step (another counter) is asked for
      if (a.status === 'actioned' && a.action && a.action_taken_at != null && m.t - a.action_taken_at >= R.escalateS * 1000) { a.status = 'active'; a.escalations = (a.escalations || 0) + 1; }
      // a queue alert that was acknowledged (staff sent to open a counter) but is still there 20 s later asks again, while a counter is still closed
      if (a.status === 'acknowledged' && (a.type === 'queue_spill' || a.type === 'queue_building') && a.action && a.action_taken_at != null && m.t - a.action_taken_at >= R.escalateS * 1000) { a.status = 'active'; a.escalations = (a.escalations || 0) + 1; }
      if (rec.text) a.recommendation_text = rec.text; else delete a.recommendation_text;
    }

    function raise(type, since, m, key) {
      const a = { alert_id: `A-${String(++seq).padStart(3, '0')}`, type, key: key || '', severity: SEVERITY[type], status: 'active',
                  started_at: since, raised_at: m.t, action_taken_at: null, action_taken: null, resolved_at: null,
                  params: {}, peak: { queue: 0, in_entrance: 0, waiting: 0 }, recommendation: '', action: null };
      refresh(a, m);
      alerts.push(a);
      if (type === 'queue_spill') lastSpill = a;
      return a;
    }

    // one rule: "on" must hold for `hold` seconds to raise, "off" must hold for holdS to resolve.
    // key: one alert per key (e.g. one per camera). Rules whose zones are not monitored are frozen.
    function rule(type, on, off, m, changes, key = '', hold = R.holdS) {
      const open = alerts.find(a => a.type === type && a.key === key && a.status !== 'resolved');
      const c = cand[type + '|' + key] = cand[type + '|' + key] || { on: null, off: null };
      if (blind(type, m)) { c.on = null; c.off = null; if (open) refresh(open, m); return; }
      if (!open) {
        c.off = null;
        if (!on) { c.on = null; return; }
        if (c.on == null) c.on = m.t;
        if (m.t - c.on >= hold * 1000) { changes.push({ kind: 'raised', alert: raise(type, c.on, m, key) }); c.on = null; }
      } else {
        c.on = null;
        refresh(open, m);
        if (!off) { c.off = null; return; }
        if (c.off == null) c.off = m.t;
        if (m.t - c.off >= R.holdS * 1000) { open.status = 'resolved'; open.resolved_at = c.off; c.off = null; changes.push({ kind: 'resolved', alert: open }); }
      }
    }
    function blind(type, m) {          // a zone this alert needs has no working camera
      const need = NEEDS[type]; if (!need || !Array.isArray(m.cameras)) return false;
      return m.cameras.some(c => !c.online && need.includes(c.zone_id));
    }
    function biggest(list, area) { return (list || []).filter(g => !area || g.area === area).sort((a, b) => b.size - a.size)[0] || null; }

    function evaluate(m) {
      if (lastT != null && m.t < lastT - 5000) reset();     // camera clock went back: the demo restarted
      lastT = m.t;
      const changes = [];
      const spillOpen = () => alerts.some(a => a.type === 'queue_spill' && a.status !== 'resolved');
      rule('queue_spill', m.queue.in_entrance >= R.spillMin, m.queue.in_entrance === 0, m, changes);
      rule('queue_building', m.queue.length >= R.buildAt && !spillOpen(), m.queue.length < R.buildClearBelow || spillOpen(), m, changes);
      const longWait = (m.desks.longest_wait_s || 0) >= R.deskLongWaitS;
      rule('desk_busy', (m.desks.waiting >= R.deskWaiting && m.desks.busy === 2) || (longWait && m.desks.waiting >= 2),
           m.desks.waiting < R.deskWaiting - 1 && !longWait, m, changes);
      // a group standing in a walkway (one alert per walkway)
      for (const area of ['main_aisle', 'entrance_walk']) {
        const g = biggest(m.gatherings, area);
        rule('walkway_blocked', !!g, !g, m, changes, area, R.walkwayHoldS);
      }
      // a camera stopped sending (one alert per camera)
      for (const c of m.cameras || []) rule('camera_offline', !c.online, c.online, m, changes, c.camera_id, R.cameraHoldS);
      // more people inside than the store's capacity. With a camera offline the count is a minimum,
      // so an over-capacity alert can still be raised but is not cleared until every camera is back.
      const inside = m.store.inside_now, cap = R.capacity, partial = !!m.store.partial;
      rule('capacity_over', inside >= cap, inside < cap * R.overClearBelow && !partial, m, changes);
      const overOpen = alerts.some(a => a.type === 'capacity_over' && a.status !== 'resolved');
      rule('capacity_near', inside >= cap * R.nearCapacity && inside < cap && !overOpen, (inside < cap * R.nearClearBelow && !partial) || overOpen, m, changes);
      alerts = alerts.filter(a => a.status !== 'resolved' || m.t - a.resolved_at < R.keepResolvedS * 1000);
      return changes;
    }

    const active = () => alerts.filter(a => a.status !== 'resolved').sort((a, b) => ORDER[a.type] - ORDER[b.type]);
    const top = () => active().find(a => a.status === 'active');

    // operator pressed the action button on the top alert: returns the command for the store (or null)
    function takeAction(t) {
      const a = top(); if (!a || !a.action) return null;
      const command = a.action === 'open_lane2' ? 'open_lane_2' : a.action;
      for (const o of active()) if (o.status === 'active' && o.action === a.action) { o.status = 'actioned'; o.action_taken_at = t; o.action_taken = a.action; }
      return { alert: a, command };
    }
    function acknowledge(t) {
      const a = top(); if (!a) return null;
      a.status = 'acknowledged'; a.action_taken_at = t; a.action_taken = 'acknowledge';
      return { alert: a };
    }

    // the store manager changes the capacity on the dashboard
    function setCapacity(n) { n = Math.round(+n); if (n >= 1) R.capacity = n; return R.capacity; }

    return { evaluate, takeAction, acknowledge, reset, active, setCapacity, list: () => alerts.slice(), get lastSpill() { return lastSpill; }, rules: R };
  }

  global.SmartFlowAlerts = { create, recommend, RULES };
})(typeof window !== 'undefined' ? window : globalThis);
