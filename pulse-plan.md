# Plan: Pulse
## A temporal activity view for Mesh projects

---

## What It Is

Pulse is a tmux popup that shows the activity history of every project in `~/repos` as a horizontal EKG. Each project occupies one row. Time flows right to left — now on the left, history trailing right. Activity is rendered as ASCII block shading using five Unicode characters encoding recency. A tab bar at the top controls time scale.

It answers one question at a glance: **where has my attention been, and when?**

---

## Visual Design

```
[ day ][ week ][ 2-week ][ month ][ quarter ][ half ][ year ][ 5yr ][ decade ]
────────────────────────────────────────────────────────────────────────────────
airlock       ████▓▓▓▓▓▓░░░░░░░░░    ▒░░░░░░░░░░░░░░░░░░░░░░░░░░░████▓▓▒░
mesh          ████▓▓▒░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░
airlock-cli         ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░████▓▓▓▒▒░░░░░░░░░░░░
airlock-core  ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░
pulse                                                             ████▓▓▒░░
────────────────────────────────────────────────────────────────────────────────
now ◄─────────────────────────────────────────────────────────── past
```

### Shade Encoding

| Char | Unicode | Meaning |
|------|---------|---------|
| `█` | U+2588 | Hot — actual touch event bloom |
| `▓` | U+2593 | Warm — recent echo |
| `▒` | U+2592 | Cool — fading |
| `░` | U+2591 | Cold — trail |
| ` ` | space  | Nothing — no data or project didn't exist yet |

### Tail Shape

Each touch event renders a configurable bloom + decay tail:

```
████▓▓▓▓▓▓▒▒▒▒░░░░░░░░░
```

Controlled by env vars (see Config section).

---

## Data Model

Minimal. One record per project touch event.

```json
{ "project": "airlock", "touched_at": 1741234567 }
```

Persisted to `~/.pulse/events.log` as newline-delimited JSON. Append only. Never overwritten.

One level deep watch on `~/repos/*` only. Directory mtime on the project folder. Individual files are irrelevant — Pulse watches projects, not files.

---

## Critical Path

```
┌─────────────────────────────────────────────────────────────┐
│ Phase 1 — Data layer          [watcher + event log]  30 min │
│     └── Phase 2 — Renderer    [ASCII + layout]       45 min │
│              └── Phase 3 — Popup   [tmux integration] 20 min│
│                   └── Phase 4 — Interactivity         30 min│
│                        └── Phase 5 — Config + polish  15 min│
└─────────────────────────────────────────────────────────────┘
Total estimated: ~2.5 hrs
```

Phases are sequential — each depends on the previous. No parallelization opportunity. Ship fast, iterate.

---

## Phases

### Phase 1 — Data Layer (~30 min)

**Goal:** Watch `~/repos/*` and append touch events to log.

- `chokidar` watching `~/repos` at depth 1 (directories only)
- On directory mtime change: append `{ project, touched_at }` to `~/.pulse/events.log`
- Lazy startup: stat all project dirs on start, trickle results in, chokidar takes over for live events
- Ignore: `node_modules`, `.git`, hidden dirs, non-directory entries
- Daemon mode: runs in background, started by Mesh layout boot

**Deliverable:** `pulse-watcher.js` — starts, watches, appends. Nothing else.

---

### Phase 2 — Renderer (~45 min)

**Goal:** Read event log, render ASCII pulse view to stdout.

- Read `~/.pulse/events.log`
- Accept terminal width as argument (default: `$COLUMNS`)
- Accept time scale as argument (default: `week`)
- For each project: compute activity buckets across X axis
- Render tab bar at top, separator, then one row per project
- Each row: project name (left-padded to longest name + 2), then pulse trail
- Tail shape applied per touch event — bloom expands left, decays right
- Multiple touches in same time bucket compound (wider bloom or brighter shade)
- Row Y position: alphabetical by default, most-recently-active-first option
- Reflows correctly to any terminal width passed in

**Shade logic per character position:**
```
distance from touch event (in time buckets):
  0 to HOT_WIDTH         → █
  HOT to WARM_WIDTH      → ▓
  WARM to COOL_WIDTH     → ▒
  COOL to COLD_WIDTH     → ░
  beyond COLD_WIDTH      → space (unless another event picks up)
```

**Deliverable:** `pulse-render.js` — reads log, accepts args, writes to stdout.

---

### Phase 3 — Popup Integration (~20 min)

**Goal:** Bind Pulse to a tmux keybind as a full-width popup.

- tmux `display-popup` binding — suggested key: `prefix + p`
- Popup width: 100% of terminal
- Popup height: configurable, default 40% of terminal height
- Popup invokes renderer with current `$COLUMNS` and last used time scale
- Last used time scale persisted to `~/.pulse/state.json`
- Popup is resizable — on resize, renderer reruns with new dimensions
- Dismiss with `q` or `Escape`

**Deliverable:** tmux config snippet + `pulse.sh` launcher script.

---

### Phase 4 — Interactivity (~30 min)

**Goal:** Tab bar clicks change time scale. Trail clicks show project detail.

**Time scale tabs:**
- Rendered as `[ day ][ week ][ 2-week ][ month ][ quarter ][ half ][ year ][ 5yr ][ decade ]`
- Active tab inverted/highlighted
- Mouse click on tab: detect column position, map to scale, re-render
- `[` and `]` keys step through scales left and right
- Scale persisted to `~/.pulse/state.json` on change

**Trail clicks:**
- Mouse click on any position in pulse area
- Map column position → time value, row position → project name
- Display popup detail: project name, timestamp, git log entry for that date if available
- Detail appears as a secondary floating popup or inline below the row

**Deliverable:** Mouse event handling in renderer, key bindings wired.

---

### Phase 5 — Config + Polish (~15 min)

**Goal:** Env var config, sensible defaults, Mesh layout integration.

**Env vars:**
```bash
PULSE_REPOS_DIR=~/repos          # where to watch
PULSE_LOG=~/.pulse/events.log    # event log path
PULSE_STATE=~/.pulse/state.json  # persisted state

# Tail shape (characters wide per region)
PULSE_BLOCK_HOT=4                # █ bloom width
PULSE_BLOCK_WARM=6               # ▓ echo width  
PULSE_BLOCK_COOL=4               # ▒ cool width
PULSE_BLOCK_COLD=9               # ░ cold trail width

# Display
PULSE_SORT=recent                # recent | alpha
PULSE_DEFAULT_SCALE=week         # default time scale on open
PULSE_HEIGHT=40                  # popup height as % of terminal
```

**Polish:**
- Project names truncated gracefully if terminal too narrow
- Minimum viable render at 80 cols
- Empty state message if no events logged yet
- `pulse --reset` clears log and state

**Deliverable:** Config documented, defaults set, wired into Mesh layout boot.

---

## File Structure

```
~/repos/pulse/
├── pulse-watcher.js     # chokidar daemon, appends to event log
├── pulse-render.js      # reads log, renders to stdout
├── pulse.sh             # launcher: sets env, calls renderer
├── package.json
├── .env.example
└── README.md

~/.pulse/
├── events.log           # append-only event log
└── state.json           # last scale, last sort, etc
```

---

## Stack

- **Node.js** — ships fast, proves the idea
- **chokidar** — fs watching
- **stdout only** — no blessed, no ratatui, pure character output
- Rust rewrite candidate if it earns it

---

## Bookmarked Ideas (Post-MVP)

- Hash-chained event log for tamper-evident session history
- Auto-save last turn (user + agent) to timestamped files
- Grab last agent output keybind → vim scratch pane
- Freeze all streams keybind — pause all pane output, catch up on release
- Multi-project momentum view over time integrated with Airlock project awareness
- Rust rewrite of watcher daemon for long-running stability

---

## Definition of Done

- [ ] Watcher daemon starts with Mesh layout, appends events silently
- [ ] `prefix + p` opens popup over current layout without disruption
- [ ] Tab bar renders, clicks and bracket keys change scale, view reflows
- [ ] Tail shape renders correctly with five shades
- [ ] Trail is clickable end to end — no hunting for dots
- [ ] Env vars override all defaults
- [ ] Works at 80, 120, and 253 cols
- [ ] Dismisses cleanly, returns focus to previous pane
