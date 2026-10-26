/**
 * How the Staffing Outlook reads (pages/staffing-outlook.vue and components/staffing-outlook/):
 * colours, wording, the CSV, the ⓘ text. The numbers come from server/utils/staffingOutlook.ts.
 *
 * A day's colour is what time off and leaves ADD to a normal day with everyone in (see
 * utils/staffingOutlookTypes.ts for why); the gap a normal day leaves is shown once, on top.
 */
import type { DayStatus, OutlookDay, OutlookPeriodKey, ShortCause, StaffingOutlook } from './staffingOutlookTypes'
import type { HelpLine } from './siteMetricsHelp'

export const PERIOD_CHOICES: { key: OutlookPeriodKey; label: string }[] = [
  { key: 'this-week', label: 'This week' },
  { key: 'next-month', label: 'Next month' },
  { key: 'this-quarter', label: 'This quarter' },
]

/** Tailwind classes per status: a tinted cell, a chip, the text colour. The words always say it too. */
export const STATUS_STYLE: Record<DayStatus, { cell: string; chip: string; ink: string; label: string }> = {
  usual: { cell: 'border-emerald-300 bg-emerald-50', chip: 'border-emerald-300 text-emerald-800', ink: 'text-emerald-800', label: 'As usual' },
  tight: { cell: 'border-amber-300 bg-amber-50', chip: 'border-amber-300 text-amber-800', ink: 'text-amber-800', label: 'Tight' },
  short: { cell: 'border-red-300 bg-red-50', chip: 'border-red-300 text-red-800', ink: 'text-red-800', label: 'Short' },
}

export const CAUSE_STYLE: Record<ShortCause, { chip: string; cell: string; label: string }> = {
  training: { chip: 'border-violet-300 bg-violet-50 text-violet-800', cell: 'bg-violet-100 text-violet-800', label: 'Training gap' },
  people: { chip: 'border-orange-200 bg-orange-50 text-orange-800', cell: 'bg-orange-100 text-orange-800', label: 'Not enough people' },
  setting: { chip: 'border-gray-300 bg-gray-50 text-gray-700', cell: 'bg-gray-200 text-gray-800', label: 'A setting' },
  brief: { chip: 'border-gray-300 bg-gray-50 text-gray-700', cell: 'bg-gray-100 text-gray-700', label: 'Under half an hour' },
}

/** "Covered" (nothing short at all), "As usual", "Tight · 2 more short", "Short · 4 more short". */
export const statusText = (d: Pick<OutlookDay, 'status' | 'extraShort' | 'worstShort'>): string =>
  d.status === 'usual' ? (d.worstShort === 0 ? 'Covered' : 'As usual') : `${STATUS_STYLE[d.status].label} · ${d.extraShort} more short`

export const LEGEND: { status: DayStatus; text: string }[] = [
  { status: 'usual', text: 'As usual — time off leaves no one more short than a normal day' },
  { status: 'tight', text: 'Tight — time off leaves 1–2 more people short' },
  { status: 'short', text: 'Short — time off leaves 3 or more extra people short' },
]

/** "Mon 26" (the calendar) / "Mon, Nov 9" (lists) / "Monday, November 9, 2026" (a day's title). */
const at = (ymd: string) => new Date(`${ymd}T12:00:00Z`)
export const dayNum = (ymd: string): string =>
  at(ymd).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })
export const dayShort = (ymd: string): string =>
  at(ymd).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
export const dayLong = (ymd: string): string =>
  at(ymd).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
export const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h >= 12 ? 'PM' : 'AM'}`

/** "4 off". */
export const offText = (d: OutlookDay): string => `${d.offCount} off`

/** The CSV: one row per working day. */
export const CSV_HEADER = [
  'Date', 'Status', 'More short than a normal day (people)', 'At', 'Short in all (people)', 'People off', 'On leave', 'Training gaps', 'Jobs affected',
]
export const csvRows = (o: StaffingOutlook): unknown[][] =>
  o.days.map((d) => [
    d.date,
    statusText(d),
    d.extraShort,
    d.extraAt ?? '',
    d.worstShort,
    d.offCount,
    d.off.leave.length,
    d.trainingGaps.join('; '),
    d.jobs.filter((j) => j.extra).map((j) => `${j.name} +${j.extra}`).join('; '),
  ])

/** "How is this worked out?" for the tiles (UiHelpButton). Keep in step with the server module. */
const HOW_BUILT =
  'Worked out by running the Automated Schedule Builder for each working day — a dry run, nothing is saved — with the approved time off, leaves of absence and shift swaps known today, against your Staffing Targets.'
const NORMAL =
  'Each day is run twice: as it is, and as a normal day with everyone in. The difference is what time off and leaves add. A gap that’s there even with everyone in is shown once, at the top, instead of on every day.'
const WORST = 'Short is counted in people at the worst 15 minutes, every job added up. Breaks and lunch don’t count, the same as in the builder.'
export type OutlookHelpKey = 'usual' | 'tight' | 'short' | 'training' | 'off'
export const OUTLOOK_HELP: Record<OutlookHelpKey, { title: string; how: HelpLine[] }> = {
  usual: {
    title: 'How Days as usual is worked out',
    how: ['A day is as usual when time off and leaves leave no one more short than a normal day with everyone in. “Covered” means nothing is short at all.', NORMAL, HOW_BUILT, WORST],
  },
  tight: {
    title: 'How Tight days is worked out',
    how: ['A day is tight when time off and leaves leave 1 or 2 more people short than a normal day, at the worst moment.', NORMAL, WORST, HOW_BUILT],
  },
  short: {
    title: 'How Short days is worked out',
    how: ['A day is short when time off and leaves leave 3 or more extra people short, compared with a normal day, at the worst moment.', NORMAL, WORST, HOW_BUILT],
  },
  training: {
    title: 'How Training gaps is worked out',
    how: [
      {
        lead: 'A job goes short because of training when the builder can’t cover it with the people trained on it:',
        items: [
          'nobody on the team is trained on it',
          'nobody trained on it is working then — they’re off, or on another shift',
          'its trained people who are in are needed on other jobs at the same time',
        ],
      },
      'When more people are needed than are on the floor at all, that’s “not enough people” instead — more training wouldn’t fix it.',
      'Counted here: jobs short for training even with everyone in, and jobs time off leaves short for training. Jobs below their training target in Team Setup → Training Matrix are listed on the Training gaps tab too.',
    ],
  },
  off: {
    title: 'How People off is worked out',
    how: [
      'People off all day (time off or a leave of absence) or for part of the day, on each working day.',
      'Someone counts from their start date until their last day, as entered on Team Setup.',
      'Requests still waiting aren’t counted — they’re approved or turned down when they’re made.',
    ],
  },
}
