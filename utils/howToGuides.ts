/**
 * The how-to guides (docs/HOW-TO-GUIDES.md): what each is called, its steps, and who gets it. One
 * sentence a step, in the words on the screen. The pictures of each step are taken by the walk of the
 * same id in scripts/guide-pictures.mjs, which has to have as many steps: change both, then take them again.
 */
import { toLocalISO } from './localDate'
import { canLead, canManageTeam, canSeeSupplies, canUseSupplies, homePath, roleOf, type Viewer } from './roles'

export interface Guide {
  id: string
  title: string
  steps: string[]
  /** The page it starts on, for the button beside its title. */
  page?: { to: string; name: string }
  who: (u: Viewer | null | undefined) => boolean
}

const SCHEDULE = { get to() { return `/schedule/${toLocalISO(new Date())}` }, name: 'Schedule' }
const CREATE = { to: '/schedule/tomorrow', name: 'Create Schedule' }
const PTO = { to: '/pto-calendar', name: 'PTO Calendar' }
const TEAM = { to: '/details', name: 'Team Setup' }
const RULES = { to: '/details?tab=request-rules', name: 'Request rules' }
const OVERVIEW = { to: '/employee-overview', name: 'Employee Overview' }
const USERS = { to: '/users', name: 'Users' }
const supplies = (query: string, name: string) => ({ to: `/supplies?${query}`, name })

const GROUPS: { title: string; guides: Guide[] }[] = [
  {
    title: 'Start here',
    guides: [
      {
        id: 'find-your-way', title: 'Find your way around', who: (u) => !['/account', '/display'].includes(homePath(u)),
        steps: [
          'Move the mouse to the blue menu on the left. On a phone, press ☰ at the top.',
          'Press a page to open it.',
          'Press your name at the bottom for these guides, your account and Log out.',
        ],
      },
    ],
  },
  {
    title: 'Schedule',
    guides: [
      {
        id: 'make-schedule', title: 'Make a schedule', page: CREATE, who: canLead,
        steps: [
          'In the menu, press Create Schedule.',
          'Check the day. The arrows change it.',
          'Press Build schedule.',
          'Look it over. Nothing is saved yet.',
          'Press Save schedule.',
        ],
      },
      {
        id: 'change-job', title: "Change someone's job", page: SCHEDULE, who: canLead,
        steps: [
          "In the menu, press Schedule, then press the job on the person's line.",
          'Pick the new job. Change the times too, if you need to.',
          'Press Done.',
          'Press Save at the top.',
        ],
      },
      {
        id: 'attendance', title: 'Take attendance', page: SCHEDULE, who: canLead,
        steps: [
          "On today's Schedule, press Take attendance.",
          'Press the shift.',
          'Press Here or Not here for each person.',
          'If someone comes in later, press Here now.',
          'Press Done. Every press is already saved.',
        ],
      },
      {
        id: 'print-schedule', title: 'Print the schedule', page: SCHEDULE, who: canLead,
        steps: [
          'In the menu, press Schedule. The arrows change the day.',
          "Press Print. On a phone, it's under Menu.",
          'Pick your printer and print. It comes out like this.',
        ],
      },
    ],
  },
  {
    title: 'Time off',
    guides: [
      {
        id: 'add-time-off', title: 'Add time off', page: PTO, who: canLead,
        steps: [
          'In the menu, press PTO Calendar.',
          "Press New request. On a phone, it's under Menu.",
          'Pick the day. Each one shows the hours left.',
          'Pick the person and the type of request.',
          'Press Send request. The answer comes right away.',
        ],
      },
      {
        id: 'why-refused', title: 'See why a request was refused', page: PTO, who: canLead,
        steps: [
          'In the menu, press PTO Calendar.',
          "Under Requests, type the person's name.",
          'The reason is under Status.',
        ],
      },
      {
        id: 'over-limits', title: 'Approve time off over the limits', page: PTO, who: canManageTeam,
        steps: [
          'Send the request as usual.',
          'If it says Not approved, the reason is under it.',
          'Press Approve anyway.',
        ],
      },
      {
        id: 'block-day', title: 'Block a day for time off', page: RULES, who: canManageTeam,
        steps: [
          'In the menu, press Team Setup, then Request rules.',
          'Under Blocked dates, press Add a date.',
          'Pick the date and type a reason.',
          'Press Block it. Time off on that day is now refused.',
        ],
      },
      {
        id: 'leave-of-absence', title: 'Set a leave of absence', page: TEAM, who: canManageTeam,
        steps: [
          "In the menu, press Team Setup, then Change on the person's line.",
          'Press Leave of absence, then Set a leave.',
          'Pick the first and last day off.',
          'Save it. They are off on every day of it.',
        ],
      },
    ],
  },
  {
    title: 'Your team',
    guides: [
      {
        id: 'add-employee', title: 'Add an employee', page: TEAM, who: canLead,
        steps: [
          'In the menu, press Team Setup, then Add employee.',
          'Type their name, and their UPI if they have one.',
          'Press Add employee.',
          'Press Change on their line.',
          'Tick the jobs they know and pick their shift. Each change saves by itself.',
        ],
      },
      {
        id: 'change-training', title: 'Change what someone is trained on', page: TEAM, who: canLead,
        steps: [
          'In the menu, press Team Setup.',
          'Find the person, then press Change.',
          'Tick or untick the jobs. Each tick saves by itself.',
        ],
      },
      {
        id: 'look-someone-up', title: 'Look someone up', page: OVERVIEW, who: canLead,
        steps: [
          'In the menu, press Employee Overview.',
          'Type a name and press it in the list.',
          'Their numbers are at the top, beside the numbers of the team.',
          'The tabs show their attendance, work and notes.',
        ],
      },
      {
        id: 'give-account', title: 'Give someone an account', page: USERS, who: canManageTeam,
        steps: [
          'In the menu, press Users, then Add user.',
          'Type their email, a password and their name.',
          'Pick their role. What it can do shows under it.',
          'Press Add user, and give them the password yourself.',
        ],
      },
      {
        id: 'upload-errors', title: 'Upload picking errors', page: OVERVIEW, who: canManageTeam,
        steps: [
          "In the menu, press Employee Overview, then Upload errors. On a phone, it's under Menu.",
          'Press Choose the file and pick the Excel error log.',
          'Check what it found, and answer any questions.',
          'Press Save. Next time, upload the same log again: only new errors are added.',
        ],
      },
    ],
  },
  {
    title: 'Supplies',
    guides: [
      {
        id: 'running-low', title: 'See what is running low', page: supplies('tab=overview', 'Supplies'), who: canSeeSupplies,
        steps: [
          'In the menu, press Supplies.',
          'Press Needs attention.',
          'The list shows what to look at first.',
        ],
      },
      {
        id: 'weekly-count', title: 'Do the weekly count', page: supplies('tab=count', 'the count'), who: canUseSupplies,
        steps: [
          'In the menu, press Supplies, then Count.',
          'Press a vendor.',
          'Type how many are on the shelf, then press Enter. It saves by itself.',
          'When all are counted, press All vendors and do the next one.',
        ],
      },
      {
        id: 'place-order', title: 'Place an order', page: supplies('tab=orders&view=to-order', 'To order'), who: canUseSupplies,
        steps: [
          'In the menu, press Supplies, then Orders.',
          'Check the amounts. They come from the last count.',
          'Order it from the vendor first. The app does not send it.',
          'Press Order placed.',
          'Add the delivery date if you know it, then press Order placed again.',
        ],
      },
      {
        id: 'receive-delivery', title: 'Receive a delivery', page: supplies('tab=orders&view=on-the-way', 'On the way'), who: canUseSupplies,
        steps: [
          'In Supplies, press Orders, then On the way.',
          'Press Receive beside the order.',
          'Press All of it, or type what came.',
          'Press Record delivery. Anything missing stays on the order.',
        ],
      },
      {
        id: 'add-supply', title: 'Add a supply', page: supplies('tab=supplies&view=setup', 'Setup'), who: canUseSupplies,
        steps: [
          'In Supplies, press Supplies, then Setup.',
          'Press Add supply.',
          'Type its name, and pick the vendor and what it is counted in.',
          'Type how much is used a working day, then press Use these to fill in the min and max.',
          'Press Add supply at the bottom.',
        ],
      },
      {
        id: 'add-vendor', title: 'Add a vendor', page: supplies('tab=supplies&view=vendors', 'Vendors'), who: canUseSupplies,
        steps: [
          'In Supplies, press Supplies, then Vendors.',
          'Press Add vendor.',
          'Type the name, and how you order from them.',
          'Type how many working days an order takes to come.',
          'Press Add vendor at the bottom.',
        ],
      },
      {
        id: 'answer-request', title: 'Answer a purchase request', page: supplies('tab=orders&view=requests', 'Requests'), who: canUseSupplies,
        steps: [
          'In Supplies, press Orders, then Requests.',
          'Once you have ordered it, press Mark ordered. To say no, press Decline.',
          'Add when it should come, if you know, then press Mark ordered. The person who asked sees it.',
          'When it arrives, press Mark received.',
        ],
      },
      {
        id: 'ask-purchase', title: 'Ask for a purchase', page: { to: '/purchase-requests', name: 'Purchase requests' }, who: (u) => roleOf(u) === 'team_lead',
        steps: [
          'In the menu, press Purchase requests, then Request a purchase.',
          'Type what you need, how many, and by when.',
          'Press Send request.',
          'Where it stands shows in Your requests.',
        ],
      },
      {
        // Supervisors and up ask from Supplies: Purchase requests isn't in their menu.
        id: 'ask-purchase-supplies', title: 'Ask for a purchase', page: supplies('tab=overview', 'Supplies'), who: canManageTeam,
        steps: [
          "In Supplies, press Request a purchase. On a phone, it's under Menu.",
          'Type what you need, how many, and by when.',
          'Press Send request.',
        ],
      },
    ],
  },
]

/** Every guide there is, for the pictures and the tests. */
export const ALL_GUIDES = GROUPS.flatMap((g) => g.guides)

/** The guides this account has a use for, in their groups. */
export const guidesFor = (u: Viewer | null | undefined): { title: string; guides: Guide[] }[] =>
  GROUPS.map((g) => ({ title: g.title, guides: g.guides.filter((guide) => guide.who(u)) })).filter((g) => g.guides.length)
