/** What goes into a download (utils/csv.ts). */
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from './load-ts.mjs'

const { csvEscape } = await loadTs('utils/csv.ts')

test('text that would run as a formula is made plain', () => {
  assert.equal(csvEscape('=1+1'), "'=1+1")
  assert.equal(csvEscape('@SUM(A1)'), "'@SUM(A1)")
  assert.equal(csvEscape('+cmd|calc'), "'+cmd|calc")
  assert.equal(csvEscape('-2+cmd'), "'-2+cmd")
  assert.equal(csvEscape('=HYPERLINK("http://x","y")'), `"'=HYPERLINK(""http://x"",""y"")"`)
})
test('numbers, money, dates, phone numbers and ordinary text are untouched', () => {
  for (const v of ['-5', '+3.5', '-12%', '-$4.50', '+1 (555) 010-2000', '-', '2026-12-26', 'Gloves - large', 'a=b', '00123']) assert.equal(csvEscape(v), v)
  for (const [v, out] of [[-5, '-5'], [0, '0'], [null, ''], [undefined, ''], [true, 'true']]) assert.equal(csvEscape(v), out)
})
test('commas, quotes and line breaks are quoted', () => {
  assert.equal(csvEscape('a,b'), '"a,b"')
  assert.equal(csvEscape('6" tape'), '"6"" tape"')
  assert.equal(csvEscape('one\ntwo'), '"one\ntwo"')
})
