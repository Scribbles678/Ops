/**
 * One full check at a time on this PC (npm run check). Each one fills the processor by itself:
 * side by side they take more than twice as long, and fail at random.
 *
 * The turn is a port held open on this PC. Windows closes it when the check ends, however it
 * ends, so a crashed check or a closed tab never leaves the others waiting.
 */
import { connect, createServer } from 'node:net'

const PORT = 47613
const HELLO = 'ops-check '

/** Who has the turn: "folder, since 12:31", or null when it isn't one of these checks. */
const holder = (port) => new Promise((resolve) => {
  let said = ''
  const socket = connect(port, '127.0.0.1')
  socket.setTimeout(3000, () => socket.destroy())
  socket.on('data', (d) => { said += d })
  socket.on('error', () => {})
  socket.on('close', () => resolve(said.startsWith(HELLO) ? said.slice(HELLO.length) : null))
})

/** Resolves when it's this check's turn, which lasts until the process ends. */
export async function takeTurn(who, { port = PORT, every = 2000, say = console.log } = {}) {
  const since = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  let told = '', strangers = 0
  for (;;) {
    const problem = await new Promise((resolve) => {
      const server = createServer((socket) => { socket.on('error', () => {}); socket.end(`${HELLO}${who}, since ${since}`) })
      server.once('error', (e) => resolve(e.code))
      // Held, but never the reason this process stays alive.
      server.listen(port, '127.0.0.1', () => { server.unref(); resolve(null) })
    })
    if (!problem) return
    const other = problem === 'EADDRINUSE' ? await holder(port) : null
    // It may have ended between the two questions; three times in a row it's something else's port.
    if (!other && (problem !== 'EADDRINUSE' || ++strangers >= 3)) return say(`Can't take turns with other checks (port ${port}: ${problem}), so not waiting.`)
    if (other) {
      strangers = 0
      if (other !== told) say(`Waiting for the check in ${other}. This one starts by itself when that's done.`)
      told = other
    }
    await new Promise((r) => setTimeout(r, every * (0.75 + Math.random() / 2)))
  }
}
