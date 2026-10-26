/**
 * The shape of the Staffing Outlook (GET /api/staffing-outlook), shared by the server that
 * works it out (server/utils/staffingOutlook.ts) and the page that shows it
 * (pages/staffing-outlook.vue). Every number is in PEOPLE, at the worst 15 minutes.
 *
 * Each day is measured against a NORMAL day — the same day with everyone in (no time off,
 * no leave) — so the colours show what time off and leaves add. A gap the Staffing Targets
 * leave even with everyone in is reported once, as `usualGap` (Michael's pick, Oct 25 2026:
 * on the dev data every day was 8 short at 4:30 PM with nobody off, which painted every
 * day red and hid the time off).
 */

export type OutlookPeriodKey = 'this-week' | 'next-month' | 'this-quarter'

/** A day's colour, by what time off and leaves add: none / 1–2 more people short / 3 or more. */
export type DayStatus = 'usual' | 'tight' | 'short'

/**
 * Why a job goes short, from the builder engine's gap causes:
 * people = more people needed than are on the floor; training = nobody trained, nobody
 * trained working then, or all trained people needed elsewhere; setting = the job's
 * "most at once" limit; brief = under the builder's half-hour blocks.
 */
export type ShortCause = 'people' | 'training' | 'setting' | 'brief'

export interface OffPerson {
  name: string
  /** "full day", "leaves 2:00 PM", "on leave until Nov 20" — never which kind of time off. */
  what: string
}

export interface OutlookJob {
  id: string
  name: string
  color: string
  /** The most people the job's targets ask for at once that day. */
  needAtMost: number
  /** People short at the job's worst 15 minutes this day; 0 = covered. */
  short: number
  /** The same on a normal day (everyone in). */
  usual: number
  /** The most people short beyond a normal day at any moment — what time off adds. */
  extra: number
  /** "9:00 AM–11:00 AM", one per stretch it's short. */
  windows: string[]
  cause: ShortCause | null
  /** Plain words: why it's short. Empty when covered. */
  why: string
}

export interface OutlookHour {
  hour: number
  /** At the hour's worst 15 minutes this day (breaks and lunch don't count): */
  needed: number | null
  floor: number | null
  short: number | null
  /** Short at the same 15 minutes on a normal day. */
  usual: number | null
}

export interface OutlookDay {
  date: string
  status: DayStatus
  /** People short beyond a normal day at the worst moment — what time off and leave add. */
  extraShort: number
  extraAt: string | null
  /** People short in all at the day's worst 15 minutes, every job added up. */
  worstShort: number
  worstAt: string | null
  /** People on the books and in for at least part of the day. */
  working: number
  off: { leave: OffPerson[]; allDay: OffPerson[]; partDay: OffPerson[] }
  offCount: number
  hours: OutlookHour[]
  /** Every job with a staffing target this day, most affected first. */
  jobs: OutlookJob[]
  /** Jobs time off leaves short because of training. */
  trainingGaps: string[]
  /** One line for "Days that need a look". Empty when the day is as usual. */
  summary: string
}

export interface TrainingNeed {
  id: string
  name: string
  color: string
  /** every-day: short even with everyone in; time-off: short on days time off takes trained people out. */
  kind: 'every-day' | 'time-off'
  /** The days it goes short for a training reason (time-off kind), people beyond a normal day. */
  days: { date: string; short: number; why: string }[]
  /** Why, on a normal day (every-day kind). */
  why: string
  /** "3 people: 1 on 7AM, 2 on 8AM, none on 12pm". */
  trained: string
  /** What would help, in a sentence. */
  help: string
}

export interface StaffingOutlook {
  team: { id: string; name: string }
  period: { key: OutlookPeriodKey; label: string; from: string; to: string }
  /** The site's today: the period never starts before it. */
  today: string
  /** What a normal day leaves short, with everyone in (the period's first working day); null when covered. */
  usualGap: { date: string; worstShort: number; worstAt: string; jobs: { name: string; short: number; windows: string[] }[] } | null
  days: OutlookDay[]
  summary: {
    workingDays: number
    usual: number
    tight: number
    short: number
    shortDates: string[]
    /** Person-days off (all day or part), and the average a day. */
    offPersonDays: number
    offPerDay: number
    peopleOnLeave: number
  }
  trainingNeeds: TrainingNeed[]
  /** Jobs below their Training Matrix target at their thinnest hour. */
  thinJobs: { name: string; hour: number; trained: number; target: number }[]
  /** The jobs × days grid: people short beyond a normal day, and why (same order as `days`). */
  grid: { id: string; name: string; color: string; cells: { short: number; cause: ShortCause | null }[] }[]
  /** Setup that stops the outlook meaning anything ("No staffing targets are set."). */
  problems: string[]
}
