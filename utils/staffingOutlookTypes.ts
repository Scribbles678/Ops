/**
 * The shape of the Staffing Outlook (GET /api/staffing-outlook), shared by the server that
 * works it out (server/utils/staffingOutlook.ts) and the page that shows it
 * (pages/staffing-outlook.vue). Times are ready to show ("10 AM"); numbers are people.
 */

export interface OffPerson {
  name: string
  /** "All day", "Leaves 2:00 PM", "On leave until Feb 5": never which kind of time off. */
  what: string
}

/** A stretch of a day when the people in can't meet the Staffing Targets. */
export interface OutlookGap {
  from: string
  to: string
  /** Places nobody can fill, at the worst moment. */
  short: number
  /** That moment, and what it needs against who is in then. */
  at: string
  need: number
  in: number
  /** Who is in then with nobody off and everyone on their own shift. */
  everyone: number
  /** Jobs without enough trained people: "RT-pick needs 4, 3 trained people in". */
  trained: string[]
}

export interface OutlookDay {
  date: string
  /** The holiday's name when the site is closed: nothing else is worked out for that day. */
  closed: string | null
  /** People off for all or part of the day. */
  offCount: number
  /** The day's worst moment; 0 when the targets are met all day. */
  short: number
  at: string | null
  /** Shorter at some point than the same day with everyone in. */
  worse: boolean
  gaps: OutlookGap[]
  off: { allDay: OffPerson[]; partDay: OffPerson[]; leave: OffPerson[] }
  /** Shift changes that day: "8AM, usually 12pm". */
  moved: OffPerson[]
}

export interface StaffingOutlook {
  team: { id: string; name: string }
  /** The site's today; days before it aren't worked out. */
  today: string
  /** The weeks shown: a Monday to a Sunday. */
  from: string
  to: string
  /** The Monday the arrows go to; null at either end. */
  earlier: string | null
  later: string | null
  /** The weekdays the team works, 1 Monday to 7 Sunday: the calendar's columns. */
  weekdays: number[]
  days: OutlookDay[]
  /** Short with everyone in, so on every day until the shifts or the targets change. */
  always: { from: string; to: string; short: number; at: string; need: number; in: number; why: string }[]
  /** Jobs with no more trained people than places, with everyone in. */
  noSpare: { name: string; /** "4 needed, only 3 trained, 10 AM to 12 PM" */ text: string }[]
  /** Setup that stops the outlook meaning anything ("No staffing targets are set."). */
  problems: string[]
}
