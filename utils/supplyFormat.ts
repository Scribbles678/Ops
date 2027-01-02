/** Small wording helpers the Supplies screens share, so a price or an error reads the same on every one. */

/** What went wrong, in the server's words when it gave some. */
export const errorText = (err: any, fallback: string): string => err?.data?.message || err?.message || fallback

/** "$1,204.50" — a total. */
export const money = (n: number): string => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
/** An order's total, never "$0.00" for prices nobody knows: "No price", "$80.00 + 1 supply with no price". */
export const totalText = (total: number, unpriced: number, lines: number): string =>
  unpriced >= lines ? 'No price' : `${money(total)}${unpriced ? ` + ${countText(unpriced, 'supply', 'supplies')} with no price` : ''}`
/** "$0.4125" — a price per unit, to the four places prices are kept in. */
export const unitPrice = (n: number): string =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 })

/** A number box's value for the server: null when it's empty. */
export const numOrNull = (v: unknown): number | null => (v === '' || v === null || v === undefined ? null : Number(v))

export const websiteHref = (w: string): string => (/^https?:\/\//i.test(w) ? w : `https://${w}`)

/** The number to dial: the first one in the text, without an extension ("(555) 010-7788 x2"). */
export const telHref = (phone: string) => {
  const n = phone.match(/\+?\d[\d\s().-]{5,}\d/)?.[0].replace(/[^\d+]/g, '')
  return n && `tel:${n}`
}

/** "Part 4411-B · SAP 100234", what to check a box or a website against; empty when neither is known. */
export const partText = (s: { vendor_part_number: string | null; sap_part_number: string | null }): string =>
  [s.vendor_part_number && `Part ${s.vendor_part_number}`, s.sap_part_number && `SAP ${s.sap_part_number}`].filter(Boolean).join(' · ')

/** "1 supply", "3 supplies". */
export const countText = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/**
 * An id for one press of a button, sent with the save so a repeat after a lost reply is
 * recorded once. Not crypto.randomUUID(): browsers only offer that over HTTPS.
 */
export const newRequestId = (): string => {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6]! & 0x0f) | 0x40
  b[8] = (b[8]! & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** "7:12 AM", in this device's time. */
export const timeText = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
