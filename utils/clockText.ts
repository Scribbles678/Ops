/** Times as people say them: "11 AM", "4:30 PM", "10 to 11:30 AM". Minutes past midnight in. */
const DAY = 1440
export const clockText = (minutes: number, meridiem = true): string => {
  const at = ((minutes % DAY) + DAY) % DAY
  const m = at % 60
  return `${Math.floor(at / 60) % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${meridiem ? (at < DAY / 2 ? ' AM' : ' PM') : ''}`
}
/** The AM or PM is said once when both ends share it. */
export const clockRange = (from: number, to: number): string => {
  const half = (x: number) => Math.floor((((x % DAY) + DAY) % DAY) / (DAY / 2))
  return `${clockText(from, half(from) !== half(to))} to ${clockText(to)}`
}
