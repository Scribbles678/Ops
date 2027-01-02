# How-to guides

Short guides to what an account can do, so a new user doesn't have to ask (Michael, Jan 2027). Your
name at the bottom of the side menu, then **How-to guides** (`/how-to`, `pages/how-to/index.vue`); one
guide is `/how-to/<id>` (`pages/how-to/[id].vue`).

## Michael's decisions

- **Steps that play**: real pictures of the app, a pointer that goes to the next thing to press, and
  the steps beside it, one sentence each. Chosen from five mock-ups, one a narrated video.
- **No voice.** A floor is loud, a shared computer may have no speakers, and every changed sentence
  would need a new recording. It can be added later without redoing the guides.
- It's called How-to guides, not About.
- Everyone sees only the guides for pages they can open.

## How it works

| Part | Where |
|---|---|
| The words, the groups and who gets each guide | `utils/howToGuides.ts` |
| The list, and one guide | `pages/how-to/` |
| The player: timing and zoom (no DOM) | `utils/howToPlayer.ts` |
| The player on screen | `components/how-to/HowToPlayer.vue` |
| Doing each guide in the real app, and taking its pictures | `scripts/guide-pictures.mjs` |
| The pictures, and where to press on each (`places.json`) | `public/how-to-pictures/<id>/` |

- A guide plays by itself when it opens, except for someone whose computer asks for less motion.
  Pressing a step plays that step only. On a phone, where the steps are under the
  picture, it also brings the picture back into view.
- There are two sets of pictures, one from a computer and one from a phone (under 640 px wide).
- A step is shown as long as it takes to read, and at least 2.3 seconds a picture.
- If the pictures don't load, the steps can still be read.
- Team Leads ask for a purchase on Purchase requests, Supervisors and up in Supplies, so that
  guide exists twice under one title. Nobody sees both.
- Who may open `/how-to`: every account with something in its menu (`isHowTo` in `utils/roles.ts`),
  View only included. A kiosk stays on the display board. An address of a guide the account has no
  use for goes to the list.

## When a screen changes

`npm run check` does every guide in a browser on a throwaway database, on a computer and on a phone.
It also opens the list as each kind of account and compares it with `guidesFor`.
A button that is gone or renamed fails it, and so does a guide whose number of steps or pictures no
longer matches. **It can't see that a page only looks different**: after changing how a page looks,
take the pictures of its guides again.

To add or change a guide:

1. Its sentences in `utils/howToGuides.ts`: one a step, in the words on the screen, true on a phone too.
2. Its walk, under the same id, in `WALKS` in `scripts/guide-pictures.mjs`: one `step()` a sentence.
3. Take its pictures, against an app with its own throwaway database, as the guides really save things
   (`docs/TESTING.md` says how to start one; then `node scripts/seed-demo.mjs --db <url>`):

   ```bash
   node scripts/guide-pictures.mjs --base http://localhost:3077 --db postgresql://postgres:postgres@localhost:55477/scheduling --only add-vendor
   ```
4. Look at them, on `/how-to/<id>`.

Everything on the pictures is made up: the site is "Lakeside DC (mock)" (`npm run seed:demo`). Never
take them from a database with real people in it.
