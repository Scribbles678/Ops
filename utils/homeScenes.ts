/**
 * The Home page's backgrounds (components/home/HomeScene.vue draws them): which there are, the
 * colors, and each moving scene as drawings plus CSS keyframes.
 *
 * Nothing here may cost the app anything: no library, no video, no timers. Each thing that moves
 * is its own small SVG, and only `transform` and `opacity` change, which the browser does without
 * laying out or redrawing the page. Keep it so: an animated width, color or stroke would redraw.
 *
 * A scene is drawn in its own units and scaled to the screen. Every drawing uses the scene's
 * coordinates, wherever it is. Colors are the --c1 (faintest) to --c5 of HomeScene.vue.
 */
export type SceneKey = 'logo' | 'ship' | 'road' | 'pulse'
export type HomeColor = 'pale' | 'white' | 'blue'

/** In the order they're offered: the first of each is what someone has until they choose. */
export const HOME_SCENES: { key: SceneKey; label: string }[] = [
  { key: 'logo', label: 'Logo only' },
  { key: 'ship', label: 'Build, box, ship' },
  { key: 'road', label: 'The road' },
  { key: 'pulse', label: 'Heartbeat' },
]
export const HOME_COLORS: { key: HomeColor; label: string }[] = [
  { key: 'pale', label: 'Pale blue' },
  { key: 'white', label: 'White' },
  { key: 'blue', label: 'Abbott blue' },
]

export interface Scene {
  html: string
  /** Its height, and the part of the screen's height it may take. */
  height: number
  share: number
  /** What stays in the middle on a phone, which shows only part of the scene. */
  middle: number
  /** The moment shown when it stands still, in seconds. */
  still: number
}

type Tone = 'bg' | 'c1' | 'c2' | 'c3' | 'c4' | 'c5'

// ---- Drawing
const svg = (x: number, y: number, w: number, h: number, inner: string, animation = '', style = '') =>
  `<svg style="left:${x}px;top:${y}px;${animation && `animation:${animation};`}${style}" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}" fill="none">${inner}</svg>`
/** Things that move together. */
const group = (animation: string, inner: string, style = '') => `<div style="left:0;top:0;animation:${animation};${style}">${inner}</div>`
const rect = (x: number, y: number, w: number, h: number, tone: Tone, r = 0, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="var(--${tone})" ${more}/>`
const circle = (x: number, y: number, r: number, tone: Tone) => `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--${tone})"/>`
const line = (d: string, tone: Tone = 'c4', width = 3, more = '') => `<path d="${d}" stroke="var(--${tone})" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`
const shape = (d: string, tone: Tone) => `<path d="${d}" fill="var(--${tone})"/>`
const place = (x: number, y: number, scale: number, inner: string) => `<g transform="translate(${x} ${y}) scale(${scale})">${inner}</g>`

// ---- Moving: a keyframe is [second, css]
type Frame = [number, string]
const frames = (name: string, seconds: number, rows: Frame[]) => ({
  css: `@keyframes home-${name}{${rows.map(([t, s]) => `${((t / seconds) * 100).toFixed(3)}%{${s}}`).join('')}}`,
  use: `home-${name} ${seconds}s linear infinite`,
})
const to = (x: number, y = 0, opacity?: number) => `transform:translate(${x}px,${y}px)${opacity === undefined ? '' : `;opacity:${opacity}`}`
const turn = (degrees: number) => `transform:rotate(${degrees}deg)`
/** How it gets from this keyframe to the next. */
const SMOOTH = ';animation-timing-function:ease-in-out'
const SETS_OFF = ';animation-timing-function:cubic-bezier(.5,0,.8,.6)'
const COMES_TO_REST = ';animation-timing-function:cubic-bezier(.2,.5,.4,1)'

// ---- Shared by the scenes. `g` is the height of the ground.
const tree = (x: number, g: number, s = 1) => rect(x - 2 * s, g - 34 * s, 4 * s, 34 * s, 'c3') + `<ellipse cx="${x}" cy="${g - 52 * s}" rx="${17 * s}" ry="${27 * s}" fill="var(--c2)"/>`
const windows = (x: number, y: number, across: number, down: number, w = 18, h = 20, stepX = 34, stepY = 40) =>
  Array.from({ length: across * down }, (_, n) => rect(x + (n % across) * stepX, y + Math.floor(n / across) * stepY, w, h, 'c1', 2)).join('')
const hospital = (x: number, g: number) =>
  rect(x, g - 150, 300, 150, 'c2', 4) + rect(x + 95, g - 230, 110, 230, 'c3', 4)
  + shape(`M${x + 142} ${g - 216}h16v16h16v16h-16v16h-16v-16h-16v-16h16z`, 'bg')
  + windows(x + 16, g - 128, 2, 3) + windows(x + 222, g - 128, 2, 3) + windows(x + 113, g - 150, 2, 2, 24, 20, 48, 40) + rect(x + 132, g - 46, 36, 46, 'c1', 2)
const house = (x: number, g: number, s = 1) =>
  shape(`M${x} ${g}v${-62 * s}l${48 * s} ${-42 * s}l${48 * s} ${42 * s}v${62 * s}z`, 'c2')
  + shape(`M${x - 7 * s} ${g - 58 * s}l${55 * s} ${-50 * s}l${55 * s} ${50 * s}l${-6 * s} ${7 * s}l${-49 * s} ${-44 * s}l${-49 * s} ${44 * s}z`, 'c3')
  + rect(x + 38 * s, g - 34 * s, 20 * s, 34 * s, 'c3', 2) + rect(x + 14 * s, g - 48 * s, 16 * s, 16 * s, 'c1', 2) + rect(x + 66 * s, g - 48 * s, 16 * s, 16 * s, 'c1', 2)
/** The truck, its back at x, with the Abbott symbol on its side. `wheels` turns them. */
const truck = (x: number, g: number, wheels: string) =>
  svg(x - 5, g - 180, 440, 150,
    rect(x, g - 174, 324, 134, 'c2', 5) + `<rect x="${x + 1}" y="${g - 173}" width="322" height="132" rx="4" stroke="var(--c4)" stroke-width="2"/>`
    + rect(x + 6, g - 42, 420, 9, 'c4', 3)
    + shape(`M${x + 334} ${g - 40}V${g - 140}a8 8 0 0 1 8-8h44a14 14 0 0 1 12 7l24 40a14 14 0 0 1 3 8V${g - 40}z`, 'c4')
    + shape(`M${x + 366} ${g - 134}h20a8 8 0 0 1 7 4l17 28h-44z`, 'bg') + rect(x + 416, g - 60, 10, 10, 'c1', 3))
  + `<div class="home-symbol" style="left:${x + 124}px;top:${g - 139}px"></div>`
  + [52, 94, 300, 384].map((d) => {
    const [cx, cy] = [x + d, g - 18]
    return svg(cx - 18, cy - 18, 36, 36, circle(cx, cy, 18, 'c5') + circle(cx, cy, 10, 'c2') + line(`M${cx - 9} ${cy}h18M${cx} ${cy - 9}v18`, 'c5', 2.5), wheels, 'transform-origin:18px 18px')
  }).join('')

/**
 * Build, box, ship: 24 seconds. The belt moves every 6: a part comes out, gets its screen, is
 * tested, is boxed. The fourth box fills the pallet, which goes into the truck.
 */
const ship = (): Scene => {
  const LOOP = 24, STEP = 6
  const GROUND = 470, FLOOR = 430, BELT = 352
  const css: string[] = []
  const move = (name: string, seconds: number, rows: Frame[]) => { const f = frames(`ship-${name}`, seconds, rows); css.push(f.css); return f.use }

  const person = (x: number, coat: Tone) =>
    line(`M${x - 8} ${FLOOR - 58}V${FLOOR - 3}M${x + 8} ${FLOOR - 58}V${FLOOR - 3}`, 'c5', 11) + upper(x, FLOOR, coat)
  const upper = (x: number, y: number, coat: Tone) =>
    shape(`M${x - 19} ${y - 56}V${y - 112}a16 16 0 0 1 16-16h6a16 16 0 0 1 16 16V${y - 56}z`, coat) + circle(x, y - 146, 14, 'c5') + shape(`M${x - 15} ${y - 147}a15 15 0 0 1 30 0z`, 'c3')
  const room = (x: number, y: number, w: number, h: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="var(--c1)" stroke="var(--c4)" stroke-width="5" stroke-linejoin="round"/>`
  const beat = (x: number) => line(`M${x - 14} ${BELT - 16}h7l3-5l5 10l4-7l2 2h7`, 'c5', 2)
  /** The device, a handheld monitor, on the belt: bare, with its screen, with a reading. */
  const device = (x: number, screen = false, reading = false) => rect(x - 22, BELT - 30, 44, 30, 'c5', 6) + (screen ? rect(x - 17, BELT - 25, 34, 18, 'bg', 2) : '') + (reading ? beat(x) : '')
  const box = rect(562, 308, 56, 44, 'c3', 3) + rect(585, 308, 10, 44, 'c4') + '<rect x="562.75" y="308.75" width="54.5" height="42.5" rx="2.5" stroke="var(--c4)" stroke-width="1.5"/>'
  const MAKERS = [270, 430, 590] as const

  const clouds = [[260, 30, 90], [900, 10, 120], [1300, 60, 80]].map(([x, y, seconds], i) =>
    svg(x!, y!, 160, 70, place(x! + 10, y! + 15, 1.3, shape('M10 40a18 18 0 0 1 4-35a26 26 0 0 1 48-3a20 20 0 0 1 24 38z', 'c1')),
      `${move(`cloud${i}`, seconds!, [[0, to(-900, 0, 0)], [seconds! * 0.1, to(-720, 0, 1)], [seconds! * 0.9, to(720, 0, 1)], [seconds!, to(900, 0, 0)]])} ${-seconds! / 2}s`)).join('')

  const shelf = [700, 746, 792, 838].map((x, i) => { const h = [34, 26, 38, 30][i]!; return rect(x, 290 - h, 38, h, 'c2', 2) + rect(x + 15, 290 - h, 8, h, 'c3') }).join('')
  const bottles = [444, 458, 474, 488].map((x, i) => rect(x, 104 + (i % 2) * 3, 9, 16 - (i % 2) * 3, i % 2 ? 'c4' : 'c3', 2) + rect(x, 138 + (i % 2) * 4, 9, 16 - (i % 2) * 4, i % 2 ? 'c3' : 'c4', 2)).join('')
  const place_ = svg(-1400, 0, 4400, 530,
    rect(-1400, GROUND, 4400, 60, 'c1') + shape(`M-1400 ${GROUND}V380Q-900 300-500 372T300 340T1100 352T1900 330T3000 380V${GROUND}z`, 'c1')
    + hospital(1420, GROUND) + [-760, -690, -560, -420, -130, -60, 20, 76, 1386, 1746, 1800, 1960, 2100, 2160].map((x, i) => tree(x, GROUND, 1 + (i % 3) * 0.16)).join('') + house(-330, GROUND) + house(1850, GROUND, 1.1)
    + room(122, 72, 398, 130) + room(122, 202, 780, 228) + rect(119, 428, 786, 42, 'c3')
    // The lab upstairs
    + rect(150, 96, 70, 44, 'c2', 4) + rect(232, 96, 70, 44, 'c2', 4) + rect(330, 92, 92, 52, 'bg', 5, 'stroke="var(--c4)" stroke-width="3"') + rect(150, 168, 150, 6, 'c4') + line('M160 174v24M290 174v24')
    + shape('M168 168h22l-7-15v-9h-8v9z', 'c3') + shape('M200 168h22l-7-15v-9h-8v9z', 'c4') + rect(440, 120, 62, 6, 'c4') + rect(440, 154, 62, 6, 'c4') + bottles
    // The roof, the lamps, the shelf
    + rect(600, 176, 46, 24, 'c3', 3) + rect(664, 164, 60, 36, 'c2', 3) + rect(780, 180, 70, 20, 'c3', 3)
    + MAKERS.map((x) => line(`M${x} 205v24`, 'c4', 2) + shape(`M${x - 24} 240l8-12h32l8 12z`, 'c3')).join('') + rect(694, 290, 186, 6, 'c4') + shelf)

  const lab = svg(228, 100, 80, 100, place(262, 200, 0.62, line('M-8-58V-3M8-58V-3', 'c5', 11) + upper(0, 0, 'c3')) + line('M252 140l-22 16', 'c3', 7),
    move('scientist', 8, [[0, to(0)], [3, to(0)], [3.6, to(3, -1)], [6, to(3, -1)], [6.6, to(0)], [8, to(0)]]))
    + svg(206, 128, 40, 42, line('M214 166h26M226 166v-8M218 156h18M232 156a14 14 0 0 0 0-22M234 136l-12 16', 'c5', 4))
    + svg(355, 100, 42, 38, shape('M376 134c-26-17-20-32-9-32c5 0 9 4 9 8c0-4 4-8 9-8c11 0 17 15-9 32z', 'c4'),
      move('heart', 4, [[0, 'transform:scale(.86)'], [0.35, 'transform:scale(1)'], [0.8, 'transform:scale(.86)'], [1.15, 'transform:scale(.96)'], [1.7, 'transform:scale(.86)'], [4, 'transform:scale(.86)']]), 'transform-origin:21px 19px')

  // Whoever fills the truck: in with the pallet, back for the next one, legs moving only then.
  const PUSH = 215
  const legs = (way: number): Frame[] => {
    const steps = (from: number, until: number, each: number) => Array.from({ length: Math.ceil((until - from) / each) }, (_, n): Frame => [from + n * each, turn((n % 2 ? 1 : -1) * way * 17)])
    return [[0, turn(0)], ...steps(0.3, 2.8, 0.36), [2.9, turn(0)], [20.7, turn(0)], ...steps(21, 23.5, 0.4), [23.7, turn(0)], [LOOP, turn(0)]]
  }
  const loader = group(move('loader', LOOP, [[0, to(PUSH)], [0.3, to(PUSH) + SMOOTH], [2.8, to(0)], [20.8, to(0) + SMOOTH], [23.6, to(PUSH)], [LOOP, to(PUSH)]]),
    [1, -1].map((way) => svg(652, 369, 28, 62, line('M666 375V425', 'c5', 11), move(`leg${way > 0 ? 'A' : 'B'}`, LOOP, legs(way)), 'transform-origin:14px 4px')).join('')
    + svg(636, 265, 80, 165, upper(666, FLOOR, 'c4') + line('M674 322l14 20l10 2', 'c5', 8)))

  const belt = svg(150, 350, 500, 82, rect(152, BELT, 492, 9, 'c5', 4) + Array.from({ length: 13 }, (_, i) => circle(172 + i * 37.6, 366, 5, 'c3')).join('') + rect(156, 371, 484, 5, 'c4', 2) + line('M180 376V427M350 376V427M510 376V427M625 376V427', 'c4', 5))
  const arrives = (name: string, from: number) => move(name, STEP, [[0, to(-from) + SMOOTH], [1.5, to(0)], [STEP, to(0)]])
  const hands = (x: number) => svg(x - 34, 308, 68, 44, line(`M${x - 17} 314l-11 16l6 9M${x + 17} 314l11 16l-6 9`, 'c5', 7),
    move(`hands${x}`, STEP, [[0, to(0)], [1.7, to(0)], [2.3, to(0, -9)], [3.3, to(0, 1)], [3.9, to(0, -4)], [4.5, to(0, 1)], [5, to(0)], [STEP, to(0)]]))
  const work = group(arrives('part', 105), svg(246, 310, 48, 42, device(270))
    + svg(246, 310, 48, 42, rect(253, 327, 34, 18, 'bg', 2), move('screen', STEP, [[0, to(0, -16, 0)], [2.4, to(0, -16, 0)], [2.8, to(0, -12, 1)], [3.6, to(0, 0, 1)], [STEP, to(0, 0, 1)]])))
    + group(arrives('tested', 160), svg(406, 310, 48, 42, device(430, true))
      + svg(406, 310, 48, 42, beat(430), move('reading', STEP, [[0, 'opacity:0'], [2.6, 'opacity:0'], [2.8, 'opacity:1'], [3.1, 'opacity:0'], [3.4, 'opacity:1'], [STEP, 'opacity:1']])))
    // His hands are behind the box, as they are once it leaves him.
    + hands(590)
    + group(arrives('boxed', 160), svg(562, 300, 60, 52, device(590, true, true))
      + svg(560, 306, 60, 48, box, move('box', STEP, [[0, to(0, -34, 0)], [2.4, to(0, -34, 0)], [2.9, to(0, -30, 1)], [3.9, to(0, 0, 1)], [STEP, to(0, 0, 1)]])))
    + hands(270) + hands(430)
    + svg(138, 282, 66, 72, rect(140, 284, 62, 69, 'c3', 6) + rect(150, 296, 26, 16, 'bg', 3) + circle(188, 304, 4, 'c5') + rect(194, 322, 8, 30, 'c5'))

  // The pallet, then the four boxes from the belt to their place on it, one a step.
  const pallet = svg(698, 418, 124, 14, rect(700, 420, 120, 4, 'c5', 1) + [704, 754, 804].map((x) => rect(x, 424, 12, 6, 'c5')).join(''),
    move('pallet', LOOP, [[0, to(0, 0, 0)], [0.5, to(0, 0, 1)], [20.8, to(0, 0, 1) + SMOOTH], [23.6, to(PUSH, 0, 1)], [23.95, to(PUSH, 0, 1)], [23.96, to(PUSH, 0, 0)], [23.97, to(0, 0, 0)], [LOOP, to(0, 0, 0)]]))
  const boxes = [[198, 68], [140, 68], [198, 24], [140, 24]].map(([x, y], n) => {
    const t = n * STEP
    return svg(560, 306, 60, 48, box, move(`box${n}`, LOOP, [
      ...(n ? [[0, to(0, 0, 0)], [t - 0.001, to(0, 0, 0)]] as Frame[] : []),
      [t, to(0, 0, 1) + SETS_OFF], [t + 1, to(78, 0, 1)], [t + 2, to(x!, y, 1)], [20.8, to(x!, y, 1) + SMOOTH], [23.6, to(x! + PUSH, y, 1)],
      [23.95, to(x! + PUSH, y, 1)], [23.96, to(x! + PUSH, y, 0)], [23.998, to(0, 0, 0)], [LOOP, to(0, 0, n ? 0 : 1)],
    ]))
  }).join('')

  const OPEN = to(0, -124)
  const door = `<div style="left:894px;top:300px;width:10px;height:130px;overflow:hidden">${svg(894, 300, 10, 130, rect(895, 300, 8, 130, 'c4', 1) + line('M899 312v110', 'c1', 2, 'stroke-dasharray="2 14"'),
    move('door', LOOP, [[0, OPEN], [1.2, OPEN + SMOOTH], [2.2, to(0)], [17.5, to(0) + SMOOTH], [18.5, OPEN], [LOOP, OPEN]]), 'left:0;top:0;')}</div>`
    + svg(890, 196, 24, 110, rect(893, 200, 12, 100, 'c4') + rect(903, 292, 9, 12, 'c5', 2))

  // Out of sight on any screen, and back. The wheels (18 across the spoke) turn as far as it goes.
  const AWAY = 1350
  const drives = (name: string, at: (gone: number) => string) => move(name, LOOP, [[0, at(0)], [1.9, at(0) + SETS_OFF], [6.4, at(1)], [11.3, at(1) + COMES_TO_REST], [17, at(0)], [LOOP, at(0)]])
  const lorry = group(drives('truck', (gone) => to(AWAY * gone)), truck(910, GROUND, drives('wheels', (gone) => turn(Math.round((gone * AWAY * 360) / (Math.PI * 36))))))

  const html = clouds + place_ + lab + MAKERS.map((x, i) => svg(x - 24, 265, 48, 165, person(x, i === 1 ? 'c3' : 'c4'))).join('') + loader + belt + work + pallet + boxes + door + lorry
  return { html: `<style>${css.join('')}</style>${html}`, height: 530, share: 0.58, middle: 760, still: 20 }
}

/** The road: the truck stays, and a lab, a plant, a DC, a hospital and homes go past in 75 seconds. */
const road = (): Scene => {
  const GROUND = 330, LENGTH = 2400, START = -500
  const lab = (x: number) => rect(x, GROUND - 190, 250, 190, 'c2', 4) + rect(x + 170, GROUND - 240, 80, 240, 'c3', 4) + windows(x + 22, GROUND - 165, 4, 3) + windows(x + 190, GROUND - 215, 2, 4, 14, 20, 26, 44)
    + place(x + 52, GROUND - 270, 0.72, line('M36 8v34L10 92a9 9 0 0 0 8 14h56a9 9 0 0 0 8-14L56 42V8M28 8h36M22 74h48', 'c4', 6))
  const plant = (x: number) => shape(`M${x} ${GROUND}V${GROUND - 120}l70-44v44l70-44v44l70-44v44h120v120z`, 'c2') + rect(x + 246, GROUND - 230, 26, 112, 'c3') + rect(x + 292, GROUND - 200, 26, 82, 'c3') + windows(x + 20, GROUND - 92, 8, 1, 24, 28, 38) + rect(x + 130, GROUND - 42, 54, 42, 'c3', 2)
  const warehouse = (x: number) => rect(x, GROUND - 130, 420, 130, 'c2', 4) + rect(x, GROUND - 130, 420, 14, 'c3', 4)
    + [26, 124, 222, 320].map((d) => rect(x + d, GROUND - 78, 72, 78, 'c1', 2) + line([58, 38, 18].map((h) => `M${x + d + 4} ${GROUND - h}h64`).join(''), 'c3', 2)).join('')
  const street = (x: number) => lab(x + 80) + plant(x + 500) + warehouse(x + 990) + hospital(x + 1540, GROUND) + house(x + 1930, GROUND) + house(x + 2060, GROUND, 0.9) + house(x + 2230, GROUND, 1.05)
    + ([[380, 1], [420, 1.25], [880, 1.1], [925, 1], [1460, 1.3], [1880, 1], [2185, 1.2], [2370, 1]] as const).map(([d, s]) => tree(x + d, GROUND, s)).join('')
  const hills = (x: number) => shape(`M${x} 330V250Q${x + 300} 150 ${x + 600} 240T${x + 1200} 250T${x + 1800} 230T${x + 2400} 250V330z`, 'c1')
  /** Drawn twice, end to end: when the first has gone past, the second is exactly where it was. */
  const passes = (name: string, seconds: number, by = LENGTH) => frames(`road-${name}`, seconds, [[0, to(0)], [seconds, to(-by)]])
  const far = passes('hills', 150), near = passes('street', 75), dashes = passes('dashes', 2.5, 120)
  const bob = frames('road-bob', 3.2, [[0, to(0)], [1.6, to(0, -1.6)], [3.2, to(0)]]), wheels = frames('road-wheels', 1.75, [[0, turn(0)], [1.75, turn(360)]])
  const html = svg(START, 100, LENGTH * 2, 232, hills(START) + hills(START + LENGTH), far.use)
    + svg(START, 20, LENGTH * 2, 312, street(START) + street(START + LENGTH), near.use)
    + svg(-1400, 328, 4400, 200, rect(-1400, 328, 4400, 200, 'c1') + rect(-1400, 328, 4400, 4, 'c4'))
    + svg(START, 386, LENGTH * 2, 6, Array.from({ length: 40 }, (_, i) => rect(START + i * 120, 386, 60, 5, 'c3', 2)).join(''), dashes.use)
    + `<div style="left:0;top:0;transform:translate(585px,98px) scale(.74)">${group(bob.use, truck(5, 370, wheels.use))}</div>`
  return { html: `<style>${[far, near, dashes, bob, wheels].map((f) => f.css).join('')}</style>${html}`, height: 430, share: 0.5, middle: 760, still: 20 }
}

/** Heartbeat: a faint line, and a brighter stretch of it going across in 20 seconds. */
const pulse = (): Scene => {
  const SECONDS = 20
  const beat = (x: number) => `H${x + 110}q14-22 28 0h22l10 14l26-120l26 156l16-50h24q18-34 40 0`
  const path = `M-1500 200${Array.from({ length: 9 }, (_, i) => beat(-1500 + i * 500)).join('')}H3100`
  // Five windows onto the same line, each shorter: together they fade out behind the front.
  // The window goes right while the line in it goes left as far, so the line stands still.
  const css: string[] = []
  const glow = [320, 240, 170, 110, 60].map((w, i) => {
    const pane = frames(`pulse-pane${i}`, SECONDS, [[0, to(-900 - w)], [SECONDS, to(2500 - w)]]), held = frames(`pulse-held${i}`, SECONDS, [[0, to(900 + w)], [SECONDS, to(-2500 + w)]])
    css.push(pane.css, held.css)
    return `<div style="left:0;top:60px;width:${w}px;height:220px;overflow:hidden;opacity:.34;animation:${pane.use}">${svg(-900, 60, 3400, 220, line(path, 'c5', 4.5), held.use, 'top:0;')}</div>`
  }).join('')
  return { html: `<style>${css.join('')}</style>${svg(-1500, 60, 4500, 220, line(path, 'c2', 3))}${glow}`, height: 400, share: 0.44, middle: 800, still: 10 }
}

const made: Partial<Record<SceneKey, Scene>> = {}
/** The scene, put together the first time it's asked for. The logo alone has none. */
export const homeScene = (key: SceneKey): Scene | null => (key === 'logo' ? null : (made[key] ??= { ship, road, pulse }[key]()))
