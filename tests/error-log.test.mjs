/** Reading the Excel error log, who is who, and the rate, on made-up rows. `npm run check` */
import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateRawSync } from 'node:zlib'
import { loadTs } from './load-ts.mjs'

const eq = assert.equal, same = assert.deepEqual
const log = await loadTs('utils/errorLog.ts')
const { changed, pairEdited } = await loadTs('utils/errorLogMatch.ts')
const { errorRate } = await loadTs('utils/errorRate.ts')
const TODAY = '2027-01-01'

/** A real .xlsx, as Excel writes one: zipped XML, text in a shared list. */
const xlsx = (sheets, { workbook = '<workbook/>', rels = '', x = '' } = {}) => {
  const shared = []
  const cell = (v, r, c) => {
    const ref = `r="${String.fromCharCode(65 + c)}${r + 1}"`
    if (v === null) return ''
    if (v === '#N/A') return `<${x}c ${ref} t="e"><${x}f>VLOOKUP(1)</${x}f><${x}v>#N/A</${x}v></${x}c>`
    if (typeof v === 'number') return `<${x}c ${ref} s="2"><${x}v>${v}</${x}v></${x}c>`
    if (v.startsWith('=')) return `<${x}c ${ref} t="str"><${x}f>A1</${x}f><${x}v>${v.slice(1)}</${x}v></${x}c>`
    return `<${x}c ${ref} s="1" t="s"><${x}v>${shared.push(v) - 1}</${x}v></${x}c>`
  }
  const files = Object.fromEntries(sheets.map((rows, i) => [`xl/worksheets/sheet${i + 1}.xml`, `<?xml version="1.0"?><${x}worksheet><${x}cols><${x}col min="1" max="1"/></${x}cols><${x}sheetData>${rows.map((r, n) => r && `<${x}row r="${n + 1}">${r.map((v, c) => cell(v, n, c)).join('')}</${x}row>`).filter(Boolean).join('')}</${x}sheetData></${x}worksheet>`]))
  files['xl/sharedStrings.xml'] = `<sst>${shared.map((s) => `<si><r><t xml:space="preserve">${s.replace(/&/g, '&amp;').slice(0, 3)}</t></r><r><rPr/><t>${s.replace(/&/g, '&amp;').slice(3)}</t></r></si>`).join('')}</sst>`
  files['xl/workbook.xml'] = workbook
  if (rels) files['xl/_rels/workbook.xml.rels'] = rels
  const parts = [], central = []
  let at = 0
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(text), n = Buffer.from(name)
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt16LE(n.length, 26)
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42)
    parts.push(local, n, data); central.push(c, n)
    at += 30 + n.length + data.length
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(at, 16)
  return new File([Buffer.concat([...parts, directory, end])], 'any name at all.xlsx')
}
const DEC_28 = 46384 // Excel's number for 2026-12-28
const HEAD = ['Name', 'Username', 'Date', 'Entered By', 'Department', 'Error Type', 'Operation', 'Delivery Number', 'Material Number', 'Comments', 'Location', 'Column1']
const LINE = ['=Dana Q Rivera', 'RIVERDX22', DEC_28, 'leadx9', 'Domestic', 'Quantity Short', 'High Bay', 8040000001, 600000001, 'Not found & gone x1', 'AA1', null]

test('the log out of a real Excel file: only the columns used, on whichever tab', async () => {
  const file = xlsx([[['Notes'], ['nothing here']], [['Outbound error log'], HEAD, LINE, ['#N/A', 'sampl x4'.replace(' ', ''), DEC_28 + 1, null, null, 'Other', null, null, null, null], [null, null, null]]])
  same(await log.readLogFile(file, TODAY), {
    rows: [
      { username: 'riverdx22', name: 'Dana Q Rivera', date: '2026-12-28', type: 'Quantity Short', operation: 'High Bay', delivery: '8040000001', comment: 'Not found & gone x1' },
      { username: 'samplx4', name: '', date: '2026-12-29', type: 'Other', operation: '', delivery: '', comment: '' },
    ], unread: [],
  })
  eq((await log.readLogFile(xlsx([[HEAD, LINE]], { x: 'x:' }), TODAY)).rows[0].username, 'riverdx22')
  eq((await log.readLogFile(xlsx([[HEAD, LINE.with(2, DEC_28 - 1462)]], { workbook: '<workbook><workbookPr date1904="1"/></workbook>' }), TODAY)).rows[0].date, '2026-12-28')
})

test('a copied tab is not counted twice; the same error twice on one tab is', async () => {
  const two = await log.readLogFile(xlsx([[HEAD, LINE, LINE], [HEAD, LINE]]), TODAY)
  eq(two.rows.length, 2)
  const years = await log.readLogFile(xlsx([[HEAD, LINE], [HEAD, LINE.with(2, DEC_28 - 365)]]), TODAY)
  eq(years.rows.length, 2)
})

test('files that can’t be read say what to do', async () => {
  await assert.rejects(log.readLogFile(new File([Buffer.from('d0cf11e0a1b11ae1', 'hex')], 'log.xlsx'), TODAY), /protected by your company/)
  await assert.rejects(log.readLogFile(new File(['%PDF-1.7'], 'log.pdf'), TODAY), /isn't an Excel file/)
  await assert.rejects(log.readLogFile(new File([Buffer.from('504b0304', 'hex')], 'log.xlsx'), TODAY), /couldn't be read/)
  await assert.rejects(log.readLogFile(xlsx([[HEAD.with(1, 'Who'), LINE]]), TODAY), /no "Username" column/)
  await assert.rejects(log.readLogFile(xlsx([[['a', 'b'], ['c', 'd']]]), TODAY), /couldn't find the error log/)
  await assert.rejects(log.readLogFile(xlsx([[HEAD]]), TODAY), /no errors under them/)
})

test('pasted from Excel, or a .csv: dates as typed, quotes, bad rows counted', async () => {
  const pasted = 'Username\tDate\tError Type\tOperation\tComments\r\nAbcx1\t12/28/2026\tOther\tLocus\t"two\nlines, ""quoted"""\r\n\t12/28/2026\tOther\tLocus\t\r\nabcx1\t12/28/2062\tOther\tLocus\t\r\nabcx1\t#######\tOther\tLocus\t\r\n'
  const r = log.readPastedLog(pasted, TODAY)
  same([r.rows.length, r.rows[0].comment], [1, 'two lines, "quoted"'])
  same(r.unread, [{ where: 'Row 3', username: '', name: '', why: 'no username' }, { where: 'Row 4', username: 'abcx1', name: '', why: "12/28/2062 hasn't happened yet" }, { where: 'Row 5', username: 'abcx1', name: '', why: '"#######" isn\'t a full date' }])
  eq((await log.readLogFile(new File(['Username,Date,Error Type,Operation\nabcx1,1/2/26,Other,"Locus, B"\n'], 'x.csv'), TODAY)).rows[0].date, '2026-01-02')
  same(['2/30/2026', '46384.5', '2026-12-28 00:00:00', 'soon', ''].map((d) => log.readDate(d)), [null, '2026-12-28', '2026-12-28', null, null])
})

test('skipped rows are named by tab and by Excel’s own row number, blank rows left out of the file included', async () => {
  const tabs = { workbook: '<workbook><sheets><sheet name="Nov &amp; older" sheetId="1" r:id="rId7"/><sheet name="Dec" sheetId="2" r:id="rId3"/></sheets></workbook>', rels: '<Relationships><Relationship Id="rId3" Target="worksheets/sheet2.xml"/><Relationship Target="/xl/worksheets/sheet1.xml" Id="rId7"/></Relationships>' }
  const two = await log.readLogFile(xlsx([[HEAD, LINE, null, null, LINE.with(1, null)], [HEAD, LINE.with(2, 'soon')]], tabs), TODAY)
  same(two.unread.map((u) => [u.where, u.why]), [['Nov & older, row 5', 'no username'], ['Dec, row 2', '"soon" isn\'t a full date']])
  eq((await log.readLogFile(xlsx([[HEAD, LINE, null, LINE.with(1, null)]]), TODAY)).unread[0].where, 'Row 4')
})

test('the heading itself wins over one that only starts like it', async () => {
  const text = (head, line) => log.readPastedLog(`${head}\n${line}`, TODAY).rows[0]
  eq(text('Date Entered\tUsername\tDate\tError Type\tOperation', '1/1/2027\ta\t12/28/2026\tx\ty').date, '2026-12-28')
  const r = text('USER NAME\terror date\tType of Error\tJob Function\tDelivery Date\tDelivery #\tNotes\tFull Name', 'CORP\\Smith JX12\tDec 28, 2026\tx\tLocus\t1/1/2027\t80400\tshort\tJamie Smith')
  same(r, { username: 'smithjx12', name: 'Jamie Smith', date: '2026-12-28', type: 'x', operation: 'Locus', delivery: '80400', comment: 'short' })
  eq(text('Username\tDate\tError Type\tOperation', 'smithjx12@work.com\t12/28/2026\tx\ty').username, 'smithjx12')
})

test('dates however they are written, never guessing a year', () => {
  for (const d of ['12/28/26', '12-28-2026', '12.28.2026', '2026/12/28', '20261228', '28-Dec-26', '28 December 2026', 'Dec 28, 2026', 'Monday, December 28, 2026', 'Mon 12/28/2026', '12/28/2026 2:30 PM', '12/28/2026, 2:30 PM', '2026-12-28T00:00:00']) eq(log.readDate(d), '2026-12-28', d)
  for (const d of ['28-Dec', '12/28', '28/12/2026', '12/28/202', '12/282026', 'Foo 28, 2026', '2/30/2026']) eq(log.readDate(d), null, d)
  assert.throws(() => log.readPastedLog('Username\tDate\tError Type\tOperation\na\t28-Dec\tx\ty', TODAY), /one says "28-Dec"/)
})

test('a row edited in Excel is the same error; a different one is not', () => {
  const was = { employeeId: 'dana', date: '2026-12-28', type: 'Quantity Short', operation: 'Locus Picking', delivery: '8048249303', comment: 'x1' }
  const by = (more, old = {}) => changed({ ...was, ...old }, { ...was, ...more })
  same([by({ operation: 'Locus' }), by({ type: 'Other', operation: 'Pick', comment: '' }), by({ date: '2026-12-27' }), by({ employeeId: 'lee' })], [1, 3, 10, 10])
  // Blank or rounded: what's saved is better (0). The other way round, the log has more to say.
  same([by({ delivery: '' }), by({ delivery: '8050000000' }), by({}, { delivery: '8050000000' }), by({ delivery: 'N/A', operation: 'Locus' })], [0, 0, 1, 2])
  same([by({ delivery: '8048249304' }), by({ employeeId: 'lee', date: '2026-12-27' }), by({ employeeId: 'lee', comment: '' }), by({ type: 'a', comment: 'b', delivery: '' }), by({ date: '2026-12-27', delivery: 'N/A' }, { delivery: 'N/A' })], [null, null, null, null, null])
  // Two that day on one delivery: each finds its own.
  const [a, b] = [{ ...was, type: 'Wrong Item' }, { ...was, comment: 'x2' }]
  const pairs = pairEdited([a, b], [{ ...b, operation: 'Locus' }, { ...a, operation: 'Locus' }])
  same(pairs.map((p) => [p.saved === a, p.row.type]).sort(), [[false, 'Quantity Short'], [true, 'Wrong Item']])
  // The whole log renamed, half of it with no delivery number: quick, and nobody left over.
  const many = Array.from({ length: 20_000 }, (_, i) => ({ ...was, employeeId: `e${i % 100}`, date: `d${i % 250}`, delivery: i % 2 ? String(8048000000 + i) : 'N/A', comment: `c${i}` }))
  eq(pairEdited(many, many.map((e) => ({ ...e, operation: 'Locus' }))).length, 20_000)
})

test('which job: the same but for spaces is known; anything else is asked, with a likely one', () => {
  const jobs = ['Locus', 'Pick', 'DG', 'DG Pick', 'RT-pick', 'Runner'].map((name) => ({ id: name, name }))
  const job = (op, said = {}) => { const r = log.whichJob(op, jobs, new Map(Object.entries(said))); return r.known ? r.jobFunctionId : [r.guess] }
  same(['LOCUS', 'RT Pick', 'dgpick'].map((o) => job(o)), ['Locus', 'RT-pick', 'DG Pick'])
  same(['Locus Picking', 'DG Picking', 'Picking', 'DG Packing', 'Locsu', 'High Bay', 'RT', 'Running', '?'].map((o) => job(o)), [['Locus'], ['DG Pick'], ['Pick'], ['DG'], ['Locus'], [null], ['RT-pick'], ['Runner'], [null]])
  same([job('Locus-Picking', { 'locus picking': 'Locus' }), job('Locus Pickng', { 'locus picking': 'Locus' }), job('High bay', { 'high bay': null }), job('Highbay', { 'high bay': null })], ['Locus', ['Locus'], null, null])
})

test('the days it covers: whole stretches, and a year typed wrong claims only its own day', () => {
  same(log.coveredDays(['2026-12-31', '2026-12-17', '2016-12-20', '2026-12-28'].map((date) => ({ date }))), [{ from: '2016-12-20', to: '2016-12-20' }, { from: '2026-12-17', to: '2026-12-31' }])
})

const TEAM = [['dana', 'Dana', 'Rivera'], ['john', 'John', 'Johnston'], ['mike', 'Michael', 'Johnson'], ['ann1', 'Ann', 'Lee'], ['ann2', 'Ann', 'Lee'], ['omar', 'Liban', 'Omar-Samatar'], ['olga', 'Olga', "O'Brien"]].map(([id, first_name, last_name]) => ({ id, first_name, last_name }))
const who = (username, name = '', said = {}) => { const r = log.whoIsWho([{ username, name }], TEAM, new Map(Object.entries(said)))[0]; return r.status === 'ask' ? r.guesses : r.employeeId }

test('who is who: by name, by what was said, and a question only when it fits somebody', () => {
  eq(who('riverdx22', 'Dana Q Rivera'), 'dana')
  eq(who('riverdx22', 'Rivera, Dana'), 'dana')
  eq(who('omarslx', 'Liban Omar-samatar'), 'omar')
  same(who('riverdx22'), ['dana'])
  same(who('johnsmx29', 'Mike Johnson'), ['mike'])
  same(who('leeax3', 'Ann Lee'), ['ann1', 'ann2'])
  eq(who('wilsodx44'), null)
  eq(who('riverdx22', 'Diego Riverton'), null)
  eq(who('johnspx2', 'Paula Johnson'), null)
  eq(who('riverdx22', '', { riverdx22: null }), null)
  eq(who('xyz', '', { xyz: 'john' }), 'john')
  // Dana already has a username, so another that fits is somebody else's.
  eq(who('riverdx99', '', { riverdx22: 'dana' }), null)
  same(who('riverdx99', 'Dana Rivera', { riverdx22: 'dana' }), ['dana'])
  // Misspelled, either one: asked, not skipped. Other digits or another initial are somebody else.
  const dana = { riverdx12: 'dana' }
  same(['rvierdx12', 'rivrdx12', 'rivverdx12', 'rivurdx12', 'riverdxl2'].map((u) => who(u, '', dana)), Array(5).fill(['dana']))
  same(['riverdx13', 'riverdx1', 'rivermx12', 'rivexdx99'].map((u) => who(u, '', dana)), [null, null, null, null])
  eq(who('rvierdx12', 'Paula Johnson', dana), null)
  same(who('riverdx22', 'Dana Rivra'), ['dana'])
  eq(log.whoIsWho([{ username: 'rvierdx12', name: '' }], TEAM, new Map([['riverdx12', 'dana']]))[0].like, 'riverdx12')
  // Two usernames with one Name: a misspelling, or a namesake on another team. Only a person knows.
  const both = (a, b) => log.whoIsWho([{ username: a, name: 'Dana Rivera' }, { username: b, name: 'Dana Rivera' }], TEAM, new Map()).map((r) => r.status)
  same([both('riverdx88', 'riverdx12'), both('rvierdx12', 'riverdx12')], [['ask', 'ask'], ['ask', 'team']])
})

test('the rate, by hand: the team’s is weighted to the same jobs', () => {
  const row = (mine, jobId, hours, errors, month = '2026-10') => ({ mine, jobId, job: jobId, month, hours, errors })
  const r = errorRate([
    row(true, 'Locus', 200, 10), row(true, 'Locus', 80, 4, '2026-11'), row(false, 'Locus', 720, 20),
    row(true, 'Pick', 96, 2), row(false, 'Pick', 304, 10),
    row(true, 'RT', 12, 1, '2026-12'), row(false, 'RT', 88, 3),
    row(true, 'X4', 0, 5), row(false, 'X4', 100, 9), row(false, 'Other', 500, 90),
  ])
  // Locus 34/1000 = 3.4, Pick 12/400 = 3.0, RT 4/100 = 4.0. Expected (9.52 + 2.88 + 0.48) / 388 = 3.3
  same([r.errors, r.hours, r.rate, r.teamRate], [17, 388, 4.4, 3.3])
  same(r.jobs.map((j) => [j.job, j.rate, j.teamRate, j.verdict]), [['Locus', 5, 3.4, 'more'], ['Pick', 2.1, 3, 'same'], ['RT', null, null, null]])
  same(r.months, [{ month: '2026-10', rate: 4.1 }, { month: '2026-11', rate: 5 }])
  eq(errorRate([row(true, 'Locus', 400, 0), row(false, 'Locus', 400, 20)]).jobs[0].verdict, 'fewer')
  same([errorRate([]).rate, errorRate([row(true, 'Locus', 39, 2)]).rate], [null, null])
})
