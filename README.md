# 🫀 Pulse

> **Where has my attention been, and when?**

![Pulse — project activity EKG](assets/project-history.png)

Pulse is a terminal-based temporal activity viewer that renders your project activity as a horizontal EKG heartbeat. Every project in `~/repos` gets its own row — time flows right to left, with **now** on the left and **history** trailing right. Activity blooms as Unicode block shading, giving you an instant visual read on your work patterns. 📊

![Node.js](https://img.shields.io/badge/Node.js-ES_Modules-339933?logo=node.js&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)
![Version](https://img.shields.io/badge/version-0.1.0-orange)

---

## ✨ Why Pulse Exists

When you're juggling multiple projects, it's easy to lose track of where your time actually goes. Pulse answers that question **at a glance** — no dashboards, no browser tabs, no time-tracking apps. Just open a terminal popup and see your work heartbeat laid out in front of you. 💡

It was built as part of the [Mesh](https://github.com/user/mesh) ecosystem — a tmux-based development environment — but works standalone too.

---

## 🖥️ What It Looks Like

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

Each touch event produces a bloom + decay tail using five shade levels:

| Char | Meaning |
|------|---------|
| `█`  | 🔥 **Hot** — active touch event bloom |
| `▓`  | 🟠 **Warm** — recent echo |
| `▒`  | 🟡 **Cool** — fading |
| `░`  | 🔵 **Cold** — trail |
| ` `  | ⚫ **Nothing** — no data |

Projects are color-coded per row (🔴🟢🟡🔵🟣🩵⚪) so overlapping timelines are easy to distinguish.

---

## 📦 Dependencies

**Node.js** (ESM) — no npm dependencies.

**`tree`** (optional but recommended) — used by the watcher for accurate startup scans. Without it, cold-start timestamps fall back to root directory mtime only.

```bash
# macOS
brew install tree

# Debian / Ubuntu
sudo apt install tree

# Fedora / RHEL
sudo dnf install tree
```

---

## 🚀 Installation

```bash
# Clone it
git clone https://github.com/user/pulse.git ~/repos/pulse
cd ~/repos/pulse

# Link the binaries globally
npm link
```

This gives you two commands: `pulse` (the viewer) and `pulse-watcher` (the daemon).

---

## 🏃 Quick Start

### 1️⃣ Start the watcher daemon

```bash
pulse-watcher
```

This watches `~/repos` for file changes and logs touch events to `~/.pulse/events.log`. Run it in the background or as part of your tmux session boot.

### 2️⃣ View your pulse

```bash
pulse
```

Opens the interactive TUI. That's it! 🎉

---

## ⌨️ Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `[` | ⬅️ Zoom in (shorter time scale) |
| `]` | ➡️ Zoom out (longer time scale) |
| `↑` / `↓` | 🔼🔽 Move cursor between projects |
| `Page Up` / `Page Down` | ⏫⏬ Scroll viewport by page |
| `Enter` | 📂 Open project at cursor (runs `dev <project-dir>`) |
| `Escape` | 🧹 Clear search (or quit if search is empty) |
| `Ctrl+C` | 🚪 Quit |
| Any letter | 🔍 Start live search filtering |
| `Backspace` | ✏️ Delete last search character |

### 🔍 Live Search Filtering

![Live search filtering](assets/text-search.png)

### 🖱️ Mouse Support

| Action | Effect |
|--------|--------|
| **Click tab bar** | 🔀 Switch time scale |
| **Click project row** | 📂 Open that project |
| **Scroll wheel** | 🔄 Scroll the project list |

---

## 📐 Time Scales

Pulse supports **9 time scales** you can flip between instantly:

| Scale | Window | Grid Lines |
|-------|--------|------------|
| `day` | 24 hours | Every hour |
| `week` | 7 days | Every day |
| `2-week` | 14 days | Every day |
| `month` | 30 days | Every week |
| `quarter` | 90 days | Every month |
| `half` | 6 months | Every month |
| `year` | 12 months | Every month |
| `5yr` | 5 years | Every year |
| `decade` | 10 years | Every year |

The active scale is highlighted in the tab bar and persisted between sessions. ✅

---

## ⚙️ Settings & Configuration

Pulse is configured entirely through **environment variables** — no config files needed. All settings have sensible defaults so it works out of the box. 🎯

### 📁 Paths

| Variable | Default | Description |
|----------|---------|-------------|
| `PULSE_REPOS_DIR` | `~/repos` | 📂 Directory to watch for projects |
| `PULSE_DIR` | `~/.pulse` | 💾 Where Pulse stores its data |
| `PULSE_LOG` | `~/.pulse/events.log` | 📝 Event log file (append-only NDJSON) |
| `PULSE_STATE` | `~/.pulse/state.json` | 🔖 Persisted UI state (last scale, etc.) |

### 🎨 Tail Shape

Control how the EKG bloom looks by adjusting the width (in columns) of each shade region:

| Variable | Default | Shade | Description |
|----------|---------|-------|-------------|
| `PULSE_BLOCK_HOT` | `4` | `█` | 🔥 Bloom width (solid block) |
| `PULSE_BLOCK_WARM` | `6` | `▓` | 🟠 Echo width |
| `PULSE_BLOCK_COOL` | `4` | `▒` | 🟡 Fade width |
| `PULSE_BLOCK_COLD` | `9` | `░` | 🔵 Trail width |

**Example** — wider, more dramatic tails:

```bash
export PULSE_BLOCK_HOT=6
export PULSE_BLOCK_WARM=10
export PULSE_BLOCK_COOL=8
export PULSE_BLOCK_COLD=15
```

### 🖥️ Display

| Variable | Default | Description |
|----------|---------|-------------|
| `PULSE_SORT` | `recent` | 📊 Sort order: `recent` (most active first) or `alpha` |
| `PULSE_DEFAULT_SCALE` | `week` | 📐 Initial time scale when opening |
| `PULSE_SCAN_DEPTH` | `5` | 🔍 Max directory depth for startup scan (requires `tree`) |

### 🧮 Scale Priority

The active scale is resolved in this order:

1. `--scale` CLI argument (highest priority) 🥇
2. Persisted state in `~/.pulse/state.json` 🥈
3. `PULSE_DEFAULT_SCALE` env var 🥉
4. Fallback: `week` 🔄

---

## 🛠️ CLI Options

```bash
pulse [options]

Options:
  --scale <name>    Set the initial time scale
                    (day|week|2-week|month|quarter|half|year|5yr|decade)
  --sort <mode>     Sort projects: recent (default) or alpha
  --reset           🗑️ Clear all Pulse data (events.log + state.json)
```

### Examples

```bash
# View with monthly scale
pulse --scale month

# Alphabetical sort
pulse --sort alpha

# Pipe to file (non-interactive mode when not a TTY)
pulse --scale quarter > snapshot.txt

# Nuclear option — start fresh
pulse --reset
```

---

## 📂 Data Model

Pulse uses the simplest possible data format — **newline-delimited JSON** (NDJSON), append-only:

```json
{ "project": "airlock", "touched_at": 1741234567 }
{ "project": "mesh", "touched_at": 1741234890 }
```

The watcher debounces at **30 seconds** per project — rapid saves won't flood the log. ⏱️

### 📁 File Structure

```
~/.pulse/
├── events.log     📝 Append-only event log (NDJSON)
└── state.json     🔖 Last scale, sort, and UI state
```

---

## 🏗️ Architecture

Pulse is split into two standalone scripts:

| Component | File | Purpose |
|-----------|------|---------|
| 🔭 **Watcher** | `pulse-watcher.js` | Daemon that watches `~/repos` recursively and logs touch events |
| 📺 **Renderer** | `pulse-render.js` | Reads the event log and renders the interactive TUI |

They communicate through the shared event log — no IPC, no sockets, no complexity. The watcher writes, the renderer reads. Simple. 🤝

### ⚡ How the Watcher Works

1. On startup, deep-scans directory mtimes (up to 5 levels, respecting `.gitignore` via `tree`) to detect changes missed while the watcher was down
2. Starts a recursive `fs.watch` on `~/repos`
3. Maps file change events → project name (first path segment)
4. Debounces writes (30s per project)
5. Appends JSON events to the log file

### 🎬 How the Renderer Works

1. Reads the full event log
2. Discovers all project directories in `~/repos`
3. For each project, maps touch events to column positions based on the active time scale
4. Renders the bloom + decay tail for each event
5. Composites overlapping blooms (brightest shade wins)
6. Draws gridlines at time boundaries (hours/days/weeks/months/years)
7. Handles mouse, keyboard, and resize events in raw mode

---

## 🤝 Integration with Mesh / tmux

Add Pulse as a tmux popup bound to a key:

```bash
# In your tmux.conf or Mesh layout
bind h display-popup -E -w 100% -h 50% -x 0 -y 999 "pulse"
```

Start the watcher in your session boot script:

```bash
# In your .tmux.conf or layout boot
run-shell "pulse-watcher &"
```

---

## 💡 Tips & Tricks

- 🔍 **Just start typing** to filter projects — no need to press `/` first
- 🔄 **Scale is remembered** between sessions, so you'll pick up where you left off
- 📏 **Works at any width** — reflows from 80 columns to ultrawide
- 🖱️ **Click the tab bar** for quick scale switching
- ⬛ **Non-TTY mode** — pipe the output to a file for snapshots or embedding

---

## 📜 License

MIT

---

<p align="center">
  🫀 <em>Keep your finger on the pulse.</em> 🫀
</p>
