#!/usr/bin/env node

import { watch, statSync, mkdirSync, readFileSync, appendFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'

const REPOS_DIR = resolve(process.env.PULSE_REPOS_DIR || join(homedir(), 'repos'))
const PULSE_DIR = resolve(process.env.PULSE_DIR || join(homedir(), '.pulse'))
const LOG_FILE = resolve(process.env.PULSE_LOG || join(PULSE_DIR, 'events.log'))
const DEBOUNCE_MS = 30_000

mkdirSync(PULSE_DIR, { recursive: true })

const lastLogged = new Map()

function logTouch(project, epochSec) {
	const now = epochSec || Math.floor(Date.now() / 1000)
	const prev = lastLogged.get(project) || 0
	if (now - prev < DEBOUNCE_MS / 1000) return
	lastLogged.set(project, now)
	const line = JSON.stringify({ project, touched_at: now }) + '\n'
	appendFileSync(LOG_FILE, line)
	process.stderr.write(`pulse: ${project} @ ${now}\n`)
}

function isIgnored(name) {
	return name.startsWith('.') || name === 'node_modules'
}

function listProjects() {
	try {
		return readdirSync(REPOS_DIR, { withFileTypes: true })
			.filter(d => d.isDirectory() && !isIgnored(d.name))
			.map(d => d.name)
	} catch (err) {
		process.stderr.write(`pulse: cannot read ${REPOS_DIR}: ${err.message}\n`)
		return []
	}
}

function loadLastRecorded() {
	const map = new Map()
	try {
		const data = readFileSync(LOG_FILE, 'utf8')
		for (const line of data.split('\n')) {
			if (!line.trim()) continue
			try {
				const ev = JSON.parse(line)
				map.set(ev.project, ev.touched_at)
			} catch { /* skip malformed lines */ }
		}
	} catch { /* file doesn't exist yet */ }
	return map
}

function startupScan() {
	const recorded = loadLastRecorded()

	// Seed lastLogged from existing records to respect debounce
	for (const [project, ts] of recorded) {
		lastLogged.set(project, ts)
	}

	const projects = listProjects()
	const now = Math.floor(Date.now() / 1000)

	for (const name of projects) {
		try {
			const st = statSync(join(REPOS_DIR, name))
			const mtime = Math.floor(st.mtimeMs / 1000)
			const last = recorded.get(name) || 0
			if (mtime > last) {
				logTouch(name, now)
			}
		} catch { /* skip inaccessible dirs */ }
	}
}

function projectFromPath(filename) {
	// filename is relative to REPOS_DIR
	// e.g. "foo/bar/baz.js" or "foo" — extract first segment
	if (!filename) return null
	const first = filename.split(/[/\\]/)[0]
	if (!first || isIgnored(first)) return null
	// Verify it's actually a directory in REPOS_DIR
	try {
		const st = statSync(join(REPOS_DIR, first))
		if (!st.isDirectory()) return null
	} catch { return null }
	return first
}

function startWatcher() {
	process.stderr.write(
		`pulse: watching ${REPOS_DIR} → ${LOG_FILE}\n`
	)

	const ac = new AbortController()

	const watcher = watch(
		REPOS_DIR,
		{ recursive: true, signal: ac.signal },
		(_eventType, filename) => {
			if (!filename) return
			const project = projectFromPath(filename)
			if (!project) return
			// Ignore writes to pulse's own log
			if (project === 'pulse' &&
				filename.includes('.pulse')) return
			logTouch(project)
		}
	)

	watcher.on('error', (err) => {
		process.stderr.write(`pulse: watcher error: ${err.message}\n`)
	})

	const shutdown = () => {
		process.stderr.write('pulse: shutting down\n')
		ac.abort()
		process.exit(0)
	}
	process.on('SIGINT', shutdown)
	process.on('SIGTERM', shutdown)
}

startupScan()
startWatcher()
