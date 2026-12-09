# SmartFlow AI Retail Kit

A 5G-powered retail analytics kit: AI cameras, an edge gateway and a U Mobile 5G router that turn anonymous visitor movement into live alerts and store insights, without relying on the store's own network.

This repository is a working demo built for the KrackedDevs AI NXT **visitor-flow** challenge. It simulates a 20 m × 14 m phone store with five cameras and runs the full chain: camera data → processing → alerts → store dashboard → operator action back to the store.

All data is simulated. No real shoppers, cameras or till records are used.

## Run it

Open `index.html`, then open both pages from there:

1. **Camera demo** (`smartflow-footfall.html`): keep it open in its own tab; it feeds the dashboard.
2. **Store dashboard** (`storeoperationsdashboard.html`).

Both pages must come from the same folder or website, because the live feed uses the browser's `BroadcastChannel` (same origin only). It works:

- locally, by opening the files from one folder in Chrome or Edge, or
- hosted, on any static host (GitHub Pages, Netlify, Vercel) with all files in the same folder.

No build step, server or API key is needed. The queue chart loads Chart.js from a CDN; without internet the rest of the dashboard still works.

## Demo script (about 2 minutes)

1. On the dashboard, press **1 Flow**: an ordinary day. Numbers, floor plan and chart update live.
2. Press **2 Queue**: a rush starts and the checkout line grows into the Entrance.
3. The dashboard raises **Queue spill · line in the Entrance**, explains it ("16 in line, 10 in the Entrance") and recommends opening the next counter (the store has 4).
4. Press **+1 counter**. The camera demo opens the next lane and the line splits. In the rush one extra counter is not enough: 20 s later the alert asks again for the next counter, and once all 4 are open it asks for staff to manage the line. When the Entrance clears the alert resolves on its own, and **-1 counter** closes counters again. Scenario 3 **Respond** does the same by itself.
5. Press **Replay spill** to play the incident back with its timing: alert raised after, operator decided in, cleared after action.

## Other situations and test switches

Besides the checkout queue, SmartFlow handles three more situations. The simulated shoppers don't create them on their own, so each has a test switch:

| Situation | How SmartFlow detects it | What the dashboard shows | Test switch |
|---|---|---|---|
| **A group blocking a walkway** | 4 or more people standing still close together in the main aisle or the entrance walkway, not in a line or at a desk, for 20 s | Amber "Walkway blocked" alert with group size and how long; a ring around the group on the floor plan; recommendation to send staff | Camera demo: **Group gathers in the main aisle** (or key G) |
| **A camera stops working** | Each working camera sends a heartbeat every frame; no heartbeat for 5 s = offline | Amber "Camera offline" alert; the zone hatched grey on the floor plan with "offline since"; NO SIGNAL in the anonymous camera view; counts shown as a minimum ("17+"); alerts for that zone paused | Camera demo: **Switch off** next to any camera |
| **Overcrowding** | People inside compared with the store capacity set on the dashboard | Amber "Near capacity" from 90%, red "Over capacity" from 100%; the "Inside now" card turns amber or red | Dashboard: lower **Store capacity** (e.g. to 15) |

## Components and files

| # | Component | File | What it does |
|---|---|---|---|
| 1 | Camera capture & 5G uplink | `smartflow-footfall.html` | Simulated shoppers and five zone cameras. Sends raw detections live, with realistic camera errors (missed frames, position jitter, ID switches, false detections). Downloads: camera data, ground truth, door events, scenario events. Also includes a layout-analysis story (move the best sellers, compare before and after). |
| 2 | Visitor flow processing engine | `processing.js` | Reads only the noisy detections. Filters weak detections, confirms each person over 3 frames, smooths positions, works out who is standing still, and uses the floor plan to count door entries and exits, the checkout line, people from the line in the Entrance, desk waiting and desks busy. Outputs one zone-metrics object per second. |
| 3 | Alerts & recommendations | `alerts.js` | Rules with hold times on the zone metrics: queue spill, line building, desks overloaded. Each alert explains what changed, recommends an action that fits the situation (open the next counter while one is still closed, then send staff to manage the line once all 4 are open) and tracks its life: active → actioned → resolved. |
| 4 | Store operations dashboard | `storeoperationsdashboard.html` | Displays the zone metrics and alerts: KPIs, live floor plan, queue trend, alert card with action button, event history and spill replay. English / Malay, light / dark. Sends the operator's action back to the store. |
| – | Data dictionary | `DATA_DICTIONARY.md` | Every file, message and object format, including the contract between components 2, 3 and 4. |

Data flow: camera demo (1) → raw detections → `processing.js` (2) → zone metrics → `alerts.js` (3) → alerts → dashboard (4) → "+1 counter" / "-1 counter" → camera demo.

Components 2 and 3 are separate files on purpose: each can be improved or replaced (even rewritten in another language on a server) as long as it keeps the formats in the data dictionary.

## How well it works (one simulated run)

The camera demo's ground truth lets us score the processing engine and alerts against the true answer, using the evaluation measures from the challenge brief. From one run (about 4 simulated minutes covering an ordinary day, a queue spill and Lane 2 opening):

| Measure | Result |
|---|---|
| People who walked in (door count) | 69 estimated vs 69 true |
| People who walked out | 76 estimated vs 79 true |
| Checkout line length | off by 0.6 people on average |
| People from the line in the Entrance | off by 0.4 people on average |
| People in the store | off by 0.7 people on average |
| Queue spill alert | raised about 6 s after the spill truly began (3 s of this is a deliberate hold so one person stepping over the line does not raise an alert) |

Numbers vary from run to run because shopper behaviour is random.

## Privacy

Only anonymous tracker IDs and positions leave the cameras. No faces, images or names are stored, processing runs at the edge, and only small metadata messages (about kilobytes per minute) cross the 5G uplink, never video.
