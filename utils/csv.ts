/**
 * CSV downloads, in one place: the schedule export (pages/schedule/[date].vue) and the
 * master supplies list (components/supplies/SetupList.vue) both build their file
 * here, so they quote and encode the same way.
 */

/**
 * Text that Excel would run as a formula: a note typed as "=HYPERLINK(…)" on the kiosk
 * would run when a supervisor opened the download. Numbers, money, percentages, dates and
 * phone numbers (-5, +1 (555) 010-2000) are left exactly as they are.
 */
const runsAsFormula = (v: unknown): v is string =>
  typeof v === 'string' && (/^[=@\t\r]/.test(v) || (/^[+-]/.test(v) && !/^[+-][\d\s().,:/%$-]*$/.test(v)))

/** One cell: quoted when it holds a comma, a quote or a line break (RFC 4180), and never a formula. */
export const csvEscape = (v: unknown): string => {
  const s = runsAsFormula(v) ? `'${v}` : String(v ?? '')
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/**
 * Hand the browser a .csv to save. UTF-8 with a BOM, so Excel decodes accented names
 * (and ×, —) correctly rather than as Windows-1252; CRLF line ends. Browser only.
 */
export function downloadCsv(filename: string, header: string[], rows: unknown[][]): void {
  const lines = [header, ...rows].map((r) => r.map(csvEscape).join(','))
  const blob = new Blob([String.fromCharCode(0xFEFF) + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
