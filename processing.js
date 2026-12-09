/* ════════════════════════════════════════════════════════════════════════════
   SmartFlow AI · Component 2: Visitor Flow Processing Engine
   ----------------------------------------------------------------------------
   Input : the camera feed from component 1 (smartflow-footfall.html).
           Uses ONLY what a real camera system has: the noisy detections.
           It never reads the simulator's ground truth, door events or status counts.
           (The one exception: how many checkout lanes are open comes from the till system.)
   Output: one "zone metrics" object per second of camera time
           (data dictionary, section 14a), passed to onMetrics().

   Usage:
     const proc = SmartFlowProcessing.create({ onMetrics: m => ..., onLayout: l => ... });
     proc.ingest(message);   // every message from the camera feed
     proc.reset();

   Steps for every frame of detections:
     1. Drop weak detections (confidence below 0.70: shadows, posters, reflections).
     2. Follow each tracker ID as a "track"; count it as a person only after 3 frames.
     3. Smooth its position and work out its speed over the last 1.2 s.
     4. Keep a track alive for 1.2 s after it was last seen (covers missed frames).
     5. Use the floor plan to decide what each person is doing (line, Entrance, desk...).
     6. Count doors: a track that starts at the front door walked in; one that ends at a door walked out.
     7. Once per second, add it all up into one zone-metrics object.
     Also checked every second:
     • Camera health: each working camera reports a heartbeat every frame. No heartbeat for 5 s = offline;
       its zone is marked as not monitored and the totals as incomplete.
     • Walkway gatherings: 4 or more people standing still within 1.5 m of each other in a walkway
       (not in a line, not at a desk) form a group that may be blocking the way.

   To replace this engine with your own: keep create() / ingest() and the metrics format.
   ════════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  // Settings and store layout facts used by the rules (metres, same floor plan as the camera demo)
  const CFG = {
    minConfidence: 0.70,      // most false detections score 0.40 to 0.60
    confirmFrames: 3,         // seen in 3 frames before it counts as a person
    lostAfterS: 1.2,          // close a track not seen for this long
    smoothing: 0.5,           // 0 = raw positions, closer to 1 = smoother
    speedWindowS: 1.2,        // window used to judge if someone is standing still
    stillSpeed: 0.7,          // m/s; slower than this = standing
    queueGraceS: 2.5,         // a line member who steps forward stays "in line" for this long
    emitEveryS: 1,            // one metrics object per second of camera time
    entranceY: 6,             // the Entrance zone starts at y = 6 m
    lanes: [                  // floor area of each checkout line (4 counters; only lane 1 runs out into the Entrance)
      { lane: 1, x0: 1.3, x1: 2.3, y0: 2.4, y1: 13.6 },
      { lane: 2, x0: 2.5, x1: 3.5, y0: 2.4, y1: 5.6 },
      { lane: 3, x0: 3.7, x1: 4.7, y0: 2.4, y1: 5.6 },
      { lane: 4, x0: 4.9, x1: 5.9, y0: 2.4, y1: 5.6 },
    ],
    waitArea: { x0: 13, x1: 19, y0: 3.5, y1: 5.5 },                       // in front of the consultation desks
    seats: [{ desk: 1, x: 14.1, y: 2.35 }, { desk: 2, x: 17.5, y: 2.35 }],  // customer seat at each desk
    seatRadius: 0.6,
    cameraOfflineS: 5,        // no heartbeat for this long = camera offline
    walkways: [               // areas people should walk through, not stand in (metres)
      { id: 'main_aisle', x0: 6.3, x1: 19.7, y0: 9.4, y1: 10.4 },          // between the two rows of phone tables
      { id: 'entrance_walk', x0: 2.6, x1: 5.8, y0: 6.6, y1: 13.2 },        // from the front door into the store
    ],
    gatherMin: 4,             // this many people standing close together = a group
    gatherRadius: 1.5,        // ...all within this many metres of the group's centre person
    frontDoor: { x0: 1.8, x1: 5.2, y0: 12.4 },     // tracks that start or end here walked in / out the front door
    exitDoor: { x1: 1.2, y0: 2.2, y1: 4.6 },       // tracks that end here left by the exit door
  };

  const DEFAULT_ZONES = [
    { zone_id: 'entrance', zone_name: 'Entrance', camera_id: 'CAM-01', x_m: 0, y_m: 6, width_m: 6, depth_m: 8 },
    { zone_id: 'device', zone_name: 'Device Zone', camera_id: 'CAM-02', x_m: 6, y_m: 6, width_m: 14, depth_m: 8 },
    { zone_id: 'access', zone_name: 'Accessories Zone', camera_id: 'CAM-03', x_m: 6, y_m: 0, width_m: 6, depth_m: 6 },
    { zone_id: 'consult', zone_name: 'Consultation & Sign-up', camera_id: 'CAM-04', x_m: 12, y_m: 0, width_m: 8, depth_m: 6 },
    { zone_id: 'checkout', zone_name: 'Checkout', camera_id: 'CAM-05', x_m: 0, y_m: 0, width_m: 6, depth_m: 6 },
  ];

  const inBox = (p, b) => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;
  const atFront = p => p.y >= CFG.frontDoor.y0 && p.x >= CFG.frontDoor.x0 && p.x <= CFG.frontDoor.x1;
  const atExit = p => p.x <= CFG.exitDoor.x1 && p.y >= CFG.exitDoor.y0 && p.y <= CFG.exitDoor.y1;
  const pad = (n, l = 2) => String(n).padStart(l, '0');
  const iso = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`; };

  function create(opts = {}) {
    const onMetrics = opts.onMetrics || (() => {});
    const onLayout = opts.onLayout || (() => {});
    let tracks, now, lastEmit, entries, exits, visits, lanesOpen, entryPaused, zones, camSeen, camSince, health;

    function reset() {
      tracks = new Map(); now = 0; lastEmit = 0; entries = 0; exits = 0; visits = []; lanesOpen = 1; entryPaused = false; camSeen = {}; camSince = {}; health = false;
      zones = DEFAULT_ZONES.slice();
    }
    reset();

    const camOf = zoneId => { const z = zones.find(q => q.zone_id === zoneId); return z ? z.camera_id : null; };
    const camOnline = cam => !health || !cam || (camSeen[cam] != null && now - camSeen[cam] <= CFG.cameraOfflineS * 1000);
    function speedOf(tr) {
      const h = tr.hist;
      if (h.length < 2 || h[h.length - 1].t - h[0].t < 600) return Infinity;   // not enough history yet: treat as moving
      const a = h[0], b = h[h.length - 1];
      return Math.hypot(b.x - a.x, b.y - a.y) / ((b.t - a.t) / 1000);
    }

    // a track has disappeared: if it vanished at a door, that person walked out
    function closeTrack(tr) {
      if (!tr.confirmed) return;                       // never confirmed = probably a false detection
      if (!camOnline(camOf(tr.zone))) return;          // lost because its camera went offline, not because they left
      if (atFront(tr) || atExit(tr)) {
        exits++;
        if (tr.entered) { visits.push((tr.last - tr.first) / 1000); if (visits.length > 40) visits.shift(); }
      }
    }

    function onDetections(rows, cameras, ts) {
      rows = rows || [];
      const t = Date.parse(rows.length ? rows[0].timestamp : ts);
      if (!isFinite(t)) return;
      if (now && t < now - 5000) reset();              // camera clock jumped back: the demo restarted
      now = t;
      if (Array.isArray(cameras)) {                    // heartbeats: every camera that is working reports each frame
        if (!health) { health = true; for (const z of zones) if (z.camera_id) camSeen[z.camera_id] = t; }
        for (const c of cameras) camSeen[c] = t;
        for (const z of zones) {                        // remember when each camera went quiet
          const c = z.camera_id; if (!c) continue;
          if (!camOnline(c)) { if (camSince[c] == null) camSince[c] = camSeen[c]; } else camSince[c] = null;
        }
      }
      for (const r of rows) {
        if (r.detection_confidence < CFG.minConfidence) continue;                       // step 1
        let tr = tracks.get(r.visitor_id);
        if (!tr) {                                                                         // step 2
          tr = { id: r.visitor_id, x: r.pos_x_m, y: r.pos_y_m, first: t, last: t, frames: 0, hist: [], zone: r.zone_id, zoneSince: t,
                 start: { x: r.pos_x_m, y: r.pos_y_m }, confirmed: false, entered: false, waitSince: null, queueSeen: -1e15 };
          tracks.set(r.visitor_id, tr);
        }
        const k = CFG.smoothing;                                                           // step 3
        tr.x = tr.frames ? k * tr.x + (1 - k) * r.pos_x_m : r.pos_x_m;
        tr.y = tr.frames ? k * tr.y + (1 - k) * r.pos_y_m : r.pos_y_m;
        tr.frames++; tr.last = t;
        if (r.zone_id !== tr.zone) { tr.zone = r.zone_id; tr.zoneSince = t; }
        tr.hist.push({ t, x: tr.x, y: tr.y });
        while (tr.hist.length && t - tr.hist[0].t > CFG.speedWindowS * 1000) tr.hist.shift();
        if (!tr.confirmed && tr.frames >= CFG.confirmFrames) {
          tr.confirmed = true;
          if (atFront(tr.start)) { tr.entered = true; entries++; }                         // step 6: a new person at the front door walked in
        }
      }
      for (const tr of [...tracks.values()]) if (now - tr.last > CFG.lostAfterS * 1000) { closeTrack(tr); tracks.delete(tr.id); }   // step 4
      if (!rows.length && now - lastEmit < CFG.emitEveryS * 1000) return;
      if (now - lastEmit >= CFG.emitEveryS * 1000) { lastEmit = now; onMetrics(compute()); }                                       // step 7
    }

    // step 5 and 7: decide what each person is doing and add it all up
    function compute() {
      const people = [], zoneStats = {};
      for (const z of zones) zoneStats[z.zone_id] = { occupancy: 0, dwellSum: 0 };
      const queue = { length: 0, lane1: 0, lane2: 0, lane3: 0, lane4: 0, in_entrance: 0 };
      const desks = { waiting: 0, longest_wait_s: 0, busy: 0 };
      const busySeat = [false, false], loiter = [];
      for (const tr of tracks.values()) {
        if (!tr.confirmed) continue;
        const p = { x: tr.x, y: tr.y }, still = speedOf(tr) < CFG.stillSpeed;
        let role = 'walk';
        const lane = CFG.lanes.find(l => inBox(p, l));
        if (lane && (still || now - tr.queueSeen < CFG.queueGraceS * 1000)) {             // standing in a lane area = in the checkout line
          if (still) tr.queueSeen = now;
          role = 'queue'; queue.length++; queue['lane' + lane.lane]++;
          if (p.y > CFG.entranceY) queue.in_entrance++;                                    // the line has reached the Entrance
        }
        if (inBox(p, CFG.waitArea) && (still || tr.waitSince != null)) {                  // standing in the waiting area = waiting for a desk
          role = 'desk_wait'; desks.waiting++;
          if (tr.waitSince == null) tr.waitSince = now;
          desks.longest_wait_s = Math.max(desks.longest_wait_s, (now - tr.waitSince) / 1000);
        } else if (!inBox(p, CFG.waitArea)) tr.waitSince = null;
        CFG.seats.forEach((s, i) => { if (Math.hypot(p.x - s.x, p.y - s.y) < CFG.seatRadius) { busySeat[i] = true; role = 'desk'; } });
        if (role === 'walk' && still) {                                                    // standing still in a walkway: may be part of a group
          const w = CFG.walkways.find(a => inBox(p, a));
          if (w) loiter.push({ tr, x: p.x, y: p.y, area: w.id });
        }
        const zs = zoneStats[tr.zone];
        if (zs) { zs.occupancy++; zs.dwellSum += (now - tr.zoneSince) / 1000; }
        people.push({ id: tr.id, x: +tr.x.toFixed(2), y: +tr.y.toFixed(2), zone: tr.zone, role });
      }
      desks.busy = busySeat.filter(Boolean).length;
      // walkway gatherings: repeatedly take the person with the most neighbours; if enough, they and their neighbours form a group
      const gatherings = [], left = loiter.slice(), groupOf = new Map();
      while (left.length >= CFG.gatherMin) {
        let best = null, bestN = [];
        for (const a of left) { const nb = left.filter(b => b.area === a.area && Math.hypot(a.x - b.x, a.y - b.y) <= CFG.gatherRadius); if (nb.length > bestN.length) { best = a; bestN = nb; } }
        if (bestN.length < CFG.gatherMin) break;
        const g = { area: best.area, x: +(bestN.reduce((s, q) => s + q.x, 0) / bestN.length).toFixed(2), y: +(bestN.reduce((s, q) => s + q.y, 0) / bestN.length).toFixed(2), size: bestN.length };
        gatherings.push(g);
        for (const q of bestN) { groupOf.set(q.tr.id, g); left.splice(left.indexOf(q), 1); }
      }
      for (const pp of people) if (groupOf.has(pp.id)) pp.role = 'gather';
      const cameras = zones.filter(z => z.camera_id).map(z => ({ camera_id: z.camera_id, zone_id: z.zone_id, online: camOnline(z.camera_id), offline_since: camOnline(z.camera_id) ? null : (camSince[z.camera_id] ?? camSeen[z.camera_id] ?? null) }));
      const offline = cameras.filter(c => !c.online);
      desks.longest_wait_s = Math.round(desks.longest_wait_s);
      return {
        timestamp: iso(now), t: now,
        store: {
          entries, exits,
          inside_now: people.length,                                                      // people the cameras can see right now
          avg_visit_s: visits.length ? Math.round(visits.reduce((a, b) => a + b, 0) / visits.length) : null,
          visits_completed: visits.length,
          partial: offline.length > 0,                                                    // a camera is offline: counts are a minimum
          entry_paused: entryPaused,                                                      // staff are holding new shoppers at the front door
        },
        gatherings, cameras, partial: offline.length > 0,
        zones: zones.map(z => { const s = zoneStats[z.zone_id]; return { zone_id: z.zone_id, occupancy: s.occupancy, avg_dwell_s: s.occupancy ? Math.round(s.dwellSum / s.occupancy) : 0, online: camOnline(z.camera_id) }; }),
        queue, desks,
        lanes: { open: lanesOpen, total: CFG.lanes.length, lane2_open: lanesOpen >= 2 },
        people,
      };
    }

    function ingest(msg) {
      if (!msg || !msg.type) return;
      if (msg.type === 'hello') {
        reset();
        if (Array.isArray(msg.zones) && msg.zones.length) zones = msg.zones;
        onLayout({ zones, store_id: msg.store_id, cfg: CFG });
      } else if (msg.type === 'detections') onDetections(msg.rows, msg.cameras, msg.timestamp);
      else if (msg.type === 'status') { lanesOpen = msg.lanes_open ?? (msg.lane2_open ? 2 : 1); entryPaused = !!msg.entry_paused; }   // open lanes (till system) and whether the front door is held (door staff)
      // door_event, queue counts in status, and the ground-truth file are deliberately ignored: they are the answer key
    }

    // Read-only: confirmed people and their smoothed positions right now (updates 5 times a second), for smooth drawing.
    function tracksNow() {
      const out = [];
      for (const tr of tracks.values()) if (tr.confirmed) out.push({ id: tr.id, x: tr.x, y: tr.y });
      return out;
    }

    return { ingest, reset, tracksNow };
  }

  global.SmartFlowProcessing = { create, CFG, DEFAULT_ZONES };
})(typeof window !== 'undefined' ? window : globalThis);
