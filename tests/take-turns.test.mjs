/** One full check at a time (scripts/take-turns.mjs), with real processes and a port of its own. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { takeTurn } from '../scripts/take-turns.mjs'

const freePort = () => new Promise((resolve) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
const script = new URL('../scripts/take-turns.mjs', import.meta.url).href
/** A check that takes `ms`, as its own process; resolves to when it had its turn. */
const check = (name, port, ms) => {
  const p = spawn(process.execPath, ['--input-type=module', '-e', `
    const { takeTurn } = await import('${script}')
    await takeTurn('${name}', { port: ${port}, every: 50 })
    console.log('START ' + Date.now()); await new Promise((r) => setTimeout(r, ${ms})); console.log('END ' + Date.now())`])
  let out = ''
  p.stdout.on('data', (d) => { out += d })
  const at = (word) => Number(new RegExp(`${word} (\\d+)`).exec(out)?.[1])
  return {
    p,
    started: async () => { while (!at('START')) await new Promise((r) => setTimeout(r, 20)) },
    done: new Promise((resolve) => p.on('close', () => resolve({ name, start: at('START'), end: at('END'), out }))),
  }
}

test('three checks started together run one after the other', async () => {
  const port = await freePort()
  const all = await Promise.all(['a', 'b', 'c'].map((n) => check(n, port, 300).done))
  all.sort((x, y) => x.start - y.start)
  for (let i = 1; i < all.length; i++) assert.ok(all[i].start >= all[i - 1].end, `${all[i].name} started before ${all[i - 1].name} ended`)
  assert.match(all[2].out, /Waiting for the check in [abc], since \d/)
})

test('a check that is killed gives its turn to the next', async () => {
  const port = await freePort()
  const first = check('first', port, 60_000)
  await first.started()
  const next = check('next', port, 10)
  first.p.kill('SIGKILL')
  const { end } = await next.done
  assert.ok(end, 'the next one never ran')
})

test('something else on the port: it says so and does not wait', async () => {
  const port = await freePort()
  const stranger = createServer((s) => { s.on('error', () => {}); s.end('hello') }).listen(port, '127.0.0.1')
  const said = []
  await takeTurn('me', { port, every: 20, say: (m) => said.push(m) })
  stranger.close()
  assert.match(said.join(), /not waiting/)
})
