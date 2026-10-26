/**
 * CSV downloads, in one place: the schedule export (pages/schedule/[date].vue) and the
 * master supplies list (components/supplies/SuppliesListTab.vue) both build their file
 * here, so they quote and encode the same way.
 */

/** One cell: quoted when it holds a comma, a quote or a line break (RFC 4180). */
export const csvEscape = (v: unknown): string => {
  const s = String(v ?? '')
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
