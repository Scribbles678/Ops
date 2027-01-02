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
/** A row with something in it but no username, or no date that can be right. */
export interface UnreadRow { where: string; username: string; name: string; why: string }
export interface ErrorLog { rows: LogRow[]; unread: UnreadRow[] }
/** One tab. `at`: each row's number in Excel, where blank rows were left out of the file. */
export interface Sheet { name: string; rows: string[][]; at?: number[] }
export interface DateSpan { from: string; to: string }

/**
 * The columns the log is read by; any other is ignored. Headings are compared by their
 * letters only, so "Delivery #" and "delivery number" are the same. `is`: the heading itself.
 * `like`: what else will do when no column has that, so "Date Entered" never wins over "Date".
 * The upload screen's ⓘ shows this very list, for whoever has to build the sheet again.
 */
export const LOG_COLUMNS = [
  { key: 'username', heading: 'Username', is: /^user(name|id)?$/, like: /^(user|employeeuser|login)/, needed: true, holds: 'The work username of the person who made the error. The one that has to be spelled right: it is how the app knows who it was.', example: 'smithjx12' },
  { key: 'date', heading: 'Date', is: /^(date|errordate|dateoferror)$/, like: /^(error)?date/, needed: true, holds: 'The day of the error, month first, with the year.', example: '12/28/2026' },
  { key: 'type', heading: 'Error Type', is: /^(errortype|typeoferror)$/, like: /^(errortype|typeoferror)/, needed: true, holds: 'What went wrong, in any words.', example: 'Quantity Short' },
  { key: 'operation', heading: 'Operation', is: /^operation$/, like: /^(operation|job(function)?$)/, needed: true, holds: 'The job they were doing. It needn’t be the name used in this app: the first time, you are asked which job it is. Keep to one wording for each job.', example: 'Locus Picking' },
  { key: 'delivery', heading: 'Delivery Number', is: /^delivery(number|no)?$/, like: /^delivery(?!date)/, needed: false, holds: 'Tells two errors on the same day apart.', example: '8040000001' },
  { key: 'comment', heading: 'Comments', is: /^comments?$/, like: /^(comment|notes?$|remarks?$)/, needed: false, holds: 'Anything worth reading at a review.', example: 'Underpick x2' },
  { key: 'name', heading: 'Name', is: /^(employee)?name$/, like: /^(full|associate)name$/, needed: false, holds: 'First and last name. Recognizes a username the first time, or when it is misspelled.', example: 'Jamie Smith' },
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
function sheetCells(xml: string, shared: string[], limit = Infinity): { rows: string[][]; at: number[] } {
  const out: string[][] = [], at: number[] = []
  for (const [, ofRow = '', inside = ''] of each(xml, 'row')) {
    const row: string[] = []
    for (const [, attributes = '', cell = ''] of each(inside, 'c')) {
      const column = attributes.match(/\sr="([A-Z]+)/)
      const kind = attributes.match(/\st="(\w+)"/)?.[1]
      const value = plain([...each(cell, 'v')][0]?.[2] ?? '')
      row[column ? columnNumber(column[1]!) : row.length] =
        kind === 's' ? shared[Number(value)] ?? '' : kind === 'inlineStr' ? words(cell) : kind === 'e' ? '' : value
    }
    out.push(Array.from(row, (v) => v ?? ''))
    at.push(Number(ofRow.match(/\sr="(\d+)"/)?.[1] ?? (at.at(-1) ?? 0) + 1))
    if (out.length >= limit) break
  }
  return { rows: out, at }
}

async function xlsxSheets(buffer: ArrayBuffer): Promise<{ sheets: Sheet[]; from1904: boolean }> {
  const zip = await unzip(buffer)
  const names = zip.names.filter((n) => /^xl\/worksheets\/[^/]+\.xml$/i.test(n))
  if (!names.length) throw new Error(zip.names.some((n) => n.startsWith('xl/')) ? BROKEN : NOT_EXCEL)
  const shared = [...each(await zip.read('xl/sharedStrings.xml'), 'si')].map((m) => words(m[2] ?? ''))
  const workbook = await zip.read('xl/workbook.xml')
  const attribute = (on: string, name: string) => plain(on.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? '')
  const fileOf = new Map([...each(await zip.read('xl/_rels/workbook.xml.rels'), 'Relationship')].map(([, r = '']) => [attribute(r, 'Id'), attribute(r, 'Target').split('/').pop()]))
  const tabOf = new Map([...each(workbook, 'sheet')].map(([, t = '']) => [fileOf.get(attribute(t, '(?:\\w+:)?id')), attribute(t, 'name')]))
  const sheets: Sheet[] = []
  for (const file of names) {
    const xml = await zip.read(file)
    // Only a sheet with the headings is worth reading whole.
    const whole = findHeadings(sheetCells(xml, shared, LOOK_FOR_HEADINGS).rows).found >= NEEDED.length
    sheets.push({ name: tabOf.get(file.split('/').pop()) || 'Another tab', ...sheetCells(xml, shared, whole ? Infinity : LOOK_FOR_HEADINGS) })
  }
  return { sheets, from1904: /date1904="(1|true)"/.test(workbook) }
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

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const monthNumber = (word: string) => String(MONTHS.findIndex((m) => m.startsWith(word.toLowerCase().replace(/^sept$/, 'sep'))) + 1)
/**
 * A date as YYYY-MM-DD; null if it isn't one. Excel's day number (today is about 46,000), or
 * any way a US date is written out: a pasted sheet has whatever its cells show. Without a
 * year it's no date: guessing one could put an error in the wrong year.
 */
export function readDate(raw: string, from1904 = false): string | null {
  const s = raw.trim().replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i, '')
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    return new Date(Date.UTC(1899, 11, 30) + (Math.floor(Number(s)) + (from1904 ? 1462 : 0)) * 86_400_000).toISOString().slice(0, 10)
  }
  let y = '', m = '', d = '', hit: RegExpMatchArray | null
  if ((hit = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/))) [, m, d, y] = hit as unknown as [string, string, string, string]
  else if ((hit = s.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/) ?? s.match(/^(20\d\d)(\d\d)(\d\d)$/))) [, y, m, d] = hit as unknown as [string, string, string, string]
  else if ((hit = s.match(/^(\d{1,2})[\s-]+([a-z]{3,9})\.?,?[\s-]+(\d{4}|\d{2})(?!\d)/i))) [y, m, d] = [hit[3]!, monthNumber(hit[2]!), hit[1]!]
  else if ((hit = s.match(/^([a-z]{3,9})\.?[\s-]+(\d{1,2})(?:st|nd|rd|th)?,?[\s-]+(\d{4}|\d{2})(?!\d)/i))) [y, m, d] = [hit[3]!, monthNumber(hit[1]!), hit[2]!]
  const iso = `${y.padStart(4, '20')}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  return isCalendarDate(iso) ? iso : null
}

function findHeadings(cells: string[][]): { row: number; at: Partial<Record<Column, number>>; found: number } {
  let best: ReturnType<typeof findHeadings> = { row: -1, at: {}, found: 0 }
  cells.slice(0, LOOK_FOR_HEADINGS).forEach((cell, row) => {
    const at: Partial<Record<Column, number>> = {}
    const headings = cell.map((text) => text.toLowerCase().replace(/[^a-z]/g, ''))
    for (const c of LOG_COLUMNS) {
      const itself = headings.findIndex((h) => c.is.test(h))
      const i = itself >= 0 ? itself : headings.findIndex((h) => c.like.test(h))
      if (i >= 0) at[c.key] = i
    }
    const found = NEEDED.filter((c) => at[c.key] !== undefined).length
    if (found > best.found) best = { row, at, found }
  })
  return best
}

const UNSEEN = /[\u200b-\u200d\u2060\ufeff]/g
const tidy = (s: string | undefined) => (s ?? '').replace(UNSEEN, '').replace(/\s+/g, ' ').trim()
/** "CORP\\SmithJX12", "smithjx12@work.com" and "smithjx 12" are smithjx12. */
const tidyUsername = (s: string) => s.toLowerCase().replace(/^.*\\/, '').replace(/@.*$/, '').replace(/\s/g, '')
/** 8.048249303E9, how Excel may store a long number, as it's shown. */
const wholeNumber = (s: string) => (/^\d(\.\d+)?E\+?\d+$/i.test(s) ? String(Number(s)) : s)

/** The log's rows out of every sheet that has its headings. `today`: a later date is a typo. */
export function toLog(sheets: Sheet[], today: string, from1904 = false): ErrorLog {
  const found = sheets.map((sheet) => ({ sheet, ...findHeadings(sheet.rows) }))
  const logs = found.filter((f) => f.found === NEEDED.length)
  if (!logs.length) {
    const closest = found.reduce((a, b) => (b.found > a.found ? b : a), { found: 0, at: {} } as (typeof found)[number])
    const missing = NEEDED.filter((c) => closest.at[c.key] === undefined).map((c) => `"${c.heading}"`)
    throw new Error(closest.found >= 2 ? `This has no ${missing.join(' or ')} column. ${NEEDS}` : `We couldn't find the error log in this. ${NEEDS}`)
  }
  // The same row on two sheets (a copy, or last year's tab) is one row: the most times any one sheet has it.
  const most = new Map<string, { row: LogRow; times: number }>()
  const unread: UnreadRow[] = []
  let badDate = ''
  for (const { sheet, row: top, at } of logs) {
    const here = new Map<string, number>()
    sheet.rows.forEach((cell, i) => {
      if (i <= top) return
      const text = (c: Column) => (at[c] === undefined ? '' : tidy(cell[at[c]!]))
      const [username, rawDate] = [tidyUsername(text('username')), text('date')]
      if (!username && !rawDate && !text('type')) return
      const date = readDate(rawDate, from1904)
      if (rawDate && !date) badDate ||= rawDate
      if (!username || !date || date > today) {
        unread.push({
          where: `${logs.length > 1 ? `${sheet.name}, row` : 'Row'} ${sheet.at?.[i] ?? i + 1}`, username, name: text('name'),
          why: !username ? 'no username' : !rawDate ? 'no date' : !date ? `"${rawDate.slice(0, 40)}" isn't a full date` : `${Number(date.slice(5, 7))}/${Number(date.slice(8))}/${date.slice(0, 4)} hasn't happened yet`,
        })
        return
      }
      const row: LogRow = { username, name: text('name'), date, type: text('type'), operation: text('operation'), delivery: wholeNumber(text('delivery')), comment: text('comment') }
      const key = JSON.stringify(Object.values({ ...row, name: '' }))
      here.set(key, (here.get(key) ?? 0) + 1)
      const seen = most.get(key)
      if (!seen) most.set(key, { row, times: 1 })
      else seen.times = Math.max(seen.times, here.get(key)!)
    })
  }
  const rows = [...most.values()].flatMap(({ row, times }) => Array<LogRow>(times).fill(row))
  if (!rows.length && badDate) throw new Error(`None of the dates could be read: one says "${badDate.slice(0, 40)}". In Excel, show the Date column with its year, like 12/28/2026, and wide enough to read.`)
  if (!rows.length) throw new Error('The headings are there, but no errors under them.')
  return { rows, unread }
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
  return toLog([{ name: '', rows: splitText(new TextDecoder().decode(buffer)) }], today)
}
export const readPastedLog = (text: string, today: string): ErrorLog => toLog([{ name: '', rows: splitText(text) }], today)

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
  /** The username here that this one may be a misspelling of. */
  like?: string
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
/** One letter wrong, missing, extra, or two swapped. */
const oneOff = (a: string, b: string): boolean => {
  if (a === b) return true
  if (a.length > b.length) [a, b] = [b, a]
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const rest = (s: string, from: number) => s.slice(from)
  if (a.length !== b.length) return b.length - a.length === 1 && rest(a, i) === rest(b, i + 1)
  return rest(a, i + 1) === rest(b, i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, i + 2) === rest(b, i + 2))
}
/** The Name ends in this last name, or one letter off it: "Jamie Smyth" for Jamie Smith. */
const sameLastName = (name: string, p: TeamPerson) => {
  const last = nameWords(p.last_name)
  const [written, first] = name.split(',')
  return oneOff((first ? nameWords(written!) : nameWords(name).slice(-last.length)).join(' '), last.join(' '))
}
/**
 * smtihjx12 or smithjxl2 for smithjx12. Other digits are somebody else, and so is another
 * letter in the last two places: that's the first initial.
 */
const misspelled = (written: string, username: string): boolean => {
  const digits = (s: string) => s.replace(/\D/g, ''), letters = (s: string) => s.replace(/\d+$/, '')
  const lookalikes = (s: string) => s.replace(/o/g, '0').replace(/[li]/g, '1')
  if (lookalikes(written) === lookalikes(username)) return true
  return digits(written) === digits(username) && letters(written).slice(-2) === letters(username).slice(-2) && oneOff(written, username)
}

/**
 * Whose username is whose. What a supervisor said before wins; then the log's own Name. A
 * question is asked only when the username fits somebody here who has none yet, looks like
 * a misspelling of one that's known, or when two usernames have the same Name.
 */
export function whoIsWho(
  inLog: { username: string; name: string }[],
  team: TeamPerson[],
  said: Map<string, string | null>
): WhoIs[] {
  const usernameOf = new Map<string, string>()
  for (const [username, id] of said) if (id) usernameOf.set(id, username)
  const known = new Map([...said].filter((x): x is [string, string] => !!x[1]))
  const out = new Map<string, WhoIs>()
  const set = (username: string, status: WhoIs['status'], employeeId: string | null = null, guesses: string[] = [], like?: string) => {
    if (employeeId) { usernameOf.set(employeeId, username); known.set(username, employeeId) }
    out.set(username, { username, status, employeeId, guesses, ...(like ? { like } : {}) })
  }
  for (const { username } of inLog) if (said.has(username)) set(username, said.get(username) ? 'team' : 'none', said.get(username))
  const left = inLog.filter((p) => !out.has(p.username)).map((p) => ({ ...p, named: p.name ? team.filter((t) => sameName(p.name, t)) : [] }))
  const claims = new Map<string, typeof left>()
  for (const p of left) for (const t of p.named) claims.set(t.id, [...(claims.get(t.id) ?? []), p])
  const unsure: typeof left = []
  for (const p of left) {
    const fits = p.named.filter((t) => fitsUsername(p.username, t))
    const sure = p.named.length > 1 ? fits : p.named
    const only = (t: TeamPerson) => claims.get(t.id)!.length === 1 || (fits.includes(t) && claims.get(t.id)!.filter((q) => fitsUsername(q.username, t)).length === 1)
    if (sure.length === 1 && !usernameOf.has(sure[0]!.id) && only(sure[0]!)) set(p.username, 'team', sure[0]!.id)
    else unsure.push(p)
  }
  for (const p of unsure) {
    const may = (t: TeamPerson) => !p.name || sameLastName(p.name, t)
    const like = new Map([...known].filter(([username, id]) => misspelled(p.username, username) && team.some((t) => t.id === id && may(t))).map(([username, id]) => [id, username]))
    const guesses = p.named.length ? p.named : team.filter((t) => like.has(t.id) || (!usernameOf.has(t.id) && fitsUsername(p.username, t) && may(t)))
    set(p.username, guesses.length ? 'ask' : 'none', null, guesses.map((t) => t.id), guesses.length === 1 ? like.get(guesses[0]!.id) : undefined)
  }
  return inLog.map((p) => out.get(p.username)!)
}

// ---- Which job ------------------------------------------------------------------------------------------

export interface Job { id: string; name: string }
export interface WhichJob { operation: string; known: boolean; jobFunctionId: string | null; /** Likely, but asked. */ guess: string | null }
const plainWords = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
/** "Locus-Picking" and "locus picking" are one. */
export const squash = (s: string) => plainWords(s).join('')
/** picking, picker, picks and pick are one word. */
const stems = (s: string) => plainWords(s).map((w) => (w.length > 4 ? w.replace(/(ing|ers?|s)$/, '') : w))

/** Which job an Operation is: said before, or a job of the same name. Otherwise it's asked, with the likely one. */
export function whichJob(operation: string, jobs: Job[], said: Map<string, string | null>): WhichJob {
  const op = operation.toLowerCase().trim()
  const known = (jobFunctionId: string | null): WhichJob => ({ operation: op, known: true, jobFunctionId, guess: null })
  if (said.has(op)) return known(said.get(op)!)
  const exactly = jobs.find((j) => j.name.trim().toLowerCase() === op)
  if (exactly) return known(exactly.id)
  const one = <T>(list: T[]): T | undefined => (new Set(list).size === 1 ? list[0] : undefined)
  const sameJob = one(jobs.filter((j) => squash(op) && squash(j.name) === squash(op)))
  if (sameJob) return known(sameJob.id)
  const before = [...said].filter(([k]) => squash(op) && squash(k) === squash(op)).map(([, id]) => id)
  if (new Set(before).size === 1) return known(before[0]!)

  // Every job by what it's called, here and in the log so far.
  const names = [...jobs.map((j) => [j.name, j.id] as const), ...[...said].filter((x): x is [string, string] => !!x[1])]
  const mine = stems(op)
  const starts = (a: string[], b: string[]) => a.length > 0 && a.every((w, i) => b[i] === w)
  const longest = (list: (readonly [string, string])[]) => { const most = Math.max(0, ...list.map(([n]) => stems(n).length)); return list.filter(([n]) => stems(n).length === most) }
  const pick = (list: (readonly [string, string])[]) => one(list.map(([, id]) => id))
  const guess = pick(names.filter(([n]) => stems(n).join(' ') === mine.join(' ')))
    ?? (squash(op).length >= 5 ? pick(names.filter(([n]) => oneOff(squash(n), squash(op)))) : undefined)
    ?? pick(longest(names.filter(([n]) => starts(stems(n), mine))))
    ?? pick(names.filter(([n]) => starts(mine, stems(n))))
  return { operation: op, known: false, jobFunctionId: null, guess: guess ?? null }
}
