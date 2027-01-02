/**
 * How a how-to guide plays (components/how-to/HowToPlayer.vue): pictures of the app, a pointer that
 * goes to the next thing to press, and how long each is shown. The pictures and where everything is
 * on them come from scripts/guide-pictures.mjs; the words from utils/howToGuides.ts. No DOM here.
 */
/** Left, top, width, height, in the picture's own pixels. */
export type Box = [number, number, number, number]
export interface HowToCue {
  /** The picture's file name. */
  pic: string
  /** The step it belongs to, from 0. */
  step: number
  /** What to press or look at. */
  at: Box | null
  /** The window that is open, if there is one: kept whole on screen where it fits. */
  win: Box | null
  /** Pressed at the end, or only looked at. */
  press: boolean
}
export interface HowToShots { width: number; height: number; cues: HowToCue[] }
export interface HowToPictures { computer: HowToShots; phone: HowToShots }

/** Reading speed, and the least a picture is shown, in seconds. */
const WORD = 0.34
const SETTLE = 1.2
const LEAST = 2.3
const LAST = 3.2
/** A press shows this long before the next picture. */
export const PRESS = 0.45

/** When each cue starts, and the end: a step is shown long enough to read it, its cues share that. */
export const cueStarts = (cues: HowToCue[], steps: string[]): number[] => {
  const starts = [0]
  for (const [i, cue] of cues.entries()) {
    const mine = cues.filter((c) => c.step === cue.step).length
    const read = ((steps[cue.step] ?? '').split(/\s+/).length * WORD + SETTLE) / mine
    starts.push(starts[i]! + Math.max(i === cues.length - 1 ? LAST : LEAST, read))
  }
  return starts
}
/** The cue on screen at `t` seconds. */
export const cueAt = (starts: number[], t: number): number => {
  let i = 0
  while (i < starts.length - 2 && starts[i + 1]! <= t) i++
  return i
}

/** A phone's picture fills the width; of a computer's, about this much does. */
const SEE = 900
const PHONE_SHOT = 500
/** What is pressed keeps at least this far from the right edge. */
const MARGIN = 40
/** Which part of the picture fills a `w` x `h` box: its left, top, and the scale. */
export const camera = (shots: HowToShots, cue: HowToCue, w: number, h: number): { x: number; y: number; k: number } => {
  const at = cue.at
  const see = shots.width <= PHONE_SHOT || !at ? shots.width : Math.min(shots.width, Math.max(SEE, at[2] + 2 * MARGIN))
  const k = w / see
  const tall = h / k
  if (!at) return { x: 0, y: 0, k }
  const keep = (v: number, most: number) => Math.max(0, Math.min(Math.max(0, most), v))
  // A window is in the middle. On a page the left stays in view, where a line says who or what it is about.
  const x = cue.win && cue.win[2] <= see ? cue.win[0] + cue.win[2] / 2 - see / 2 : at[0] + at[2] + MARGIN - see
  return { x: keep(x, shots.width - see), y: keep(at[1] + at[3] / 2 - tall / 2, shots.height - tall), k }
}
