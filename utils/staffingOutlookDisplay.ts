/** How the Staffing Outlook reads. The numbers come from server/utils/staffingOutlook.ts. */

const at = (ymd: string) => new Date(`${ymd}T12:00:00Z`)
const say = (ymd: string, how: Intl.DateTimeFormatOptions) => at(ymd).toLocaleDateString('en-US', { ...how, timeZone: 'UTC' })
/** "Mon, Jan 11" */
export const outlookDate = (ymd: string): string => say(ymd, { weekday: 'short', month: 'short', day: 'numeric' })
/** "Jan 11" */
export const outlookMonthDay = (ymd: string): string => say(ymd, { month: 'short', day: 'numeric' })

export const outlookPeople = (n: number): string => `${n} ${n === 1 ? 'person' : 'people'}`

/** The ⓘ. Keep in step with utils/staffingGaps.ts and docs/STAFFING-OUTLOOK.md. */
export const OUTLOOK_HELP = [
  'A day is short when the people in can’t fill every place your Staffing Targets ask for, at any time of day. The number is the worst moment.',
  'It counts approved time off, leaves of absence and shift changes. Someone on a break or at lunch still counts as in.',
  'People fill only the jobs they’re trained on. Someone required on one job fills only that job.',
  'Orange days are short in a way they wouldn’t be with everyone in.',
  'New people count from their start date, and people who are leaving until their last day.',
  'Holidays are the site’s closed days. Supervisors keep that list in Supplies, under Settings.',
  'Days further out can still change: most time off for them hasn’t been asked for yet.',
]
