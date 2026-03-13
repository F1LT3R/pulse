# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Changed

- Removed watcher daemon — Pulse now scans directory mtimes directly on launch via `tree --gitignore`
- No persistent event log; all data comes from the filesystem
- 16-step interpolated color gradient with hue rotation replaces block character shading
- Per-event bloom shrunk to 5 columns; tail width emerges from data density
- Date label row added below tab bar (hours/days/weeks/months/years per scale)
- Grid boundaries aligned to local time

### Added

- `PULSE_SCAN_DEPTH` environment variable to control scan depth (default: `5`)

### Removed

- `pulse-watcher` daemon and `events.log`
- `PULSE_LOG` environment variable
- `PULSE_BLOCK_HOT/WARM/COOL/COLD` environment variables

## [0.1.0] - 2026-03-13

### Added

- Temporal EKG activity view for all projects in `~/repos`
- Watcher daemon (`pulse-watcher`) with 30s debounce
- Interactive TUI renderer (`pulse-render`) with raw mode
- 9 time scales: day, week, 2-week, month, quarter, half, year, 5yr, decade
- Clickable tab bar for scale switching
- `[` / `]` bracket keys to step through scales
- Live search filtering with match highlighting
- Cursor navigation with `↑`/`↓` and Enter to open projects
- Scrollable viewport with Page Up/Down and mouse wheel
- Escape key to clear search or dismiss
- Per-row color coding (7 rotating ANSI colors)
- Gridline overlays at time boundaries
- Environment variable configuration for all settings
- `--reset` flag to clear all data
- Non-interactive pipe mode for TTY detection
- Scale persistence across sessions via `state.json`
