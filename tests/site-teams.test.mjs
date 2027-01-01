/** What the bar calls a team, and its list of sites (utils/siteTeams.ts). */
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from './load-ts.mjs'

const { teamInSite, placeOf, teamsBySite, NO_SITE } = await loadTs('utils/siteTeams.ts')
const team = (name, site_name, site_teams = 2) => ({ id: name, name, site_name, site_teams })

test("a team isn't called by its site's name twice", () => {
  assert.equal(teamInSite(team('Mock DC Days', 'Mock DC')), 'Days')
  assert.equal(teamInSite(team('Mock DC - Days', 'Mock DC')), 'Days')
  assert.equal(teamInSite(team('Mock DCs', 'Mock DC')), 'Mock DCs')
  assert.equal(teamInSite(team('Returns', 'Lakeside')), 'Returns')
  assert.equal(teamInSite(team('Returns', null)), 'Returns')
})
test('the bar names the site, and the team when there is more than one', () => {
  assert.deepEqual(placeOf(team('Mock DC Days', 'Mock DC')), { site: 'Mock DC', team: 'Days' })
  assert.deepEqual(placeOf(team('Default Team', 'Main DC', 1)), { site: 'Main DC', team: '' })
  assert.deepEqual(placeOf(team('New team', null, null)), { site: 'New team', team: '' })
})
test('teams sit under their sites, teams without one last, and a search finds either name', () => {
  const all = [team('Loose', null), team('B two', 'B'), team('B one', 'B'), team('Picking', 'A')]
  const shown = (find) => teamsBySite(all, find).map((s) => [s.site, s.teams.map((t) => t.name)])
  assert.deepEqual(shown(''), [['A', ['Picking']], ['B', ['B one', 'B two']], [NO_SITE, ['Loose']]])
  assert.deepEqual(shown('PICK'), [['A', ['Picking']]])
  assert.deepEqual(shown('b two'), [['B', ['B two']]])
  assert.deepEqual(shown('nothing'), [])
})
