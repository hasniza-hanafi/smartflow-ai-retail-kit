# Data Dictionary: SmartFlow AI Demo

Covers `smartflow-footfall.html` (component 1, camera capture: live camera data, door counting and layout analysis) and the formats passed between `processing.js` (component 2), `alerts.js` (component 3) and `storeoperationsdashboard.html` (component 4) in section 14.
All data in this demo is simulated. No real shoppers, cameras or till records are used.

Conventions:

- `datetime` = ISO 8601 local time with milliseconds, `YYYY-MM-DDTHH:MM:SS.sss`
- All times come from the **sim clock**: the real time when the demo (re)started, plus simulated seconds. In fast-forward the sim clock runs 4x faster than the wall clock, so timestamps, `seconds_in_zone` and stay times stay consistent with each other.
- `float` values are written with 2 decimal places unless noted
- Positions use the store floor plan: x = 0 to 20 m from the left wall, y = 0 to 14 m from the back wall (the entrance is at y = 14)

## Outputs at a glance

| # | Data | How to get it | File name |
|---|---|---|---|
| 1 | Raw camera data (noisy) | **Download mock data → Camera data**, live feed | `smartflow_mock_camera_data_YYYYMMDD_HHMMSS.csv` |
| 2 | Ground truth | **Download mock data → Ground truth** | `smartflow_ground_truth_YYYYMMDD_HHMMSS.csv` |
| 3 | Door crossing events | **Download mock data → Door events**, live feed | `smartflow_door_events_YYYYMMDD_HHMMSS.csv` |
| 4 | Scenario event log | **Download mock data → Scenario events**, live feed | `smartflow_scenario_events_YYYYMMDD_HHMMSS.csv` |
| 5 | Live status | Live feed only | – |
| 6–12 | Reference and derived tables | Shown on screen | – |

Downloads hold the most recent 60,000 rows for files 1 and 2, 20,000 for file 3 and 5,000 for file 4. Everything resets when the demo restarts or a scenario loads.

## 1. Raw camera data (noisy)

File: `smartflow_mock_camera_data_YYYYMMDD_HHMMSS.csv`
Grain: one row per detection by one camera in one frame. Each camera captures 5 frames per second (sim time).

The rows behave like a real detector, so the processing engine (1.2) has real work to do:

| Camera error | Setting | What it looks like in the data |
|---|---|---|
| Position error | 0.15 m standard deviation | `pos_x_m` / `pos_y_m` differ slightly from the true position |
| Missed detection | 5% of person-frames | The person has no row in that frame |
| ID switch | 0.08% chance per person-frame | The person continues under a new `visitor_id` (`V-5001` and up); `seconds_in_zone` restarts |
| False detection | 0.8% chance per camera-frame | A one-frame row with `visitor_id` `V-8001` to `V-9999` and confidence 0.40 to 0.60 |

The settings live in the `NOISE` object near the top of the capture code.

| Column | Data type | Nullable | Description | Allowed values / range | Example |
|---|---|---|---|---|---|
| `timestamp` | datetime | No | When the frame was captured (sim clock) | Any | `2026-12-08T18:22:41.200` |
| `camera_id` | string | No | Camera that made the detection (one camera per zone) | `CAM-01` to `CAM-05` | `CAM-02` |
| `frame_id` | integer | No | Frame number for that camera, restarts at 1 when the demo restarts | 1 and up | `151` |
| `video_source` | string | No | Stream address of the camera (mock) | `rtsp://umstore-01/cam-0N` | `rtsp://umstore-01/cam-02` |
| `visitor_id` | string | No | Anonymous **tracker** ID. Not always the same as the true person (see ID switches and false detections). No face, name or photo is stored | `V-0001`–`V-4999` original ID, `V-5001`–`V-7999` after an ID switch, `V-8001`–`V-9999` false detection | `V-0012` |
| `pos_x_m` | float | No | Detected position across the store, in metres, kept inside the camera's zone | 0.00 to 20.00 | `8.61` |
| `pos_y_m` | float | No | Detected position from the back wall towards the entrance, in metres | 0.00 to 14.00 | `10.44` |
| `zone_id` | string | No | Zone covered by the camera | `entrance`, `device`, `access`, `consult`, `checkout` | `device` |
| `zone_entry_time` | datetime | No | When this tracker ID entered its current zone (the later of the zone entry and the ID's start) | Any, not after `timestamp` | `2026-12-08T18:22:39.950` |
| `seconds_in_zone` | integer | No | Whole seconds in the current zone so far, for this tracker ID | 0 and up | `2` |
| `detection_confidence` | float | No | How sure the detector is that this is a person (mock value) | 0.80 to 0.99 real person, 0.40 to 0.60 false detection | `0.93` |

Primary key: (`camera_id`, `frame_id`, `visitor_id`)

Note: `zone_entry_time` and `seconds_in_zone` are tracker outputs, not something a camera measures. They are kept for convenience; the processing engine should compute dwell from positions itself.

## 2. Ground truth

File: `smartflow_ground_truth_YYYYMMDD_HHMMSS.csv`
Grain: one row per real person inside one camera's zone in one frame, whether or not the detector saw them. Use it to score the processing engine and alerts (component 6, Evaluation). It is never sent on the live feed.

| Column | Data type | Nullable | Description | Allowed values / range | Example |
|---|---|---|---|---|---|
| `timestamp` | datetime | No | Frame time, same as in the camera data | Any | `2026-12-08T18:22:41.200` |
| `camera_id` | string | No | Camera covering the person's zone | `CAM-01` to `CAM-05` | `CAM-05` |
| `frame_id` | integer | No | Same frame numbering as the camera data | 1 and up | `151` |
| `true_visitor_id` | string | No | The real person | `V-0001` to `V-4999` | `V-0031` |
| `track_id` | string | No | The tracker ID this person had in that frame, joins to `camera_data.visitor_id` | `V-` + 4 digits | `V-5003` |
| `true_x_m` | float | No | True position across the store, in metres | 0.00 to 20.00 | `1.80` |
| `true_y_m` | float | No | True position from the back wall, in metres | 0.00 to 14.00 | `6.47` |
| `zone_id` | string | No | True zone | `entrance`, `device`, `access`, `consult`, `checkout` | `entrance` |
| `detected` | integer | No | `1` = this person has a row in the camera data for this frame, `0` = missed | `0`, `1` | `1` |
| `state` | string | No | What the person is doing | `walk`, `browse`, `queue`, `serve`, `qwait`, `consult` | `queue` |
| `in_queue` | integer | No | `1` = waiting in the checkout line | `0`, `1` | `1` |
| `queue_lane` | integer | Yes | Checkout lane the person is waiting for, empty when not in the line | `1`, `2` | `1` |

States: `walk` moving between places · `browse` stopped at a display · `queue` in the checkout line · `serve` paying at a counter · `qwait` standing in the desk waiting area · `consult` sitting at a consultation desk.

Primary key: (`camera_id`, `frame_id`, `true_visitor_id`)

## 3. Door crossing events (footfall)

File: `smartflow_door_events_YYYYMMDD_HHMMSS.csv`
Grain: one row per person crossing a counting line. A counting line sits just inside each outside door. A crossing only counts when the person's position in the previous step is known.

The counter in this demo runs on the true positions, so these events are the **ground-truth door count**. The processing engine should count line crossings from the noisy camera data itself and compare its counts with this file.

| Column | Data type | Nullable | Description | Allowed values / range | Example |
|---|---|---|---|---|---|
| `event_time` | datetime | No | When the person crossed the line (sim clock) | Any | `2026-12-08T19:50:14.310` |
| `visitor_id` | string | No | The real person, joins to `ground_truth.true_visitor_id` | `V-0001` to `V-4999` | `V-0103` |
| `track_id` | string | No | Tracker ID at that moment, joins to `camera_data.visitor_id` | `V-` + 4 digits | `V-0103` |
| `door` | string | No | Which counting line was crossed | `front door`, `exit door` | `front door` |
| `direction` | string | No | Walking into or out of the store | `in`, `out` | `in` |

### Counting lines (reference)

| Column | Data type | Description | front door | exit door |
|---|---|---|---|---|
| `line_id` | string | Line key | `front` | `exit` |
| `axis` | string | Line runs across this position: `y` = horizontal line at a fixed y, `x` = vertical line at a fixed x | `y` | `x` |
| `at_m` | float | Fixed position of the line, in metres | 13.60 | 0.60 |
| `from_m` | float | Line start along the other axis, in metres | 2.40 | 2.40 |
| `to_m` | float | Line end along the other axis, in metres | 4.60 | 4.40 |
| `inward` | integer | Direction of walking in: `-1` = position number goes down, `+1` = goes up | -1 | +1 |

### Footfall counters (live, derived from events)

| Column | Data type | Description | Example |
|---|---|---|---|
| `entries` | integer | Crossings with `direction = in` since restart | `95` |
| `exits` | integer | Crossings with `direction = out` since restart | `89` |
| `start_inside` | integer | People already in the store at restart (seeded shoppers and queue) | `10` |
| `inside_now` | integer | `start_inside + entries - exits` | `16` |

## 4. Scenario event log

File: `smartflow_scenario_events_YYYYMMDD_HHMMSS.csv`
Grain: one row per scenario event. This is the ground truth for alert timing: compare when the processing engine raises a queue alert with `queue_spill_start`.

| Column | Data type | Nullable | Description | Allowed values / range | Example |
|---|---|---|---|---|---|
| `event_time` | datetime | No | When it happened (sim clock). For spill events, the moment the condition began | Any | `2026-12-08T20:18:13.565` |
| `event_type` | string | No | What happened (see below) | See below | `queue_spill_start` |
| `detail` | string | No | Plain-English description | Any (quoted when it has commas) | `Checkout line reached the Entrance: 12 in line, 5 standing in the Entrance` |
| `queue_length` | integer | No | People in the checkout line at that moment | 0 and up | `12` |
| `queue_in_entrance` | integer | No | People standing in their line slot inside the Entrance zone (y > 6 m): the line is blocking the Entrance | 0 and up | `5` |

| `event_type` | When it is logged |
|---|---|
| `scenario_start` | The demo restarts or a scenario loads |
| `queue_seeded` | Scenario 2 or 3 starts with people already in line |
| `queue_spill_start` | At least 1 person has stood in their line slot inside the Entrance for 1.5 s |
| `queue_spill_end` | Nobody from the line has stood in the Entrance for 1.5 s; `detail` gives the peak line length and peak count in the Entrance |
| `lane_opened` / `lane_closed` | A checkout counter opens or closes (4 counters; Lane 1 is always open, the next one opens with +1 and the last one opened closes with -1). `detail` reads like `Checkout Lane 3 opened (operator) · 3 of 4 open`; the part in brackets is `operator` (dashboard command), `supervisor` (scenario 3 opening counters by itself) or `demo` (keyboard) |
| `layout_changed` | The best sellers are moved in Layout analysis |
| `camera_offline` / `camera_online` | A zone camera is switched off or back on with the test switch, e.g. `CAM-03 (Accessories Zone) switched off (test switch)` |
| `group_gathered` / `group_dispersed` | The test switch makes a group of 5 stand in the main aisle for 45 s, and when they move on |

## 5. Live feed (BroadcastChannel)

Every row above is also sent live to other browser tabs **on the same site** through `BroadcastChannel('smartflow-store-01')`, so the dashboard can read the data without a backend. It only works when the demo and the dashboard are served from the same origin (for example `/camera` and `/dashboard` on one deployment). For a dashboard on another site or device, forward these messages to a hosted service such as Supabase Realtime.

Messages from the demo:

| `type` | When | Fields |
|---|---|---|
| `hello` | On every restart | `store_id`, `sim_start`, `zones` (as in section 6), `count_lines` (as in section 3) |
| `detections` | Every capture tick (5 per sim second), even when nobody is in view | `timestamp`; `cameras`: the cameras that are working this frame (their heartbeat; a camera that is off is missing from the list); `rows`: list of camera data rows, same columns as section 1 without `video_source`; numbers sent as numbers |
| `door_event` | Every counting-line crossing | `event`: `event_time`, `visitor_id`, `door`, `direction` |
| `scenario_event` | Every scenario event | `event`: same columns as section 4 |
| `status` | Every sim second | `timestamp`, `scenario`, `entries`, `exits`, `inside_now`, `queue_length`, `queue_in_entrance` (people standing in their line slot inside the Entrance, as in section 4), `lanes_open` (1 to 4), `lanes_total` (4), `lane2_open` (kept for older readers: true when 2 or more are open), `desk_waiting` (people in the desk waiting area), `desks_busy` (0 to 2), `cameras_offline` (cameras switched off with the test switch), `gathering` (people standing in the test-switch group). These are the simulator's own true numbers: `processing.js` uses only `lanes_open` from this message and calculates everything else from the detections |

Commands the demo accepts from the dashboard (the operator acting on an alert):

| Message | Effect |
|---|---|
| `{ type:'command', action:'open_lane' }` | +1 counter: opens the next checkout lane (up to 4), logged as `lane_opened (operator)`. The older `open_lane_2` does the same |
| `{ type:'command', action:'close_lane' }` | -1 counter: closes the last lane opened (Lane 1 stays open); its line joins the shortest open line. The older `close_lane_2` does the same |
| `{ type:'command', action:'load_scenario', value:1 }` | Loads scenario 1, 2 or 3 |

Minimal dashboard listener:

```js
const feed = new BroadcastChannel('smartflow-store-01');
feed.onmessage = ({ data }) => {
  if (data.type === 'detections') handleRows(data.rows);
  if (data.type === 'status') updateTiles(data);
};
// operator clicks "+1 counter" (or "Open Lane 3" on an alert):
feed.postMessage({ type: 'command', action: 'open_lane' });
```

### Test switches (camera demo)

To check the alerts for situations the simulated shoppers do not create on their own:

| Switch | Where | What happens |
|---|---|---|
| Switch off / Switch on | Each row of the "Zone cameras" list | The camera stops sending: no rows, no heartbeat, and its image shows NO SIGNAL. The ground truth keeps recording the people in its zone with `detected = 0` |
| Group gathers in the main aisle | "Test switches" card, or key **G** | 5 shoppers walk to the main aisle between the phone tables (around x 12.9, y 9.9 m) and stand there for 45 s |
| Store capacity | Dashboard, "Inside now" card | Lower it (e.g. to 15) to trigger the near / over capacity alerts with the normal number of shoppers |

Restarting the demo or loading a scenario switches every camera back on.

## 6. Zones (reference)

| Column | Data type | Description | Example |
|---|---|---|---|
| `zone_id` | string | Zone key, joins to `camera_data.zone_id` | `device` |
| `zone_name` | string | Display name | `Device Zone` |
| `camera_id` | string | Camera covering this zone, joins to `camera_data.camera_id` | `CAM-02` |
| `x_m` | float | Left edge of the zone, in metres | `6.00` |
| `y_m` | float | Back edge of the zone, in metres | `6.00` |
| `width_m` | float | Size along x, in metres | `14.00` |
| `depth_m` | float | Size along y, in metres | `8.00` |

| zone_id | zone_name | camera_id | x_m | y_m | width_m | depth_m |
|---|---|---|---|---|---|---|
| entrance | Entrance | CAM-01 | 0 | 6 | 6 | 8 |
| device | Device Zone | CAM-02 | 6 | 6 | 14 | 8 |
| access | Accessories Zone | CAM-03 | 6 | 0 | 6 | 6 |
| consult | Consultation & Sign-up | CAM-04 | 12 | 0 | 8 | 6 |
| checkout | Checkout | CAM-05 | 0 | 0 | 6 | 6 |

## 7. Displays (reference)

| Column | Data type | Description | Example |
|---|---|---|---|
| `display_name` | string | Display key | `Table A` |
| `display_kind` | string | `phone_table` or `accessory_rack` | `phone_table` |
| `x_m` | float | Left edge, in metres | `7.60` |
| `y_m` | float | Back edge, in metres | `11.00` |
| `width_m` | float | Size along x, in metres | `2.60` |
| `depth_m` | float | Size along y, in metres | `1.10` |
| `product_name` | string | Product group placed on it now (changes after a layout move) | `Flagship phones` |

| display_name | display_kind | x_m | y_m | width_m | depth_m | starting product_name |
|---|---|---|---|---|---|---|
| Table A | phone_table | 7.6 | 11.0 | 2.6 | 1.1 | Flagship phones |
| Table B | phone_table | 11.6 | 11.0 | 2.6 | 1.1 | Tablets |
| Table C | phone_table | 15.6 | 11.0 | 2.6 | 1.1 | Home Wi-Fi routers |
| Table D | phone_table | 7.6 | 7.7 | 2.6 | 1.1 | Mid-range phones |
| Table E | phone_table | 11.6 | 7.7 | 2.6 | 1.1 | Smartwatches |
| Table F | phone_table | 15.6 | 7.7 | 2.6 | 1.1 | Wireless earbuds |
| Wall rack | accessory_rack | 6.6 | 0.3 | 4.8 | 0.7 | Chargers & cables |
| Centre rack | accessory_rack | 7.4 | 2.6 | 3.4 | 0.8 | Phone cases |

## 8. Products (reference, simulation settings)

| Column | Data type | Description | Example |
|---|---|---|---|
| `product_name` | string | Product group key | `Flagship phones` |
| `pull` | integer | Relative draw on shoppers (higher = picked more often as a first stop) | `12` |
| `buy_chance` | float | Chance a stop at this display ends with the product in the basket, 0 to 1 | `0.32` |
| `stay_min_s` | integer | Shortest browsing time at the display, in seconds | `5` |
| `stay_max_s` | integer | Longest browsing time at the display, in seconds | `9` |

| product_name | pull | buy_chance | stay_min_s | stay_max_s |
|---|---|---|---|---|
| Flagship phones | 12 | 0.32 | 5 | 9 |
| Mid-range phones | 7 | 0.28 | 4 | 7 |
| Tablets | 3 | 0.18 | 3 | 6 |
| Smartwatches | 3 | 0.20 | 3 | 5 |
| Home Wi-Fi routers | 2 | 0.15 | 3 | 5 |
| Wireless earbuds | 2 | 0.22 | 2 | 4 |
| Chargers & cables | 3 | 0.28 | 2 | 4 |
| Phone cases | 3 | 0.25 | 2 | 4 |

## 9. Display stats (derived, per layout period)

Grain: one row per display per layout period. Counted from the simulated shoppers' true behaviour (not from the noisy camera rows), and shown in Layout analysis.

| Column | Data type | Description | Example |
|---|---|---|---|
| `layout_period` | integer | `0` = before the move, `1` = after the move | `0` |
| `display_name` | string | Joins to displays | `Table A` |
| `stops` | integer | Times a shopper stood and browsed at the display | `25` |
| `stay_total_s` | float | Total browsing seconds over all stops | `171.4` |
| `avg_stay_s` | float | `stay_total_s / stops` | `6.86` |
| `stop_share` | float | `stops / all stops in the period`, 0 to 1 | `0.31` |

## 10. Product sales (derived, per layout period)

| Column | Data type | Description | Example |
|---|---|---|---|
| `layout_period` | integer | `0` = before, `1` = after | `0` |
| `product_name` | string | Joins to products | `Flagship phones` |
| `units_sold` | integer | Items put in baskets (simulated till data) | `13` |

## 11. Hourly conversion (derived)

Grain: one row per store hour. 1 store hour = 45 seconds of sim time. Labels start at 10:00.
Conversion uses the **door count** as the denominator, as real retailers do: buyers ÷ people who walked in.

| Column | Data type | Description | Example |
|---|---|---|---|
| `hour_label` | string | Store hour, `HH:00` | `13:00` |
| `entries` | integer | Door count: people who crossed a counting line inward during this hour | `30` |
| `buyers` | integer | People who walked in through a door, bought something (a product or, after a consultation, a plan) and left during this hour | `13` |
| `conversion_rate` | float | `buyers / entries`, capped at 1, 0 to 1 | `0.43` |
| `layout_period` | integer | `1` when most of the hour's events happened under the new layout, else `0` | `1` |
| `is_partial` | boolean | `true` for the hour still running | `false` |

Notes: buyers are counted when they leave and entries when they walk in, so a single hour can be off by a few people. People already inside when the demo starts are not in the door count, so they are left out of `buyers` too; the first hour therefore reads low.

## 12. Period summary (derived)

| Column | Data type | Description | Example |
|---|---|---|---|
| `layout_period` | integer | `0` = before, `1` = after | `1` |
| `entries` | integer | Door count during the period | `107` |
| `buyers` | integer | Door-counted shoppers who bought something and left during the period | `44` |
| `conversion_rate` | float | `buyers / entries`, 0 to 1 | `0.41` |
| `door_stop_share` | float | `(stops at Table A + Table D) / all stops`, 0 to 1 | `0.21` |
| `displays_passed_per_shopper` | float | Average displays each shopper walked within 1.5 m of | `4.10` |

## 13. Consultation desk waiting

About 9% of shoppers who walk in come for a plan or support (none while 6 or more are already waiting). They walk straight to the waiting area in front of the 2 desks (x 13 to 19 m, y 3.8 to 5.2 m, inside the Consultation zone), stand there until a desk is free (first come, first served), sit for a consultation, and 60% then pay at checkout.

There are no tickets or queue app: everything is visible to CAM-04, so the processing engine can measure it from the camera data:

| Measure | How to get it from the data |
|---|---|
| People waiting for a desk | Detections in the waiting area rectangle |
| Waiting time per person | Time a `visitor_id` stays in the waiting area |
| Desks busy | A detection on a desk seat: Desk 1 at x 14.1, y 2.35 m; Desk 2 at x 17.5, y 2.35 m |

In the ground truth these people have `state = qwait` while waiting and `consult` at a desk. The live `status` message carries `desk_waiting` and `desks_busy`.

Sections 1 to 4 can be downloaded as CSV, and 1, 3, 4 and 5 are on the live feed. Sections 9 to 13 are calculated inside the demo page and shown on screen.

## 14. Components 2, 3 and 4: zone metrics and alerts

The dashboard loads `processing.js` and `alerts.js` from its own folder and passes every camera message through them:

camera feed (section 5) → `processing.js` → **zone metrics** (14a) → `alerts.js` → **alerts** (14b) → dashboard

The dashboard only displays these two objects; it never calculates them. Either file can be improved or replaced, even by a service in another language, as long as it produces the same fields.

**What `processing.js` reads:** only the `detections` rows, plus which lanes are open (from the till system, via `status.lanes_open`). It ignores the door events, the queue and desk counts in `status`, and the ground-truth file, because those are the answer key.

**How `processing.js` works:**

1. Drops detections with confidence below 0.70.
2. Follows each tracker ID as a track, and counts it as a person only after 3 frames.
3. Smooths positions and works out speed over the last 1.2 s; slower than 0.7 m/s counts as standing.
4. Keeps a track for 1.2 s after it was last seen, to cover missed frames.
5. Uses the floor plan to decide each person's role:
   - standing in a lane area → in the checkout line, kept in line for 2.5 s while stepping forward
   - in line and past y = 6 m → in the Entrance
   - in the desk waiting area → waiting for a desk
   - within 0.6 m of a desk seat → at a desk
6. Counts doors: a confirmed track that starts near the front door walked in; one that disappears near either door walked out.
7. Once per second of camera time, adds it all up into one zone-metrics object.

Also every second:

- **Camera health:** every camera that works is listed in each `detections` message. A camera missing for 5 s is offline: its zone is marked as not monitored, tracks lost there are not counted as people leaving, and the store totals are marked `partial` (a minimum). Without the `cameras` field (older feeds) every camera counts as online.
- **Walkway gatherings:** people standing still in a walkway, and not in a line or at a desk, are grouped. 4 or more within 1.5 m of one person form a group (`gatherings`), and their role becomes `gather`. Walkways: the main aisle between the two rows of phone tables (x 6.3 to 19.7, y 9.4 to 10.4) and the entrance walkway from the front door (x 2.6 to 5.8, y 6.6 to 13.2).

Floor-plan areas used (metres): lane 1 x 1.3 to 2.3, y 2.4 to 13.6; lane 2 x 3.7 to 4.7, y 2.4 to 5.6; desk waiting area x 13 to 19, y 3.5 to 5.5; desk seats at (14.1, 2.35) and (17.5, 2.35); front door area x 1.8 to 5.2, y ≥ 12.4; exit door area x ≤ 1.2, y 2.2 to 4.6. All settings are in the `CFG` object at the top of `processing.js`.

### 14a. Zone metrics (one object per second of camera time)

| Field | Data type | Description | Example |
|---|---|---|---|
| `timestamp` | datetime | Camera time the metrics describe | `2026-12-08T20:57:47.000` |
| `t` | integer | Same time as milliseconds since 1970 | `1796734667000` |
| `store.entries` | integer | People who walked in since the start (door count) | `19` |
| `store.exits` | integer | People who walked out | `8` |
| `store.inside_now` | integer | People the cameras can see right now | `27` |
| `store.avg_visit_s` | integer or null | Average length of completed visits (walked in and out), last 40 visits | `48` |
| `store.partial` | boolean | A camera is offline, so the counts are a minimum (the dashboard shows "17+") | `false` |
| `zones[]` | list | One item per zone | – |
| `zones[].zone_id` | string | Zone key, as in section 6 | `entrance` |
| `zones[].occupancy` | integer | People in the zone now | `12` |
| `zones[].avg_dwell_s` | integer | Average seconds the people now in the zone have been there | `9` |
| `zones[].online` | boolean | The zone's camera is working | `true` |
| `cameras[]` | list | One item per zone camera: `camera_id`, `zone_id`, `online`, `offline_since` (ms, null when online) | `{ "camera_id": "CAM-03", "zone_id": "access", "online": false, "offline_since": 1796781600800 }` |
| `gatherings[]` | list | Groups standing in a walkway: `area` (`main_aisle` or `entrance_walk`), `x`, `y` (centre, metres), `size` | `{ "area": "main_aisle", "x": 12.9, "y": 9.9, "size": 5 }` |
| `queue.length` | integer | People waiting in the checkout line (both lanes) | `17` |
| `queue.lane1` … `queue.lane4` | integer | People waiting in each lane | `12`, `5`, `4`, `0` |
| `queue.in_entrance` | integer | People from the line standing in the Entrance zone (y > 6 m) | `10` |
| `desks.waiting` | integer | People waiting in the desk waiting area | `3` |
| `desks.longest_wait_s` | integer | Seconds the longest-waiting person has waited | `41` |
| `desks.busy` | integer | Consultation desks with a customer seated, 0 to 2 | `2` |
| `lanes.open`, `lanes.total` | integer | How many checkout counters are open, out of how many (from the till system); `lanes.lane2_open` is kept for older readers | `3`, `4` |
| `people[]` | list | People to draw on the floor plan | – |
| `people[].id` | string | Tracker ID | `V-0031` |
| `people[].x`, `people[].y` | float | Position in metres | `1.80`, `7.09` |
| `people[].zone` | string | Zone key | `entrance` |
| `people[].role` | string | What the person is doing, sets the dot colour | `walk`, `queue`, `desk_wait`, `desk`, `gather` |

A replacement engine may add fields; the dashboard ignores fields it does not use.

### 14b. Alerts

| Field | Data type | Description | Example |
|---|---|---|---|
| `alert_id` | string | Unique ID | `A-004` |
| `type` | string | Kind of alert | `queue_spill`, `queue_building`, `desk_busy`, `walkway_blocked`, `camera_offline`, `capacity_near`, `capacity_over` |
| `key` | string | Which one, when a type can have several at once: the walkway (`main_aisle`) or the camera (`CAM-03`); empty otherwise | `CAM-03` |
| `severity` | string | `high` (red card) or `medium` (amber card) | `high` |
| `status` | string | Where the alert is in its life | `active`, `actioned`, `acknowledged`, `resolved` |
| `action_taken` | string or null | What the operator did | `open_lane`, `acknowledge` |
| `started_at` | integer (ms) | When the condition began in the camera data | `1796734664000` |
| `raised_at` | integer (ms) | When the alert was raised | `1796734667000` |
| `action_taken_at` | integer (ms) or null | When the operator acted or acknowledged | `1796734677000` |
| `resolved_at` | integer (ms) or null | When the condition ended | `1796734701000` |
| `params.queue` | integer | Line length now (updated while active) | `17` |
| `params.in_entrance` | integer | People from the line in the Entrance now | `10` |
| `params.waiting` | integer | People waiting for a desk now | `3` |
| `params.longest_wait_s` | integer | Longest desk wait now, in seconds | `41` |
| `params.area`, `params.size`, `params.mins` | string, integer, integer | Walkway alerts: which walkway, group size, seconds the group has stood there | `main_aisle`, `5`, `36` |
| `params.camera`, `params.zone`, `params.offline_since` | string, string, integer (ms) | Camera alerts: which camera, its zone, when it went quiet | `CAM-03`, `access`, `1796781600800` |
| `params.inside`, `params.capacity`, `params.pct` | integer | Capacity alerts: people inside, the capacity set on the dashboard, and the percentage | `21`, `15`, `140` |
| `peak.queue`, `peak.in_entrance`, `peak.waiting` | integer | Highest values while the alert was active | `18`, `11`, `0` |
| `recommendation` | string | Text key of the recommendation (the dashboard shows it in English or Malay) | `reco_open_lane` |
| `action` | string or null | Button the operator can press; `open_lane` sends `open_lane` (+1 counter) to the camera demo | `open_lane` |

| `recommendation_text` | string, optional | Free-text recommendation (for example from an AI model); shown instead of the keyed text when present | – |

Recommendation keys: `reco_open_lane`, `reco_ready_lane`, `reco_all_open` (all 4 open and the line still reaches the door: send staff to manage the line), `reco_guide_line`, `reco_desk_help`, `reco_walkway`, `reco_camera`, `reco_capacity_near`, `reco_capacity_over`. `params.next_lane`, `params.lanes_open` and `params.lanes_total` fill in the numbers. A new key needs an English and a Malay line in the dashboard's text table. To use an AI model, replace `SmartFlowAlerts.recommend(alert, metrics)` in `alerts.js` so it returns `{ key, action, text }`; the dashboard shows `text` when present.

Rules in `alerts.js` (settings in its `RULES` object):

| Alert | Raised when | Resolved when |
|---|---|---|
| `queue_spill` (high) | At least 2 people from the line in the Entrance for 3 s | Nobody from the line in the Entrance for 3 s |
| `queue_building` (medium) | 8 or more in line, no spill | Fewer than 6 in line, or a spill starts |
| `desk_busy` (medium) | 4 or more waiting for a desk with both desks busy, or 2 or more waiting with someone waiting 60 s or more | Fewer than 3 waiting and nobody waiting 60 s |
| `walkway_blocked` (medium, one per walkway) | A group of 4 or more has stood in a walkway for 20 s | No group there for 3 s |
| `camera_offline` (medium, one per camera) | processing.js marks the camera offline (no heartbeat for 5 s), held 2 s | The camera sends again, held 3 s |
| `capacity_near` (medium) | People inside reach 90% of the capacity, for 3 s | Below 85% for 3 s (with every camera working), or it becomes over capacity |
| `capacity_over` (high) | People inside reach the capacity, for 3 s | Below 90% for 3 s, with every camera working |

**Zones that are not monitored:** while a camera is offline, alerts that depend on its zone are frozen: not raised and not resolved until it is back, so a dead camera never causes a false alarm or a false "all clear". `queue_spill` and `queue_building` need the Checkout and Entrance cameras, `desk_busy` the Consultation camera, `walkway_blocked` the Device Zone and Entrance cameras. The store capacity defaults to 50 and is set by the store manager on the dashboard (remembered on that device); `alerts.setCapacity(n)` changes it.

Note: the simulator's ground-truth `queue_spill_start` (section 4) uses at least 1 person, so it can start slightly before the alert condition. Alert recommendations update while an alert is active and step up: if the problem is still there 20 s after a counter was opened, the alert becomes active again and asks for the next counter; once all 4 are open it asks for a staff member to manage the line.

The dashboard also writes its own event history (alerts raised, operator actions, alerts resolved, counters opened and closed by the till system) and keeps the last 15 minutes of zone metrics so it can replay the last queue spill. The simulator's `queue_spill_start` / `queue_spill_end` events are never shown to the operator: they are the answer key for evaluation.
