# SmartFlow AI Retail Kit

**Turns the CCTV a store already has into live, anonymous alerts that tell staff what to do, sent over U Mobile 5G.**

Built by Team 10 for the KrackedDevs AI NXT **visitor-flow** challenge.

**▶ Live demo:** https://smartflow-ai-demo-v3.vercel.app/  
**🎬 Demo video:** [Google Drive](https://drive.google.com/drive/u/1/folders/13xy1JunWyEysCn2imkTdL8tEJAeVS3CF)  
**📄 Product documentation:** [`SmartFlow AI Retail Kit Product and Development Documentation.docx`](SmartFlow%20AI%20Retail%20Kit%20Product%20and%20Development%20Documentation.docx)  
**📊 Pitch deck:** [`SmartFlow-AI-Pitch.pdf`](SmartFlow-AI-Pitch.pdf)

![Queue spill alert on the store dashboard](SmartFlow-screenshots/04-queue-spill-alert.png)

> All data in this demo is simulated. Person detection and the 5G link are simulated; the processing, alerts, recommendations, dashboard and accuracy scoring are real, working code.

---

## The problem

Queues spill into entrances and walkways before staff notice. Store cameras see it happen, but they are only used for security and reviewed after something goes wrong. Door counters give a number but never say what to do. Managers react late and plan staffing on gut feeling.

**Objectives, in order:** keep entrances and walkways clear · reduce queueing pain · give managers real-time visibility so they act faster.

## How it works

```
Existing CCTV ──► Edge box (AI) ──► U Mobile 5G ──► Dashboard ──► Staff action
 cameras           detects & tracks    only anonymous    alert + one        one tap:
                   people, discards    counts travel     recommended        Acknowledge
                   video on the spot                     action
```

1. **Camera sees:** the store's existing cameras, plus one overhead camera per door for accurate counting.
2. **Edge AI counts:** a small box in the store finds and tracks every person. Video never leaves the store.
3. **5G sends:** only anonymous counts and alerts, roughly 100 KB per minute by our estimate, against several Mbps for one HD video stream.
4. **AI decides:** works out who is queueing vs walking past, spots crowding and dead cameras, and recommends one action.
5. **Staff act:** the manager taps Acknowledge; the result is measured.

## Use of AI

| Layer | What it does | In this prototype |
|---|---|---|
| **1 · Edge AI that sees** | A person-detection model and tracker on the edge box's AI chip (e.g. NVIDIA Jetson Orin Nano Super, 67 TOPS) | Simulated, with realistic detector errors: jitter, missed frames, ID switches, false detections |
| **2 · AI that decides** | Cleans the detections, understands behaviour (queueing, waiting, groups blocking a walkway, cameras offline), raises explained alerts with a recommended action, escalates if nobody acts | Real code: `processing.js` and `alerts.js` |

**Next:** forecast the queue 5–10 minutes ahead, learn each store's normal pattern, and AI-written daily advice for managers.

## Why 5G

- Works the same in every store, with no dependency on weak or shared shop Wi-Fi
- Live the same day: no fixed-line order, no landlord IT
- Cameras and edge box kept off the store's payment and guest network
- Every store online the same way, so one dashboard covers a chain, pop-ups and event venues

The kit follows the model of U Mobile's ULTRA Business Merchant 360: hardware, 5G router and software in one monthly plan.

## Try the demo

Open the [live demo](https://smartflow-ai-demo-v3.vercel.app/) (desktop browser recommended). The page has four tabs: **Store dashboard**, **Camera demo** (restricted view), **Accuracy** and **Side by side**. Each visitor gets a private live channel.

1. **Side by side:** what the cameras see vs what the manager sees (dots, never faces).
2. **1 Observe flow:** an ordinary hour.
3. **2 Spot · Queue spillover:** the line reaches the entrance and an alert recommends opening the next counter.
4. **3 Respond:** press **Acknowledge**; a cashier opens the next counter and the line clears. If the line stays, the alert escalates.
5. **Replay spill:** play back when the spill started, how big it got and when it cleared.
6. **Other situations** from the scenario 2 dropdown: Store over capacity, Crowd blocks aisle, Camera offline.
7. **Accuracy:** SmartFlow's counts scored against the simulator's true answers.

English / Bahasa Melayu and light / dark switches are at the top right.

### Situations handled

| Situation | What SmartFlow detects | What the manager sees and does |
|---|---|---|
| Queue spillover | People from the checkout line standing in the entrance for 3 s | Red alert; open the next of 4 counters; escalates after 20 s if the line stays |
| Store over capacity | People inside reach 90%, then 100%, of the capacity set on the dashboard | Amber, then red alert; door staff pause entry |
| Crowd blocks an aisle | 4 or more people standing still together in a walkway | Amber alert and a ring on the floor plan; floor staff guide them aside |
| Camera offline | No heartbeat from a camera for 5 s | Zone marked blind, not "empty"; counts shown as a minimum; IT alerted |

### Screenshots

| | |
|---|---|
| ![Side by side](SmartFlow-screenshots/02-side-by-side.png) Camera view vs dashboard | ![Line cleared](SmartFlow-screenshots/06-line-cleared-all-clear.png) Counters opened, entrance clear |
| ![Spill summary](SmartFlow-screenshots/07-event-history-and-spill-summary.png) Event history and spill summary | ![Accuracy](SmartFlow-screenshots/09-accuracy-scores.png) Accuracy scored against the truth |
| ![Crowd blocks aisle](SmartFlow-screenshots/11-crowd-blocks-aisle.png) Crowd blocks an aisle | ![Camera offline](SmartFlow-screenshots/12-camera-offline.png) Camera offline, zone marked blind |

All 13 screenshots are in [`SmartFlow-screenshots`](SmartFlow-screenshots). Numbers differ between runs because shopper behaviour is random.

## Results (one simulated run)

| Measure | Result |
|---|---|
| People walking in | 214 counted vs 216 true (0.9% off) |
| Checkout line size | off by 0.4 people on average |
| People from the line in the entrance | off by 0.2 people on average |
| Queue spills caught | 1 of 1, no false alarms |
| Time from spill to alert | 4 s (including a deliberate 3 s hold) |

Numbers vary from run to run because shopper behaviour is random. In a pilot, the same comparison would use hand counts from real footage.

## Components and files

| # | Component | File |
|---|---|---|
| – | One-page demo with tabs | `index.html` |
| 1 | Camera capture & 5G uplink (simulated) | `smartflow-footfall.html` |
| 2 | Processing engine | `processing.js` |
| 3 | Alerts & recommendations | `alerts.js` |
| 4 | Store operations dashboard | `storeoperationsdashboard.html` |
| 6 | Accuracy and impact | `evaluation.html` |
| – | How it works guide | `guide.html` |
| – | Data dictionary (all formats) | `DATA_DICTIONARY.md` |

Each component is a separate file with a fixed output format, so any step can be improved or replaced without changing the others.

## Run it locally

Download the repository and serve the folder with any static server, then open `index.html`. For example:

```
python3 -m http.server 8000
```

Then go to http://localhost:8000. No build step, backend or API key is needed. The pages talk to each other through the browser's `BroadcastChannel`, so all files must come from the same folder or site.

## Privacy

Video is processed on the edge box and discarded. Only anonymous IDs and positions leave the store; the dashboard shows people as dots, never faces; no faces, names or images are stored. Live camera views are marked restricted to authorised staff, in line with Malaysia's PDPA.

## Team

Team 10 · KrackedDevs AI NXT

- Nur Hasniza Mohd Hanafi
- Amos Goh Way Harn
- Fernandez Rugu
- Tan Han Shen
