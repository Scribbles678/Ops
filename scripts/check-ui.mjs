/**
 * The screens keep to the shared pieces (docs/UI-STANDARD.md): part of npm run check.
 *
 * Counts what is made by hand where a shared piece exists. Some of it is right (the bar, a
 * calendar's days, the pieces themselves), so a number isn't a fault; a number that goes up is
 * somebody making another one. Use the piece, or, when there really is none, raise the number
 * here and say why in the commit.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** A tag to its real end: a > inside quotes doesn't close it. */
const tags = (names, text) => text.match(new RegExp(`<(?:${names})\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, 'g')) ?? []
const without = (names, piece) => (text) => tags(names, text).filter((tag) => !piece.test(tag)).length
const matches = (pattern) => (text) => (text.match(pattern) ?? []).length

const RULES = [
  { what: 'buttons', use: 'btn-main, btn-line, btn-danger or link', most: 60, count: without('button', /\b(btn-(main|line|danger)|link)\b/) },
  { what: 'drop-downs', use: 'field', most: 0, count: without('select', /\bfield\b/) },
  { what: 'boxes to type in or tick', use: 'field, UiCheck or UiNumberBox', most: 11, count: without('input|textarea', /\bfield\b|type="(hidden|color|file)"/) },
  { what: 'tables', use: 'table-std', most: 3, count: without('table', /\btable-std\b/) },
  { what: 'windows', use: 'UiModal or UiConfirmDialog', most: 3, count: matches(/class="[^"]*\bfixed inset-0\b/g) },
  { what: "the browser's own windows", use: 'UiConfirmDialog, or a toast', most: 2, count: matches(/(?<![\w.])(?:window\.)?(?:confirm|alert|prompt)\(/g) },
  { what: 'hover tooltips', use: 'the words on the page, or UiHelpButton: a finger has no hover', most: 13, count: (text) => tags('button|a|NuxtLink|span|div|p|li|td|th|label|select|input|svg', text).filter((tag) => /\s:?title="/.test(tag)).length },
]

const files = (dir) => readdirSync(`${ROOT}${dir}`, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : f.name.endsWith('.vue') ? [`${dir}/${f.name}`] : []))
const pages = ['pages', 'components'].flatMap(files).map((path) => [path, readFileSync(`${ROOT}${path}`, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*(\/\/|\*).*$/gm, '')])

let failed = false
for (const { what, use, most, count } of RULES) {
  const found = pages.map(([path, text]) => [path, count(text)]).filter(([, n]) => n).sort((a, b) => b[1] - a[1])
  const total = found.reduce((sum, [, n]) => sum + n, 0)
  if (total > most) {
    failed = true
    console.log(`${total} ${what} made by hand, ${most} allowed. Use ${use}.\n${found.map(([path, n]) => `  ${n}  ${path}`).join('\n')}`)
  } else if (total < most) console.log(`${most - total} fewer ${what} made by hand: lower the number to ${total} in scripts/check-ui.mjs`)
}
process.exit(failed ? 1 : 0)
