#!/usr/bin/env node

import {
	statSync, readFileSync, writeFileSync,
	unlinkSync, mkdirSync, readdirSync
} from 'node:fs'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { execSync } from 'node:child_process'

// ── Config ──────────────────────────────────────────────────────────

const REPOS_DIR = resolve(
	process.env.PULSE_REPOS_DIR
	|| join(homedir(), 'repos')
)
const PULSE_DIR = resolve(
	process.env.PULSE_DIR || join(homedir(), '.pulse')
)
const STATE_FILE = resolve(
	process.env.PULSE_STATE || join(PULSE_DIR, 'state.json')
)
const SCAN_DEPTH = parseInt(
	process.env.PULSE_SCAN_DEPTH, 10
) || 5

const TAIL_HOT = 1   // hot bloom cols (left of touch)
const TAIL_LEN = 4   // decay cols (right of touch)
const STEPS = 16

function fg(r, g, b) {
	return `\x1b[38;2;${r};${g};${b}m`
}

// Per-row hue gradient endpoints [hot, cold]
// as [r,g,b] — intermediate steps are interpolated
const ROW_ENDPOINTS = [
	// red → purple
	[[255,50,50],   [40,6,48]],
	// green → deep teal
	[[50,255,50],   [6,35,58]],
	// yellow → deep red-brown
	[[255,255,50],  [55,22,6]],
	// blue → deep magenta
	[[70,70,255],   [38,6,48]],
	// magenta → dark orange
	[[255,50,255],  [52,8,18]],
	// cyan → deep indigo
	[[50,255,255],  [6,25,55]],
	// white → deep purple
	[[230,230,240], [28,18,48]],
]

function buildPalettes() {
	return ROW_ENDPOINTS.map(([hot, cold]) => {
		const pal = [null]
		for (let i = 1; i <= STEPS; i++) {
			const t = (i - 1) / (STEPS - 1)
			const r = Math.round(
				cold[0] + (hot[0] - cold[0]) * t
			)
			const g = Math.round(
				cold[1] + (hot[1] - cold[1]) * t
			)
			const b = Math.round(
				cold[2] + (hot[2] - cold[2]) * t
			)
			pal.push(fg(r, g, b))
		}
		return pal
	})
}

const ROW_PALETTES = buildPalettes()

const SCALES = [
	{ name: 'day',     seconds: 86400,     grid: 3600 },
	{ name: 'week',    seconds: 604800,    grid: 86400 },
	{ name: '2-week',  seconds: 1209600,   grid: 86400 },
	{ name: 'month',   seconds: 2592000,   grid: 604800 },
	{ name: 'quarter', seconds: 7776000,   grid: 2592000 },
	{ name: 'half',    seconds: 15552000,  grid: 2592000 },
	{ name: 'year',    seconds: 31536000,  grid: 2592000 },
	{ name: '5yr',     seconds: 157680000, grid: 31536000 },
	{ name: 'decade',  seconds: 315360000, grid: 31536000 },
]

const GRID_CHAR = '┊'
const DIM = '\x1b[2m'
const RESET = '\x1b[0m'

// ── CLI args ────────────────────────────────────────────────────────

function parseArgs(argv) {
	const args = argv.slice(2)
	const opts = {
		scale: null,
		sort: process.env.PULSE_SORT || 'recent',
		reset: false,
	}
	for (let i = 0; i < args.length; i++) {
		if (args[i] === '--scale' && args[i + 1]) {
			opts.scale = args[++i]
		} else if (args[i] === '--sort' && args[i + 1]) {
			opts.sort = args[++i]
		} else if (args[i] === '--reset') {
			opts.reset = true
		}
	}
	return opts
}

// ── State persistence ───────────────────────────────────────────────

function loadState() {
	try {
		return JSON.parse(readFileSync(STATE_FILE, 'utf8'))
	} catch {
		return {}
	}
}

function saveState(patch) {
	mkdirSync(PULSE_DIR, { recursive: true })
	const state = { ...loadState(), ...patch }
	writeFileSync(STATE_FILE, JSON.stringify(state) + '\n')
}

// ── Deep scan ───────────────────────────────────────────────────────

let hasTree = null

function deepMtimes(projectDir) {
	if (hasTree === null) {
		try {
			execSync('which tree', { stdio: 'ignore' })
			hasTree = true
		} catch {
			hasTree = false
			process.stderr.write(
				'pulse: tree not found — ' +
				'install for better scans ' +
				'(brew install tree)\n'
			)
		}
	}

	const mtimes = []

	if (hasTree) {
		const out = execSync(
			`tree -d -L ${SCAN_DEPTH}` +
			` --gitignore -f -i` +
			` --noreport "${projectDir}"`,
			{
				encoding: 'utf8',
				stdio: ['pipe', 'pipe', 'ignore'],
			}
		)
		for (const d of out.split('\n')) {
			if (!d) continue
			try {
				mtimes.push(Math.floor(
					statSync(d).mtimeMs / 1000
				))
			} catch { /* skip */ }
		}
	} else {
		try {
			mtimes.push(Math.floor(
				statSync(projectDir).mtimeMs / 1000
			))
		} catch { /* skip */ }
	}

	return mtimes
}

function scanProjects() {
	const projectEvents = new Map()
	try {
		const dirs = readdirSync(
			REPOS_DIR, { withFileTypes: true }
		)
		for (const d of dirs) {
			if (!d.isDirectory()) continue
			if (d.name.startsWith('.')) continue
			if (d.name === 'node_modules') continue
			const mtimes = deepMtimes(
				join(REPOS_DIR, d.name)
			)
			projectEvents.set(d.name, mtimes)
		}
	} catch { /* repos dir missing */ }
	return projectEvents
}

// ── Shade computation ───────────────────────────────────────────────

function shadeForDistance(dist) {
	if (dist <= 0 && dist > -TAIL_HOT) return STEPS
	if (dist < 0) return 0
	if (dist >= TAIL_LEN) return 0
	const decay = STEPS - 1
	const step = decay - Math.floor(
		dist / TAIL_LEN * decay
	)
	return Math.max(1, Math.min(decay, step))
}

// ── Gridlines ───────────────────────────────────────────────────────

const SHORT_DAYS = [
	'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'
]
const SHORT_MONTHS = [
	'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
	'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
]

function gridLabel(epochSec, scaleName) {
	const d = new Date(epochSec * 1000)
	const h = d.getHours()
	switch (scaleName) {
		case 'day': {
			if (h === 12) return '12noon'
			const suffix = h < 12 ? 'am' : 'pm'
			return `${h}${suffix}`
		}
		case 'week':
		case '2-week':
			return SHORT_DAYS[d.getDay()]
		case 'month': {
			const start = new Date(d.getFullYear(), 0, 1)
			const diff = (d - start) / 86400000
			const wk = Math.ceil(
				(diff + start.getDay() + 1) / 7
			)
			return `w${wk} ${SHORT_MONTHS[d.getMonth()]}`
		}
		case 'quarter':
		case 'half':
		case 'year':
			return SHORT_MONTHS[d.getMonth()]
		case '5yr':
		case 'decade':
			return `${d.getFullYear()}`
		default:
			return ''
	}
}

function getGridColumns(
	now, secsPerCol, trailWidth, gridEvery, scaleName
) {
	const cols = new Map()
	const nd = new Date(now * 1000)

	// Build a local-time-aligned boundary iterator
	let d
	let step

	if (gridEvery === 3600) {
		d = new Date(nd)
		d.setMinutes(0, 0, 0)
		step = () => d.setHours(d.getHours() - 1)
	} else if (gridEvery === 86400) {
		d = new Date(nd)
		d.setHours(0, 0, 0, 0)
		step = () => d.setDate(d.getDate() - 1)
	} else if (gridEvery === 604800) {
		d = new Date(nd)
		d.setHours(0, 0, 0, 0)
		const dow = (d.getDay() + 6) % 7
		d.setDate(d.getDate() - dow)
		step = () => d.setDate(d.getDate() - 7)
	} else if (gridEvery <= 2592000) {
		d = new Date(nd.getFullYear(), nd.getMonth(), 1)
		step = () => d.setMonth(d.getMonth() - 1)
	} else {
		d = new Date(nd.getFullYear(), 0, 1)
		step = () => {
			d.setFullYear(d.getFullYear() - 1)
		}
	}

	while (true) {
		const epoch = Math.floor(d.getTime() / 1000)
		const age = now - epoch
		const col = Math.floor(age / secsPerCol)
		if (col >= trailWidth) break
		if (col >= 0) {
			cols.set(
				col, gridLabel(epoch, scaleName)
			)
		}
		step()
	}

	return cols
}

function buildDateRow(
	gridCols, nameCol, trailWidth,
	now, secsPerCol, scaleName
) {
	const buf = new Array(trailWidth).fill(' ')
	const positions = [...gridCols.keys()]
		.sort((a, b) => a - b)
	const edges = [0, ...positions, trailWidth]

	for (let i = 0; i < edges.length - 1; i++) {
		const start = edges[i]
		const end = edges[i + 1]
		if (end - start < 2) continue
		const mid = Math.floor((start + end) / 2)
		const epoch = now - Math.floor(
			mid * secsPerCol
		)
		const label = gridLabel(epoch, scaleName)
		const lStart = Math.max(
			start,
			Math.floor(mid - label.length / 2)
		)
		for (let j = 0; j < label.length; j++) {
			const pos = lStart + j
			if (pos >= start && pos < end
				&& pos < trailWidth) {
				buf[pos] = label[j]
			}
		}
	}

	return ' '.repeat(nameCol) +
		`${DIM}${buf.join('')}${RESET}`
}

// ── Tab bar ─────────────────────────────────────────────────────────

function buildTabBar(activeScale) {
	let text = ''
	let col = 0
	const hitRanges = []
	for (const s of SCALES) {
		const label = `[ ${s.name} ]`
		const start = col
		col += label.length
		hitRanges.push({ start, end: col, scale: s.name })
		if (s.name === activeScale) {
			text += `\x1b[7m${label}\x1b[0m`
		} else {
			text += label
		}
	}
	return { text, hitRanges }
}

// ── Render frame ────────────────────────────────────────────────────

function renderFrame(
	scale, sort, projectEvents, search = ''
) {
	const width = process.stdout.columns || 80
	const layout = { tabRow: 0, projectRows: [], nameCol: 0 }

	if (projectEvents.size === 0) {
		return {
			lines: ['No projects found in ' + REPOS_DIR],
			layout,
			tabBar: buildTabBar(scale),
		}
	}

	const scaleEntry = SCALES.find(s => s.name === scale)
	if (!scaleEntry) {
		return {
			lines: [`Unknown scale: ${scale}`],
			layout,
			tabBar: buildTabBar(scale),
		}
	}

	// Sort
	let projectNames = [...projectEvents.keys()]
	if (sort === 'alpha') {
		projectNames.sort((a, b) =>
			a.localeCompare(b, undefined, { sensitivity: 'base' })
		)
	} else {
		projectNames.sort((a, b) => {
			const aTs = projectEvents.get(a)
			const bTs = projectEvents.get(b)
			const aMax = aTs.length ? Math.max(...aTs) : -1
			const bMax = bTs.length ? Math.max(...bTs) : -1
			return bMax - aMax
		})
	}

	// Filter by search
	const query = search.toLowerCase()
	if (query) {
		projectNames = projectNames.filter(
			n => n.toLowerCase().includes(query)
		)
	}

	if (projectNames.length === 0) {
		return {
			lines: [
				buildTabBar(scale).text,
				'─'.repeat(width),
				`  no matches for "${search}"`,
				'─'.repeat(width),
				search
					? `/ ${search}`
					: 'now ◄' +
						'─'.repeat(Math.max(0, width - 10)) +
						' past',
			],
			layout,
			tabBar: buildTabBar(scale),
		}
	}

	// Layout
	const maxNameLen = Math.max(...projectNames.map(n => n.length))
	const nameCol = maxNameLen + 2
	layout.nameCol = nameCol
	const trailWidth = width - nameCol

	if (trailWidth < 10) {
		return { lines: ['Terminal too narrow.'], layout, tabBar: buildTabBar(scale) }
	}

	const now = Math.floor(Date.now() / 1000)
	const totalSpan = scaleEntry.seconds
	const secsPerCol = totalSpan / trailWidth

	const tabBar = buildTabBar(scale)
	const gridCols = getGridColumns(
		now, secsPerCol, trailWidth,
		scaleEntry.grid, scale
	)
	const hr = '─'.repeat(width)
	const lines = []

	// Tab bar (row 0)
	lines.push(tabBar.text)
	// Date labels (row 1)
	lines.push(buildDateRow(
		gridCols, nameCol, trailWidth,
		now, secsPerCol, scale
	))
	// Top rule (row 2)
	lines.push(hr)

	// Project rows (row 2+)
	for (let pi = 0; pi < projectNames.length; pi++) {
		const name = projectNames[pi]
		const touches = projectEvents.get(name)
		const row = new Array(trailWidth).fill(0)

		for (const ts of touches) {
			const age = now - ts
			if (age < 0) continue
			const touchCol = Math.floor(age / secsPerCol)
			if (touchCol >= trailWidth + TAIL_LEN) continue

			for (let c = 0; c < trailWidth; c++) {
				const dist = c - touchCol
				const shade = shadeForDistance(dist)
				if (shade > row[c]) row[c] = shade
			}
		}

		const palette = ROW_PALETTES[
			pi % ROW_PALETTES.length
		]
		const trail = row.map((s, c) => {
			if (s > 0) {
				return `${palette[s]}█${RESET}`
			}
			if (gridCols.has(c)) {
				return `${DIM}${GRID_CHAR}${RESET}`
			}
			return ' '
		}).join('')
		const padded = name.padStart(nameCol - 2)
		let label
		if (query) {
			const idx = name.toLowerCase().indexOf(query)
			const padStart = padded.length - name.length
			const pre = padded.slice(0, padStart + idx)
			const match = padded.slice(
				padStart + idx, padStart + idx + query.length
			)
			const post = padded.slice(
				padStart + idx + query.length
			)
			label = `${pre}\x1b[2m\x1b[43m\x1b[30m${match}${RESET}${post}  `
		} else {
			label = padded + '  '
		}
		lines.push(label + trail)

		layout.projectRows.push({
			row: pi + 3,
			name,
			secsPerCol,
			now,
		})
	}

	// Bottom rule
	lines.push(hr)

	// Footer
	if (search) {
		const prompt = `/ ${search}`
		const pad = Math.max(0, width - prompt.length)
		lines.push(prompt + ' '.repeat(pad))
	} else {
		lines.push(
			'now ◄' +
			'─'.repeat(Math.max(0, width - 10)) +
			' past'
		)
	}

	return { lines, layout, tabBar }
}

// ── ANSI helpers ────────────────────────────────────────────────────

const ESC = '\x1b'
const ALT_ON = `${ESC}[?1049h`
const ALT_OFF = `${ESC}[?1049l`
const CURSOR_HIDE = `${ESC}[?25l`
const CURSOR_SHOW = `${ESC}[?25h`
const MOUSE_ON = `${ESC}[?1000h${ESC}[?1006h`
const MOUSE_OFF = `${ESC}[?1000l${ESC}[?1006l`
const CLEAR = `${ESC}[2J${ESC}[H`

// ── Mouse parsing (SGR mode) ────────────────────────────────────────

function parseMouseSGR(buf) {
	const str = buf.toString()
	// SGR: \x1b[<btn;col;row[Mm]
	const m = str.match(/\x1b\[<(\d+);(\d+);(\d+)([Mm])/)
	if (!m) return null
	const btn = parseInt(m[1], 10)
	const col = parseInt(m[2], 10) - 1  // 1-based → 0-based
	const row = parseInt(m[3], 10) - 1
	const press = m[4] === 'M'
	return { btn, col, row, press }
}

// ── Main ────────────────────────────────────────────────────────────

function main() {
	const opts = parseArgs(process.argv)

	// --reset
	if (opts.reset) {
		try { unlinkSync(STATE_FILE) } catch {}
		process.stdout.write('Pulse state cleared.\n')
		process.exit(0)
	}

	// Resolve initial scale: CLI > state > env > default
	const state = loadState()
	let currentScale = opts.scale
		|| state.scale
		|| process.env.PULSE_DEFAULT_SCALE
		|| 'week'
	let currentSort = opts.sort

	// Scan all projects once at startup
	const projectEvents = scanProjects()

	// Non-interactive if not a TTY
	if (!process.stdin.isTTY || !process.stdout.isTTY) {
		const { lines } = renderFrame(
			currentScale, currentSort, projectEvents
		)
		process.stdout.write(lines.join('\n') + '\n')
		return
	}

	// ── Interactive mode ──

	process.stdout.write(ALT_ON + CURSOR_HIDE + MOUSE_ON)
	process.stdin.setRawMode(true)
	process.stdin.resume()

	let lastTabBar = null
	let scrollOffset = 0
	let lastFrame = null
	let searchQuery = ''
	let cursorIdx = 0 // index into filtered project list

	function draw() {
		const frame = renderFrame(
			currentScale, currentSort,
			projectEvents, searchQuery
		)
		lastFrame = frame
		lastTabBar = frame.tabBar
		const { lines, layout } = frame

		const height = process.stdout.rows || 24
		// Pinned: tab bar (1) + date row (1) + top rule (1)
		//       + bottom rule (1) + footer (1)
		const viewportHeight = height - 5
		// lines[0] = tab bar, lines[1] = date row,
		// lines[2] = top rule
		// lines[3..n-3] = project rows
		// lines[n-2] = bottom rule, lines[n-1] = footer
		const projectLines = lines.slice(
			3, lines.length - 2
		)
		const totalProjects = projectLines.length
		const maxScroll = Math.max(
			0, totalProjects - viewportHeight
		)

		// Clamp cursor
		cursorIdx = Math.max(
			0, Math.min(cursorIdx, totalProjects - 1)
		)

		// Auto-scroll to keep cursor visible
		if (cursorIdx < scrollOffset) {
			scrollOffset = cursorIdx
		} else if (cursorIdx >= scrollOffset + viewportHeight) {
			scrollOffset = cursorIdx - viewportHeight + 1
		}
		scrollOffset = Math.min(scrollOffset, maxScroll)
		scrollOffset = Math.max(0, scrollOffset)

		const visible = projectLines.slice(
			scrollOffset, scrollOffset + viewportHeight
		)

		// Highlight cursor row (dim dark grey bg)
		const cursorInView = cursorIdx - scrollOffset
		const CUR_BG = '\x1b[48;5;236m'
		if (cursorInView >= 0 &&
			cursorInView < visible.length) {
			// Re-apply bg after every reset so it persists
			const patched = visible[cursorInView]
				.replaceAll('\x1b[0m', `\x1b[0m${CUR_BG}`)
			visible[cursorInView] =
				`${CUR_BG}${patched}${RESET}\x1b[K`
		}

		// Remap layout.projectRows to screen rows
		layout.visibleRows = []
		for (let i = 0; i < visible.length; i++) {
			const pi = scrollOffset + i
			if (pi < layout.projectRows.length) {
				layout.visibleRows.push({
					...layout.projectRows[pi],
					screenRow: i + 3
				})
			}
		}
		layout.maxScroll = maxScroll
		layout.viewportHeight = viewportHeight

		const out = [
			lines[0],                          // tab bar
			lines[1],                          // top rule
			...visible,                        // visible project rows
			lines[lines.length - 2],          // bottom rule
			lines[lines.length - 1],          // footer
		]

		process.stdout.write(CLEAR + out.join('\n'))
		return layout
	}

	let layout = draw()

	function changeScale(newScale) {
		if (newScale === currentScale) return
		currentScale = newScale
		saveState({ scale: currentScale })
		layout = draw()
	}

	function scaleStep(dir) {
		const idx = SCALES.findIndex(
			s => s.name === currentScale
		)
		const next = idx + dir
		if (next >= 0 && next < SCALES.length) {
			changeScale(SCALES[next].name)
		}
	}

	function scroll(delta) {
		const prev = scrollOffset
		scrollOffset += delta
		if (scrollOffset !== prev) layout = draw()
	}

	function cleanup() {
		process.stdout.write(
			MOUSE_OFF + CURSOR_SHOW + ALT_OFF
		)
		process.stdin.setRawMode(false)
		process.stdin.pause()
	}

	process.stdout.on('resize', () => {
		layout = draw()
	})

	process.stdin.on('data', (buf) => {
		const str = buf.toString()

		// Ctrl+C always quits
		if (str === '\x03') {
			cleanup()
			process.exit(0)
		}

		// Escape: clear search first, quit if empty
		if (buf.length === 1 && buf[0] === 0x1b) {
			if (searchQuery) {
				searchQuery = ''
				scrollOffset = 0
				cursorIdx = 0
				layout = draw()
			} else {
				cleanup()
				process.exit(0)
			}
			return
		}

		// Backspace
		if (str === '\x7f' || str === '\b') {
			if (searchQuery) {
				searchQuery = searchQuery.slice(0, -1)
				scrollOffset = 0
				cursorIdx = 0
				layout = draw()
			}
			return
		}

		// Enter: open project at cursor
		if (str === '\r' || str === '\n') {
			const row = (layout.projectRows || [])[cursorIdx]
			if (row) {
				cleanup()
				try {
					const projectDir = join(
						REPOS_DIR, row.name
					)
					execSync(
						`dev "${projectDir}"`,
						{
							stdio: 'inherit',
							cwd: projectDir
						}
					)
				} catch {}
				process.exit(0)
			}
			return
		}

		// Arrow keys (move cursor)
		if (str === '\x1b[A') {
			cursorIdx--; layout = draw(); return
		}
		if (str === '\x1b[B') {
			cursorIdx++; layout = draw(); return
		}

		// Page up/down
		if (str === '\x1b[5~') {
			cursorIdx -= (layout.viewportHeight || 10)
			layout = draw(); return
		}
		if (str === '\x1b[6~') {
			cursorIdx += (layout.viewportHeight || 10)
			layout = draw(); return
		}

		// Scale step (brackets don't search)
		if (str === '[') { scaleStep(-1); return }
		if (str === ']') { scaleStep(1); return }

		// Mouse
		const mouse = parseMouseSGR(buf)
		if (mouse) {
			// Scroll wheel
			if (mouse.btn === 64) {
				scroll(-3); return
			}
			if (mouse.btn === 65) {
				scroll(3); return
			}

			if (mouse.press && mouse.btn === 0) {
				// Tab bar click
				if (mouse.row === 0 && lastTabBar) {
					for (const r of lastTabBar.hitRanges) {
						if (mouse.col >= r.start &&
							mouse.col < r.end) {
							changeScale(r.scale)
							return
						}
					}
				}

				// Project lane click → dev
				const hit = (
					layout.visibleRows || []
				).find(
					p => p.screenRow === mouse.row
				)
				if (hit) {
					cleanup()
					try {
						const reposDir =
							process.env.PULSE_REPOS_DIR
							|| join(homedir(), 'repos')
						const projectDir = join(
							reposDir, hit.name
						)
						execSync(
							`dev "${projectDir}"`,
							{
								stdio: 'inherit',
								cwd: projectDir
							}
						)
					} catch {}
					process.exit(0)
				}
			}
			return
		}

		// Printable characters → search
		if (str.length === 1 && str >= ' ' && str <= '~'
			&& str !== '[' && str !== ']') {
			searchQuery += str
			scrollOffset = 0
			cursorIdx = 0
			layout = draw()
		}
	})

	// Cleanup on signals
	process.on('SIGINT', () => {
		cleanup(); process.exit(0)
	})
	process.on('SIGTERM', () => {
		cleanup(); process.exit(0)
	})
}

main()
