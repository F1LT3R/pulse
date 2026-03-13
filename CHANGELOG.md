# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Changed

- Startup scan now deep-scans directory mtimes (up to 5 levels) via `tree --gitignore` for accurate cold-start timestamps
- Falls back to root directory stat when `tree` is not installed

### Added

- `PULSE_SCAN_DEPTH` environment variable to control startup scan depth (default: `5`)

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
