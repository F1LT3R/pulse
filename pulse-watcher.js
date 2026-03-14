#!/usr/bin/env node

import {
	watch, statSync, mkdirSync,
	readFileSync, appendFileSync, readdirSync
} from 'node:fs'
import { execSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'

const REPOS_DIR = resolve(
	process.env.PULSE_REPOS_DIR
	|| join(homedir(), 'repos')
)
const PULSE_DIR = resolve(
	process.env.PULSE_DIR || join(homedir(), '.pulse')
)
const LOG_FILE = resolve(
	process.env.PULSE_LOG
	|| join(PULSE_DIR, 'events.log')
)
const DEBOUNCE_MS = 30_000
const SCAN_DEPTH = parseInt(
	process.env.PULSE_SCAN_DEPTH, 10
) || 5

mkdirSync(PULSE_DIR, { recursive: true })

const lastLogged = new Map()

function logTouch(project, epochSec) {
	const now = epochSec
		|| Math.floor(Date.now() / 1000)
	const prev = lastLogged.get(project) || 0
	if (now - prev < DEBOUNCE_MS / 1000) return
	lastLogged.set(project, now)
	const line = JSON.stringify({
		project, touched_at: now
	}) + '\n'
	appendFileSync(LOG_FILE, line)
	process.stderr.write(
		`pulse: ${project} @ ${now}\n`
	)
}

function isIgnored(name) {
	return name.startsWith('.')
		|| name === 'node_modules'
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
			} catch { /* skip malformed */ }
		}
	} catch { /* file doesn't exist yet */ }
	return map
}

// ── Deep scan (single pipeline) ─────────────────────────────────────

function startupScan() {
	const recorded = loadLastRecorded()

	// Seed lastLogged from existing records
	for (const [project, ts] of recorded) {
		lastLogged.set(project, ts)
	}

	const prefix = REPOS_DIR + '/'
	let useTree = false
	try {
		execSync('which tree', { stdio: 'ignore' })
		useTree = true
	} catch {
		process.stderr.write(
			'pulse: tree not found — ' +
			'install for better scans ' +
			'(brew install tree)\n'
		)
	}

	if (useTree) {
		const out = execSync(
			`tree -d -L ${SCAN_DEPTH + 1}` +
			` --gitignore -f -i` +
			` --noreport "${REPOS_DIR}"` +
			` | tr '\\n' '\\0'` +
			` | xargs -0` +
			` stat -f '%m %N'` +
			` 2>/dev/null || true`,
			{
				encoding: 'utf8',
				stdio: ['pipe', 'pipe', 'ignore'],
			}
		)
		for (const line of out.split('\n')) {
			if (!line) continue
			const sp = line.indexOf(' ')
			if (sp === -1) continue
			const mt = parseInt(
				line.slice(0, sp), 10
			)
			const path = line.slice(sp + 1)
			if (!path.startsWith(prefix)) continue
			const rel = path.slice(prefix.length)
			const sep = rel.indexOf('/')
			const project = sep === -1
				? rel : rel.slice(0, sep)
			if (!project) continue
			if (isIgnored(project)) continue
			const last = recorded.get(project) || 0
			if (mt > last) {
				logTouch(project, mt)
			}
		}
	} else {
		// Fallback: root dir stat only
		try {
			const dirs = readdirSync(
				REPOS_DIR, { withFileTypes: true }
			)
			for (const d of dirs) {
				if (!d.isDirectory()) continue
				if (isIgnored(d.name)) continue
				try {
					const mt = Math.floor(
						statSync(
							join(REPOS_DIR, d.name)
						).mtimeMs / 1000
					)
					const last = recorded.get(
						d.name
					) || 0
					if (mt > last) {
						logTouch(d.name, mt)
					}
				} catch { /* skip */ }
			}
		} catch { /* repos dir missing */ }
	}

	process.stderr.write(
		`pulse: startup scan complete\n`
	)
}

// ── File watcher ────────────────────────────────────────────────────

function projectFromPath(filename) {
	if (!filename) return null
	const first = filename.split(/[/\\]/)[0]
	if (!first || isIgnored(first)) return null
	try {
		const st = statSync(join(REPOS_DIR, first))
		if (!st.isDirectory()) return null
	} catch { return null }
	return first
}

function startWatcher() {
	process.stderr.write(
		`pulse: watching ${REPOS_DIR}` +
		` → ${LOG_FILE}\n`
	)

	const ac = new AbortController()

	const watcher = watch(
		REPOS_DIR,
		{ recursive: true, signal: ac.signal },
		(_eventType, filename) => {
			if (!filename) return
			const project = projectFromPath(filename)
			if (!project) return
			if (
				project === 'pulse'
				&& filename.includes('.pulse')
			) return
			logTouch(project)
		}
	)

	watcher.on('error', (err) => {
		process.stderr.write(
			`pulse: watcher error: ` +
			`${err.message}\n`
		)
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
