/**
 * Reading the pick-error log (docs/ERROR-LOG.md): an .xlsx, a .csv, or rows pasted from
 * Excel, into plain rows. Runs in the browser, so other teams' rows never leave it.
 *
 * No Excel library on purpose: an .xlsx is a zip of XML, browsers unzip by themselves, and
 * the few columns needed are plain text and dates. Nothing here to keep up to date.
 */
import { addDays, isCalendarDate, toLocalISO } from './localDate'

export interface LogRow {
  username: string
  /** As in the Name column, '' when it's blank or #N/A. Only used to recognize people. */
  name: string
  date: string
  type: string
  operation: string
  delivery: string
  comment: string
}
export interface ErrorLog {
  rows: LogRow[]
  /** Rows with something in them but no username, or no date that can be read. */
  unreadable: number
}
export interface DateSpan { from: string; to: string }

/**
 * The columns the log is read by; any other is ignored. `starts`: how the heading begins,
 * letters only, so "Delivery #" and "delivery number" are the same. The upload screen's ⓘ
 * shows this very list, for whoever has to build the sheet again.
 */
export const LOG_COLUMNS = [
  { key: 'username', heading: 'Username', starts: /^user(name|id)?/, needed: true, holds: 'The work username of the person who made the error. This is how the app knows who it was.', example: 'smithjx12' },
  { key: 'date', heading: 'Date', starts: /^(error)?date/, needed: true, holds: 'The day of the error, month first.', example: '12/28/2026' },
  { key: 'type', heading: 'Error Type', starts: /^(errortype|typeoferror)/, needed: true, holds: 'What went wrong.', example: 'Quantity Short' },
  { key: 'operation', heading: 'Operation', starts: /^operation/, needed: true, holds: 'The job they were doing. It decides which hours the error is measured against. Best spelled like the job in this app.', example: 'Locus' },
  { key: 'delivery', heading: 'Delivery Number', starts: /^delivery/, needed: false, holds: 'Tells two errors on the same day apart.', example: '8040000001' },
  { key: 'comment', heading: 'Comments', starts: /^comment/, needed: false, holds: 'Anything worth reading at a review.', example: 'Underpick x2' },
  { key: 'name', heading: 'Name', starts: /^(employee)?name$/, needed: false, holds: 'First and last name. Only used to recognize a username the first time.', example: 'Jamie Smith' },
] as const
type Column = (typeof LOG_COLUMNS)[number]['key']
const NEEDED = LOG_COLUMNS.filter((c) => c.needed)
const NEEDS = `The log needs columns named ${NEEDED.slice(0, -1).map((c) => c.heading).join(', ')} and ${NEEDED.at(-1)!.heading}.`
/** The headings may sit under a title or two. */
const LOOK_FOR_HEADINGS = 30

const PROTECTED = "This file can't be opened here. It's either protected by your company or an old .xls file. Open it in Excel, then use “Copy paste entire sheet” below."
const NOT_EXCEL = "That isn't an Excel file. Choose the error log, an .xlsx or .csv file."
const BROKEN = "This Excel file couldn't be read. Open it in Excel, save it, and try again, or use “Copy paste entire sheet” below."

// ---- .xlsx --------------------------------------------------------------------------------------

/** The files in a zip by name, and how to read one ('' when it isn't there). */
async function unzip(buffer: ArrayBuffer): Promise<{ names: string[]; read: (name: string) => Promise<string> }> {
  const view = new DataView(buffer)
  let end = buffer.byteLength - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error(BROKEN)
  const files = new Map<string, { at: number; size: number; packed: boolean }>()
  let at = view.getUint32(end + 16, true)
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const nameLength = view.getUint16(at + 28, true)
    files.set(new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameLength)), {
      at: view.getUint32(at + 42, true), size: view.getUint32(at + 20, true), packed: view.getUint16(at + 10, true) !== 0,
    })
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  const read = async (name: string) => {
    const f = files.get(name)
    if (!f) return ''
    const start = f.at + 30 + view.getUint16(f.at + 26, true) + view.getUint16(f.at + 28, true)
    const bytes = new Blob([new Uint8Array(buffer, start, f.size)])
    return f.packed ? new Response(bytes.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : bytes.text()
  }
  return { names: [...files.keys()], read }
}

const ENTITY: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }
const plain = (xml: string) => xml
  .replace(/&(#x?)?(\w+);/g, (all, num, code) => (num ? String.fromCodePoint(parseInt(code, num === '#x' ? 16 : 10)) : ENTITY[code] ?? all))
  .replace(/_x000D_/g, '')
/** Every <tag>'s attributes and contents. Excel may put a prefix on the tags ("x:row"). */
const each = (xml: string, tag: string) =>
  xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${tag}>)`, 'g'))
const words = (xml: string) => [...each(xml.replace(/<(?:\w+:)?rPh[\s>][\s\S]*?<\/(?:\w+:)?rPh>/g, ''), 't')].map((m) => plain(m[2] ?? '')).join('')
const columnNumber = (ref: string) => [...ref.replace(/\d+/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1

/** A sheet as rows of text; `limit` stops early. Excel's own errors (#N/A) read as blank. */
function sheetCells(xml: string, shared: string[], limit = Infinity): string[][] {
  const out: string[][] = []
  for (const [, , inside = ''] of each(xml, 'row')) {
    const row: string[] = []
    for (const [, attributes = '', cell = ''] of each(inside, 'c')) {
      const column = attributes.match(/\sr="([A-Z]+)/)
      const kind = attributes.match(/\st="(\w+)"/)?.[1]
      const value = plain([...each(cell, 'v')][0]?.[2] ?? '')
      row[column ? columnNumber(column[1]!) : row.length] =
        kind === 's' ? shared[Number(value)] ?? '' : kind === 'inlineStr' ? words(cell) : kind === 'e' ? '' : value
    }
    out.push(Array.from(row, (v) => v ?? ''))
    if (out.length >= limit) break
  }
  return out
}

async function xlsxSheets(buffer: ArrayBuffer): Promise<{ sheets: string[][][]; from1904: boolean }> {
  const zip = await unzip(buffer)
  const names = zip.names.filter((n) => /^xl\/worksheets\/[^/]+\.xml$/i.test(n))
  if (!names.length) throw new Error(zip.names.some((n) => n.startsWith('xl/')) ? BROKEN : NOT_EXCEL)
  const shared = [...each(await zip.read('xl/sharedStrings.xml'), 'si')].map((m) => words(m[2] ?? ''))
  const sheets: string[][][] = []
  for (const name of names) {
    const xml = await zip.read(name)
    // Only a sheet with the headings is worth reading whole.
    sheets.push(sheetCells(xml, shared, findHeadings(sheetCells(xml, shared, LOOK_FOR_HEADINGS)).found >= NEEDED.length ? Infinity : LOOK_FOR_HEADINGS))
  }
  return { sheets, from1904: /date1904="(1|true)"/.test(await zip.read('xl/workbook.xml')) }
}

// ---- .csv, or pasted from Excel --------------------------------------------------------------------

export function splitText(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const separator = clean.includes('\t') ? '\t' : ','
  const rows: string[][] = [[]]
  let cell = '', quoted = false
  const endCell = () => { rows[rows.length - 1]!.push(cell); cell = '' }
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]!
    if (quoted) {
      if (c !== '"') cell += c
      else if (clean[i + 1] === '"') { cell += c; i++ } else quoted = false
    } else if (c === '"' && !cell) quoted = true
    else if (c === separator) endCell()
    else if (c === '\n') { endCell(); rows.push([]) } else if (c !== '\r') cell += c
  }
  endCell()
  return rows.map((r) => r.map((v) => (/^#(N\/A|REF!|VALUE!|NAME\?|DIV\/0!|NULL!|NUM!)$/.test(v.trim()) ? '' : v)))
}

// ---- Rows --------------------------------------------------------------------------------------------

/** Excel's day number (today is about 46,000) or a typed US date, as YYYY-MM-DD; null if neither. */
export function readDate(raw: string, from1904 = false): string | null {
  const s = raw.trim()
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    return new Date(Date.UTC(1899, 11, 30) + (Math.floor(Number(s)) + (from1904 ? 1462 : 0)) * 86_400_000).toISOString().slice(0, 10)
  }
  const us = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})(\s|$)/)
  const iso = us ? `${us[3]!.padStart(4, '20')}-${us[1]!.padStart(2, '0')}-${us[2]!.padStart(2, '0')}` : s.slice(0, 10)
  return isCalendarDate(iso) ? iso : null
}

function findHeadings(cells: string[][]): { row: number; at: Partial<Record<Column, number>>; found: number } {
  let best: ReturnType<typeof findHeadings> = { row: -1, at: {}, found: 0 }
  cells.slice(0, LOOK_FOR_HEADINGS).forEach((cell, row) => {
    const at: Partial<Record<Column, number>> = {}
    cell.forEach((text, i) => {
      const letters = text.toLowerCase().replace(/[^a-z]/g, '')
      const column = LOG_COLUMNS.find((c) => at[c.key] === undefined && c.starts.test(letters))?.key
      if (letters && column) at[column] = i
    })
    const found = NEEDED.filter((c) => at[c.key] !== undefined).length
    if (found > best.found) best = { row, at, found }
  })
  return best
}

const tidy = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()
/** 8.048249303E9, how Excel may store a long number, as it's shown. */
const wholeNumber = (s: string) => (/^\d(\.\d+)?E\+?\d+$/i.test(s) ? String(Number(s)) : s)

/** The log's rows out of every sheet that has its headings. `today`: a later date is a typo. */
export function toLog(sheets: string[][][], today: string, from1904 = false): ErrorLog {
  const found = sheets.map((cells) => ({ cells, ...findHeadings(cells) }))
  const logs = found.filter((f) => f.found === NEEDED.length)
  if (!logs.length) {
    const closest = found.reduce((a, b) => (b.found > a.found ? b : a), { found: 0, at: {} } as (typeof found)[number])
    const missing = NEEDED.filter((c) => closest.at[c.key] === undefined).map((c) => `"${c.heading}"`)
    throw new Error(closest.found >= 2 ? `This has no ${missing.join(' or ')} column. ${NEEDS}` : `We couldn't find the error log in this. ${NEEDS}`)
  }
  // The same row on two sheets (a copy, or last year's tab) is one row: the most times any one sheet has it.
  const most = new Map<string, { row: LogRow; times: number }>()
  let unreadable = 0
  for (const { cells, row: top, at } of logs) {
    const here = new Map<string, number>()
    for (const cell of cells.slice(top + 1)) {
      const text = (c: Column) => (at[c] === undefined ? '' : tidy(cell[at[c]!]))
      const [username, rawDate] = [text('username').toLowerCase(), text('date')]
      if (!username && !rawDate && !text('type')) continue
      const date = readDate(rawDate, from1904)
      if (!username || !date || date > today) { unreadable++; continue }
      const row: LogRow = { username, name: text('name'), date, type: text('type'), operation: text('operation'), delivery: wholeNumber(text('delivery')), comment: text('comment') }
      const key = JSON.stringify(Object.values({ ...row, name: '' }))
      here.set(key, (here.get(key) ?? 0) + 1)
      const seen = most.get(key)
      if (!seen) most.set(key, { row, times: 1 })
      else seen.times = Math.max(seen.times, here.get(key)!)
    }
  }
  const rows = [...most.values()].flatMap(({ row, times }) => Array<LogRow>(times).fill(row))
  if (!rows.length) throw new Error('The headings are there, but no errors under them.')
  return { rows, unreadable }
}

export async function readLogFile(file: File, today: string): Promise<ErrorLog> {
  const buffer = await file.arrayBuffer()
  const start = buffer.byteLength >= 4 ? new DataView(buffer).getUint32(0) : 0
  if (start === 0xd0cf11e0) throw new Error(PROTECTED)
  if (start === 0x504b0304) {
    const { sheets, from1904 } = await xlsxSheets(buffer).catch((e) => { throw e instanceof RangeError || e instanceof TypeError ? new Error(BROKEN) : e })
    return toLog(sheets, today, from1904)
  }
  if (!/\.(csv|txt|tsv)$/i.test(file.name)) throw new Error(/\.xls[xmb]?$/i.test(file.name) ? PROTECTED : NOT_EXCEL)
  return toLog([splitText(new TextDecoder().decode(buffer))], today)
}
export const readPastedLog = (text: string, today: string): ErrorLog => toLog([splitText(text)], today)

/**
 * The days the log speaks for: first to last date, broken where nobody at the site logged
 * an error for over two weeks (a year typed wrong must not claim the years between).
 */
const LONGEST_QUIET_DAYS = 14
export function coveredDays(rows: Pick<LogRow, 'date'>[]): DateSpan[] {
  const out: DateSpan[] = []
  for (const date of [...new Set(rows.map((r) => r.date))].sort()) {
    const last = out[out.length - 1]
    if (last && date <= toLocalISO(addDays(new Date(`${last.to}T12:00:00`), LONGEST_QUIET_DAYS))) last.to = date
    else out.push({ from: date, to: date })
  }
  return out
}

// ---- Who is who ------------------------------------------------------------------------------------------

export interface TeamPerson { id: string; first_name: string; last_name: string }
export interface WhoIs {
  username: string
  /** team: known. ask: may be one of `guesses`. none: nobody here. */
  status: 'team' | 'ask' | 'none'
  employeeId: string | null
  guesses: string[]
}

const nameWords = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f']/g, '').toLowerCase().split(/[^a-z]+/).filter(Boolean)
/** "John W Johnston" or "Johnston, John W" is John Johnston. */
const sameName = (name: string, p: TeamPerson): boolean => {
  const [last, first] = name.split(',')
  const said = nameWords(first ? `${first} ${last}` : name).join(' ')
  const [f, l] = [nameWords(p.first_name).join(' '), nameWords(p.last_name).join(' ')]
  return said === `${f} ${l}` || (said.startsWith(`${f} `) && said.endsWith(` ${l}`) && said.length > f.length + l.length + 1)
}
/** Usernames are the last name's first five letters, the first initial, then a letter and a number: johnsjx161. */
const fitsUsername = (username: string, p: TeamPerson): boolean => {
  const start = nameWords(p.last_name).join('').slice(0, 5) + (nameWords(p.first_name)[0]?.[0] ?? '')
  return username.startsWith(start) && /^[a-z]?\d*$/.test(username.slice(start.length))
}
const sameLastName = (name: string, p: TeamPerson) => nameWords(name).join(' ').endsWith(nameWords(p.last_name).join(' '))

/**
 * Whose username is whose. What a supervisor said before wins; then the log's own Name. A
 * question is asked only when the username fits somebody here who has none yet.
 */
export function whoIsWho(
  inLog: { username: string; name: string }[],
  team: TeamPerson[],
  said: Map<string, string | null>
): WhoIs[] {
  const taken = new Set([...said.values()].filter(Boolean))
  const out = new Map<string, WhoIs>()
  const set = (username: string, status: WhoIs['status'], employeeId: string | null = null, guesses: string[] = []) => {
    if (employeeId) taken.add(employeeId)
    out.set(username, { username, status, employeeId, guesses })
  }
  for (const { username } of inLog) if (said.has(username)) set(username, said.get(username) ? 'team' : 'none', said.get(username))
  const unsure: typeof inLog = []
  for (const p of inLog) {
    if (out.has(p.username)) continue
    const named = p.name ? team.filter((t) => sameName(p.name, t)) : []
    const sure = named.length > 1 ? named.filter((t) => fitsUsername(p.username, t)) : named
    if (sure.length === 1 && !taken.has(sure[0]!.id)) set(p.username, 'team', sure[0]!.id)
    else unsure.push(p)
  }
  for (const p of unsure) {
    const named = p.name ? team.filter((t) => sameName(p.name, t)) : []
    const guesses = named.length ? named : team.filter((t) => !taken.has(t.id) && fitsUsername(p.username, t) && (!p.name || sameLastName(p.name, t)))
    set(p.username, guesses.length ? 'ask' : 'none', null, guesses.map((t) => t.id))
  }
  return inLog.map((p) => out.get(p.username)!)
}
