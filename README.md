# Winston Training 🐾

A mobile-first puppy training tracker built as an installable **Progressive Web App (PWA)**.
Pure HTML/CSS/JavaScript — no build step, no dependencies, no backend. All data is stored
locally on your phone via `localStorage`, so it works offline and persists between sessions.

## Features

- **Age tracker** — live "weeks + days" widget on the dashboard (Winston's birthday: May 15, 2026).
- **Training journal** — timestamped sessions. Log multiple skills per session, each with its own
  reinforcing tool, reflection, and the **3 D's** (Duration / Distance / Distraction). Checking a D
  reveals a note box for extra reflection.
- **Skill list** — five stages: Not started → Introduced → In process → Learned → Mastered.
  Add skills with a title, description, and training plan. Each skill tracks how many times it's been trained.
- **Smart suggestions** — up to 3 skills recommended per visit, weighted by priority and status.
  Top unmastered skills surface consistently; mastered skills appear only occasionally (to keep them sharp).
- **Automatic progression + celebrations** — status advances as you train, with a confetti animation at each level-up.

- **Daily care (Record data / View data)** — track potty schedule and crate/park time:
  - **Potty:** one-tap buttons for Pee, Poop, Pee (inside = accident), Poop (inside = accident); each is timestamped automatically. Color-coded (pee = yellow, poop = brown, indoor accidents = orange/red).
  - **Timers:** tap Crate or Park to start, tap again to stop; the elapsed time is stored, so it keeps counting even if the app is closed.
  - **Manual entry/edit:** any of the six data points can be added or edited after the fact.
  - **Accident-free streak:** counts successful (outside) potties in a row since the last accident — shown on the Record screen and in the Bathroom stats. Resets automatically when an indoor accident is logged. Also tracks the **personal best** (longest clean streak ever) and flags a "🏅 New personal best!" when the current streak ties the record.
  - **Bathroom analysis:** a 24-hour scatter of when he went, an hourly heatmap, and totals for potties / accidents / accident rate — over Today, Week, Month, 3/6-month, Year, or a custom date range.
  - **Crate & Park analysis:** total time and average-per-day across the same time windows.

### How a skill progresses

| Transition | Trigger |
|---|---|
| Not started → **Introduced** | first training session |
| Introduced → **In process** | after 3 sessions (automatic) |
| In process → **Learned** | a session with all 3 D's checked → app asks *"Has [skill] been learned? Y/N"* |
| Learned → **Mastered** | 15 more sessions with all 3 D's checked (automatic) |

## Run locally

Open `index.html` through any local web server (needed for the service worker), e.g.:

```bash
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Deploy to GitHub Pages

1. Create a new GitHub repository and upload **all files in this folder** (keep the structure flat — `index.html` must be at the repo root, or inside `/docs`).
2. In the repo, go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to *Deploy from a branch*, pick your branch (e.g. `main`) and folder (`/root`), then **Save**.
4. Wait a minute; GitHub gives you a URL like `https://<your-username>.github.io/<repo>/`.

## Optional: sync one training log across multiple devices

By default every device keeps its own private log in the browser (no account, fully offline).
To let several people on different phones contribute to **one shared log in real time**, the app
can connect to a free [Firebase](https://firebase.google.com) Realtime Database.

**One-time setup (~5 min):** open [`firebase-config.js`](firebase-config.js) — it contains
step-by-step instructions. In short: create a free Firebase project, enable **Realtime Database**
and **Anonymous** sign-in, paste the database security rules provided in that file, copy your web
config values into it, and re-upload to GitHub.

**Using it:** open the app → tap the **⚙️ Sync** button (top-right of the dashboard) →
**Generate new code** (or enter a code you were given) → **Connect**. Share that "family code"
with anyone you want contributing; each person enters the same code on their device. That's it —
skills and sessions then sync live across everyone.

- The family code is the access key — treat it like a password and only share it with trusted people.
- Skills and sessions sync per-record, so two people logging at the same time won't overwrite each other.
- Every device also caches the data locally, so the app keeps working offline and catches up when back online.
- Joining a code that already has data replaces that device's local log with the shared one; starting a brand-new code uploads your current log to share it.
- Firebase's web config values are safe to commit publicly — access is gated by anonymous sign-in plus your private code.

## Backup & restore

The **⚙️ Sync & backup** screen also has **Export** and **Import** buttons that work with or without cloud sync:

- **Export** downloads a `.json` file containing every skill and session.
- **Import** restores from such a file, replacing the data on that device (and, if you're synced, pushing it to the shared log).

Handy before switching phones, or just as a periodic safety net.

## Add to your phone's home screen

- **iPhone (Safari):** open the Pages URL → tap the **Share** button → **Add to Home Screen**.
- **Android (Chrome):** open the URL → menu **⋮** → **Install app** / **Add to Home screen**.

It launches full-screen with its own icon, just like a native app, and works offline.

## Files

| File | Purpose |
|---|---|
| `index.html` | App shell |
| `app.js` | All app logic (data model, views, progression engine) |
| `styles.css` | Styling (light + dark mode) |
| `manifest.json` | PWA metadata for home-screen install |
| `sw.js` | Service worker (offline caching) |
| `firebase-config.js` | Optional cloud-sync config (leave unset to stay local-only) |
| `winston-source.png` | Original portrait; `build_icons.sh` regenerates icons from it |
| `icon-*.png`, `apple-touch-icon.png`, `favicon-32.png` | App icons |
| `make_icons.py` | Optional — regenerates the paw-print icons |

## Notes

- Data lives only in this browser/app instance. Clearing site data or the app removes it.
- To change the puppy's name or birthdate, edit `DOG_NAME` and `BIRTHDATE` near the top of `app.js`
  (and the name fields in `manifest.json` / `index.html`).
