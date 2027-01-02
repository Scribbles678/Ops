# The UI standard

How every screen in this app looks and behaves. Short on purpose: when a screen needs
something this page doesn't answer, decide it once, here. The method for bringing a page up
to it is in [UI-CLEANUP.md](./UI-CLEANUP.md). Adapted in December 2026 from what worked in
Michael's Signal Studio project; this app keeps its light look.

**The aim:** clean, simple, obvious to someone standing in an aisle with a phone. The next
thing to do is on screen without scrolling; everything else waits behind a click.

## The rules

1. **No sideways scrolling, ever** — not the page, not a box inside it, from 320 px to a
   wide monitor. `npm run check:screens` fails if anything scrolls sideways. No `min-w-[…]`,
   no `overflow-x-auto`, no `whitespace-nowrap` on text that can be long.
2. **One layout for every width.** Not a desktop table beside a phone card list. Fold it.
3. **What needs doing comes first.** Late and critical at the top. History, settings and
   explanations are a click away.
4. **One main button per screen or window** (`btn-main`, in Abbott blue). Everything else is `btn-line`.
   Red (`btn-danger`) only destroys or writes off. A link reads as a link (`link`).
5. **Fingers:** 44 px tall on a phone, 36 px from 640 px. Text in boxes is 16 px on a phone
   (iPhones zoom in on less). A tablet is pressed with a finger too, so it keeps 44 px at any
   width. The classes do all of it.
6. **Few words.** One short line under a title at most. How something is worked out goes
   behind the ⓘ (`UiHelpButton`). No sentence that repeats what the screen already shows.
   The ⓘ is the only way this app explains something: the same icon, once, beside the title,
   number or box it's about, opening the same window. Never a hover tooltip (a tablet has
   no hover), a "Learn more" link or another icon.
7. **Plain words.** "Minimum order", not MoQ. "Counted in", not UofM. "Expected", not ETA.
   "Late", not overdue. Say what happens: "Cancel the rest", not "Close".
8. **Color never says something alone.** Green done or fine, orange someone should act, red
   late or out, blue under way, gray a fact — and always with the word.
9. **Say why.** A disabled button has its reason as text beside it, never only in a `title`.
   Something that failed says so in the server's words, with Try again.
10. **Nothing typed is ever lost silently.** Boxes that save on their own use `useBoxSave`
    and show Saved or the reason. Windows close only by a button or Escape.
11. **The number on screen is the number that's used.** A button that sends quantities waits
    for their boxes, and the server checks what was seen.
12. **Accessible:** every box has a label, text is at least 4.5 : 1 (gray-600 or darker on
    white), focus is visible and comes back where it was, status is announced.

## The pieces

| Piece | Use | Where |
|---|---|---|
| Page | `min-h-screen bg-gray-50` › `mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8` | `pages/supplies/index.vue` |
| `SideMenu` | the menu beside every page (`app.vue`), in Abbott blue (`abbott` in `tailwind.config.js`, white logo): every page the account may open; the site and team, and the one list that changes them; your name, with My account, Home's Background and Log out. Folded to icons, it opens over the page for a mouse or Tab, by ☰ for a finger, and the pin keeps it open from 1280 px. Its pages and its speed in milliseconds (`MENU_MS`) are in `utils/sideMenu.ts`. A page never draws its own menu | every page |
| the tab icon | the logo's symbol, white on a square in Abbott blue (Michael, Jan 2027). `public/favicon.svg` is the drawing; `favicon.ico` (16, 32, 48) and `apple-touch-icon.png` (a phone's home screen, 180, corners left square) are made from it, so change all three together, and the `?v=` in `nuxt.config.ts`. Keep the sliver of empty space around the square: at 150% a browser can draw the icon half a pixel to one side, and without it the blue came out wider on one side of the symbol | every page |
| `HomeScene` | Home's background (`scene`, `color`, `paused`), from `utils/homeScenes.ts`. See Home, below | Home |
| `UiPageHeader` | title (with a `badge`: "View only", or its `title` slot for an ⓘ), one line, Back only to the page it belongs to (a supply, to Supplies), actions (a Menu on a phone) | every page |
| `UiTabs` | a page's sections: six at most, kept in the address (`?tab=`). `short` is a shorter name for a phone, so they all fit | Supplies |
| `UiSegments` | views inside a tab (`?view=`), or an either/or choice | Orders |
| `UiStatTile` | a headline number; with `action` the whole tile opens what it counts | Overview |
| `UiBadge` | a status in a word: `good` `act` `bad` `info` `none` | Orders |
| `UiLoadState` | Loading… / why it failed + Try again | every read |
| `UiModal`, `UiConfirmDialog` | windows, every one of them. `size` is `sm` `md` `lg` `wide` `xl`; the buttons go in the `footer` slot. Never `alert()` or `confirm()`, never a window made by hand | the request form |
| `UiCheck` | a tick box, or one of a few choices (`type="radio"`), the whole line pressed; `hint` is the line under it | Schedule's time-off window |
| `UiDateNav` | moving through days, weeks or months: ←, the date (pressing it opens the browser's calendar), →, Today | Schedule, PTO Calendar |
| `UiNumberBox` | a number that saves on its own | Count, Setup |
| `UiHelpButton` | the ⓘ: `title`, `how` (plain lines, or a lead with a list), and `numbers` for the sums on screen; its slot is for a window that needs more. The icon is small, its tap area is 44 px on a phone. Wording for more than one place lives in a `utils/*Help.ts` | Count, Schedule |
| `PrintSheet` | a printed page: only its slot, letter landscape, `one-page` to shrink a near fit. Never says why someone is off | Schedule, PTO calendar |
| `UiHolidayBadge` | a holiday on any calendar: a dark strip with its name; `short` says "Holiday" on a phone | Staffing Outlook, PTO Calendar |
| `UsersRoleCompare` | the ⓘ beside the page's title: every role side by side, in one table | Users |
| `.panel` | white box, gray border, no shadow | |
| `.btn-main` `.btn-line` `.btn-danger` `.link` | buttons | `assets/css/main.css` |
| `.field` `.field-label` `.form-error` | boxes, their labels, a window's error. A time box takes `step="900"`, so its clock offers quarter hours, not minutes | a shift's times |
| `.table-std` | the one table (below) | Past counts |

**The table.** `<table class="table-std">` in a `.panel overflow-hidden`. Give each header
cell a width in % (they add up to 100). Numbers take `num`. A second line in a cell is
`<span class="sub">`. The name is `<th scope="row">`. Below 768 px a row folds by itself: the
name first, then the other cells (the headings aren't shown, so never put an ⓘ or a button in one), each with its `data-label`; `fold-main` gives a cell a line
of its own, `fold-side` puts it at the right. 25 rows, then "Show more". No row stripes, no
capitals, no pills except a status.

**Sizes.** Text 13, 14, 15 (names in a list), 16 (section titles), 20–24 (page title, headline
numbers). Nothing under 12. Space 4, 8, 12, 16, 24.

**Home** (`pages/index.vue`) is only a background, and each person picks their own: the logo only,
Build-box-ship, The road, or Heartbeat, in pale blue (the default), white or Abbott blue. No greeting,
cards or numbers (Michael, Jan 2027). **Background**, under your name at the foot of the side menu, opens the
choices beside it on whatever page is open (`components/home/HomeBackground.vue`, `composables/useHomeLook.ts`). The choice is kept on the account (`user_profiles.home_look`, migration 055;
`PUT /api/auth/home-look`), so it's the same on every computer. A moving one is paused from those choices. Where the
computer asks for less motion it stands still, unless Play was pressed on that computer. Only
`transform` and `opacity` may be animated there, so it costs nothing (the top of `utils/homeScenes.ts`).
The large logo is `public/abbott_logo.svg`, traced from the PNG: put Abbott's own vector there when there is one.

**The display board** (`pages/display.vue`) is the one dark page: Abbott blue on top, navy `#00004F` under it, cards
`#0B0B6E`, lines `#2B2B94`, second text `#D6DBFC`. Its text is bigger than the sizes above, for reading from a
distance; its windows are the app's own (PTO-AND-REQUESTS.md, "The display board").

**The tab in the browser** names the page: `useHead({ title: 'PTO Calendar' })`, and `app.vue` adds
the app's name. A page, its line in the side menu and its tab are called the same.

**Dates** read "Mon, Dec 21" (`dayLabel`). **Money** is `money()` for totals and `unitPrice()`
for a price per unit; quantities `qtyText()`. A missing value is "—", never 0.

`npm run check` counts what is made by hand where a piece exists, and fails when it goes up
(`scripts/check-ui.mjs`).

## Before a page is done

- [ ] 320, 390, 768, 1024 and 1440 px looked at with lifelike data; nothing scrolls sideways
- [ ] The main job takes the fewest clicks it can, on a phone too
- [ ] One `btn-main`; the rest `btn-line` or `link`; red only destroys
- [ ] Header, tabs, tables, badges and tiles are the shared pieces
- [ ] No paragraph and no hover tooltip on the page; the ⓘ says how
- [ ] If View only accounts can open it: nothing to press or type in that saves (`viewOnly`)
- [ ] Loading, empty, failed and offline each say what they are
- [ ] Keyboard: Tab order makes sense, Enter does the obvious thing, Escape closes
- [ ] No console errors; `npm run check` passes
- [ ] Its doc says what is now true

## Pages that have passed

| Page | When |
|---|---|
| Supplies: every tab, a supply's page | Dec 26, 2026 |
| Purchase requests (Team Leads) | Dec 26, 2026 |
| Staffing Outlook | Dec 26, 2026 |
| Site Metrics | Dec 26, 2026 |
| Create Schedule: all three tabs and the preview | Jan 1, 2027 |
| PTO Calendar | Jan 1, 2027 |
| My account, Users (both tabs) | Jan 1, 2027 |
| Team Setup: all six tabs | Jan 1, 2027 |
| Display board | Jan 1, 2027 |
| Employee Overview: all four tabs and its windows | Jan 1, 2027 |
