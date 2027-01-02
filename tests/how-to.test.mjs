/** The how-to guides: who sees which, that every picture is there, and how the player moves (utils/howToGuides.ts, utils/howToPlayer.ts). */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadTs } from './load-ts.mjs'

const { ALL_GUIDES, guidesFor } = await loadTs('utils/howToGuides.ts')
const { camera, cueAt, cueStarts } = await loadTs('utils/howToPlayer.ts')
const { flagsForRole, mayOpen, viewPageAt } = await loadTs('utils/roles.ts')
const ids = (role, more = {}) => guidesFor({ ...flagsForRole(role), ...more }).flatMap((g) => g.guides.map((x) => x.id))
const PICTURES = fileURLToPath(new URL('../public/how-to-pictures', import.meta.url))
const shotsOf = (id) => JSON.parse(readFileSync(`${PICTURES}/${id}/places.json`, 'utf8'))

test('each role gets the guides for what it can do', () => {
  const lead = ids('team_lead'), supervisor = ids('supervisor'), coordinator = ids('supplies_coordinator')
  assert.ok(lead.includes('attendance') && lead.includes('ask-purchase'))
  for (const id of ['over-limits', 'block-day', 'give-account', 'upload-errors', 'place-order']) assert.ok(!lead.includes(id), id)
  assert.deepEqual(supervisor, ids('site_manager'))
  assert.deepEqual(supervisor, ids('super_admin'))
  assert.ok(coordinator.every((id) => ALL_GUIDES.find((g) => g.id === id).title === 'Find your way around' || lead.includes(id) === false))
  assert.ok(coordinator.includes('weekly-count') && !coordinator.includes('make-schedule'))
  assert.deepEqual(ids('viewer', { view_pages: ['schedule'] }), ['find-your-way'])
  assert.deepEqual(ids('viewer', { view_pages: ['supplies'] }), ['find-your-way', 'running-low'])
  assert.deepEqual(ids('viewer', { view_pages: [] }), [])
  assert.deepEqual(ids('kiosk'), [])
})
test('nobody sees two guides with one title, and no guide opens a page View only may not', () => {
  for (const role of ['team_lead', 'supervisor', 'supplies_coordinator']) {
    const titles = guidesFor(flagsForRole(role)).flatMap((g) => g.guides.map((x) => x.title))
    assert.equal(new Set(titles).size, titles.length, role)
  }
  const viewer = { ...flagsForRole('viewer'), view_pages: ['supplies'] }
  for (const g of guidesFor(viewer).flatMap((x) => x.guides)) if (g.page) assert.equal(viewPageAt(g.page.to.split('?')[0]), 'supplies')
  assert.ok(mayOpen(viewer, '/how-to') && mayOpen(viewer, '/how-to/running-low') && !mayOpen(viewer, '/details'))
})
test('every guide has its pictures, a step or more for each sentence, and nothing is left over', () => {
  assert.deepEqual(readdirSync(PICTURES).sort(), ALL_GUIDES.map((g) => g.id).sort())
  for (const g of ALL_GUIDES) {
    const shots = shotsOf(g.id)
    for (const device of ['computer', 'phone']) {
      const { cues } = shots[device]
      assert.deepEqual([...new Set(cues.map((c) => c.step))], g.steps.map((_, i) => i), `${g.id}, ${device}`)
      for (const c of cues) assert.ok(existsSync(`${PICTURES}/${g.id}/${c.pic}`), `${g.id}/${c.pic}`)
    }
  }
})
test('a longer sentence is shown longer, and the last picture stays a while', () => {
  const cue = (step) => ({ pic: '', step, at: null, win: null, press: false })
  const starts = cueStarts([cue(0), cue(1), cue(1)], ['Press it.', 'A much longer sentence that somebody needs a good while to read to the end, twice.'])
  assert.equal(starts.length, 4)
  assert.equal(starts[1], 2.3)
  assert.ok(starts[2] - starts[1] > 2.3)
  assert.ok(starts[3] - starts[2] >= 3.2)
  assert.equal(cueAt(starts, 0), 0)
  assert.equal(cueAt(starts, starts[1]), 1)
  assert.equal(cueAt(starts, 999), 2)
})
test('what to press is always in view, and never past the edge of the picture', () => {
  for (const g of ALL_GUIDES) for (const [device, w, h] of [['computer', 830, 519], ['computer', 560, 350], ['phone', 358, 404], ['phone', 288, 325]]) {
    const shots = shotsOf(g.id)[device]
    for (const c of shots.cues) {
      const { x, y, k } = camera(shots, c, w, h)
      assert.ok(x >= 0 && y >= 0 && x + w / k <= shots.width + 1 && y + h / k <= shots.height + 1, `${g.id}/${c.pic}: past the edge`)
      if (!c.at || !c.press) continue
      const px = c.at[0] + c.at[2] * 0.6, py = c.at[1] + c.at[3] * 0.6
      assert.ok(px >= x && px <= x + w / k && py >= y && py <= y + h / k, `${g.id}/${c.pic}: the pointer is out of view`)
    }
  }
})
