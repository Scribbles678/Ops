/**
 * Saving ONE value per key that can change again before the last save returns — a
 * number box, a dropdown. Team Setup's single rule for these:
 *
 *   saved      what the server last confirmed
 *   draft      what the control shows (bind it with draftOf / setDraft)
 *   committed  the last value the user FINISHED (commit on change / blur / Enter)
 *   sent       the value in flight, or undefined
 *
 * Only committed values are ever sent — never a half-typed draft. commit(key) sends
 * unless it already equals `sent ?? saved`. While a request is out, only the newest
 * committed value waits to go next (older ones are skipped), so the last value the
 * user finished is what ends up saved, however fast they go.
 * `saved` moves only when the server confirms. A failure keeps what was typed and
 * shows why: Retry resends it (only for errors a resend can fix — network / 5xx),
 * Undo puts back the saved value.
 *
 * The state lives in a store per `namespace`, not in the component, so switching
 * tabs mid-save loses nothing and a failure that lands after the tab closed is raised
 * as a toast instead of vanishing.
 *
 * With `keep`, a finished value is also kept on the device until the server confirms it,
 * and sent again on its own when the connection comes back — after a reload too. For work
 * done standing in an aisle on weak Wi-Fi (the Supplies weekly count).
 */
import type { SaveState } from './useSaveStatus'

export interface BoxSaveOptions<T> {
  namespace: string
  /** Persist one value. Throw (a $fetch error is fine) on failure. `typedAt` is when the user finished it, `was` the saved value they had in front of them (so the server can tell it has changed since), `extra` what commit was given. */
  save: (key: string, value: T, info: { typedAt: string; was: T; extra?: unknown }) => Promise<void>
  /** Names the box in a toast: "the daily hours goal for Pick". */
  label: (key: string) => string
  equals?: (a: T, b: T) => boolean
  /** Keep unconfirmed values on this device for this person (their id); null = don't. */
  keep?: () => string | null
}

interface Box<T> {
  saved: T
  draft: T
  committed: T
  sent?: T
  state: SaveState
  message?: string
  retryable: boolean
  typedAt?: string
  extra?: unknown
  /** The saved value when the unsaved one was typed; set while something is unsaved. */
  base?: { was: T }
  /** With `keep`: who typed it. Never sent as anyone else. */
  owner?: string | null
  /** What was typed can't be saved as it is, whatever happens to the value sent before it. */
  rejected?: string
}

interface Store {
  boxes: Record<string, Box<any>>
  opts: BoxSaveOptions<any>
  mounted: number
  timers: Map<string, ReturnType<typeof setTimeout>>
}
const stores = new Map<string, Store>()

const SAVED_SHOWN_MS = 2000
/** With `keep`: how often unsent values are tried again, and how old a kept one may be. */
const RESEND_EVERY_MS = 15_000
const KEPT_MAX_MS = 72 * 3_600_000

interface Kept { value: unknown; was: unknown; typedAt: string; extra?: unknown }
const readKept = (where: string): Record<string, Kept> => {
  try { return JSON.parse(localStorage.getItem(where) ?? '{}') } catch { return {} }
}
const writeKept = (where: string, key: string, entry: Kept | null) => {
  const all = readKept(where)
  if (entry) all[key] = entry
  else if (!(key in all)) return
  else delete all[key]
  // A full or blocked localStorage only loses the safety net; the save itself goes on.
  try { Object.keys(all).length ? localStorage.setItem(where, JSON.stringify(all)) : localStorage.removeItem(where) } catch { /* see above */ }
}

/** A $fetch error's message and whether sending it again could help. */
export const describeSaveFailure = (e: any): { message: string; retryable: boolean } => {
  const status = Number(e?.statusCode ?? e?.status ?? e?.response?.status ?? 0)
  const message = e?.data?.message || e?.statusMessage || (status ? `Couldn't save (error ${status})` : "Couldn't reach the server")
  // 401: the sign-in window is up; the same value goes through once they're back in.
  return { message: status === 401 ? 'Sign in again to save this' : message, retryable: !status || status >= 500 || status === 401 || status === 408 || status === 429 }
}

export function useBoxSave<T>(opts: BoxSaveOptions<T>) {
  const registry = useSaveRegistry()
  const toast = useToast()
  let store = stores.get(opts.namespace)
  if (!store) {
    store = { boxes: reactive({}) as Record<string, Box<any>>, opts, mounted: 0, timers: new Map() }
    stores.set(opts.namespace, store)
  }
  store.opts = opts // the newest component's callbacks
  const s = store
  const eq = (a: T, b: T) => (opts.equals ? opts.equals(a, b) : a === b)
  const regKey = (key: string) => `box:${opts.namespace}:${key}`

  const keptAt = () => { const who = s.opts.keep?.(); return who ? `kept:${opts.namespace}:${who}` : null }

  /** Finished values the server hasn't got and could still take: on the device, waiting for a connection. */
  const waiting = computed(() => Object.keys(s.boxes).filter((k) => s.boxes[k]!.state === 'error' && s.boxes[k]!.retryable))
  const retryAll = () => Promise.all(waiting.value.map((k) => send(k)))
  const resend = () => { if (s.opts.keep && navigator.onLine !== false && waiting.value.length) retryAll() }
  let timer: ReturnType<typeof setInterval> | undefined
  onMounted(() => {
    s.mounted++
    if (!opts.keep) return
    window.addEventListener('online', resend)
    timer = setInterval(resend, RESEND_EVERY_MS)
  })
  onBeforeUnmount(() => {
    s.mounted--
    window.removeEventListener('online', resend)
    clearInterval(timer)
  })

  const setState = (key: string, state: SaveState, message?: string, retryable = false) => {
    const b = s.boxes[key]
    if (!b) return
    clearTimeout(s.timers.get(key))
    b.state = state
    b.message = message
    b.retryable = retryable
    if (state === 'saved') {
      s.timers.set(key, setTimeout(() => { if (s.boxes[key]?.state === 'saved') s.boxes[key]!.state = 'idle' }, SAVED_SHOWN_MS))
    }
    registry.mark(regKey(key), state === 'saving' ? 'busy' : state === 'error' ? 'failed' : null)
  }

  /**
   * Take a value from the server. Never overwrites a box mid-edit (typed but not
   * yet confirmed) or mid-save — a refetch landing then would undo the typing.
   */
  const init = (key: string, value: T) => {
    const b = s.boxes[key]
    if (b && (b.sent !== undefined || !eq(b.draft, b.saved) || !eq(b.committed, b.saved) || b.state === 'error')) {
      if (b.sent === undefined) b.saved = value // so Undo goes back to what the server has now
      return
    }
    s.boxes[key] = { saved: value, draft: value, committed: value, sent: undefined, state: b?.state === 'saved' ? 'saved' : 'idle', retryable: false }
    // Typed here before, never confirmed: put it back in the box and send it.
    const where = keptAt()
    const kept = where && !b ? readKept(where)[key] : undefined
    if (!where || !kept) return
    if (eq(kept.value as T, value)) return writeKept(where, key, null)
    if (Date.now() - new Date(kept.typedAt).getTime() > KEPT_MAX_MS) {
      writeKept(where, key, null)
      toast.error(`${s.opts.label(key)}: typed on this device more than three days ago and never saved. Enter it again.`)
      return
    }
    Object.assign(s.boxes[key]!, { draft: kept.value, committed: kept.value, typedAt: kept.typedAt, extra: kept.extra, base: { was: kept.was }, owner: s.opts.keep?.() })
    send(key)
  }

  const send = async (key: string) => {
    const b = s.boxes[key]
    if (!b || b.sent !== undefined) return
    const value = b.committed
    const where = keptAt()
    if (s.opts.keep && b.base && b.owner !== s.opts.keep()) {
      // Someone else has signed in on this device: it stays kept for whoever typed it.
      Object.assign(b, { draft: b.saved, committed: b.saved, base: undefined })
      setState(key, 'idle')
      return
    }
    if (eq(value, b.saved)) { b.base = undefined; if (where) writeKept(where, key, null); setState(key, b.rejected ? 'error' : 'idle', b.rejected); return }
    const info = { typedAt: b.typedAt ?? new Date().toISOString(), was: b.base ? b.base.was : b.saved, extra: b.extra }
    b.sent = value
    setState(key, 'saving')
    try {
      await s.opts.save(key, value, info)
      b.saved = value
      b.sent = undefined
      b.base = eq(b.committed, value) ? undefined : { was: value }
      if (!eq(b.committed, b.saved)) return send(key) // committed again meanwhile: the newest goes next
      if (where) writeKept(where, key, null)
      // Something unsavable was typed while this was going: say so, never "Saved" over it.
      if (b.rejected) setState(key, 'error', b.rejected)
      else setState(key, 'saved')
    } catch (e) {
      b.sent = undefined
      const { message, retryable } = describeSaveFailure(e)
      if (!retryable) { b.base = undefined; if (where) writeKept(where, key, null) }
      setState(key, 'error', message, retryable)
      if (s.mounted <= 0) toast.error(`Couldn't save ${s.opts.label(key)}: ${message}`)
    }
  }

  return {
    init,
    has: (key: string) => !!s.boxes[key],
    draftOf: (key: string): T | undefined => s.boxes[key]?.draft,
    savedOf: (key: string): T | undefined => s.boxes[key]?.saved,
    setDraft: (key: string, value: T) => { if (s.boxes[key]) s.boxes[key]!.draft = value },
    /** The user finished this value: send it (call on change / blur / Enter, after validating it). `extra` goes to save with it. */
    commit: (key: string, extra?: unknown) => {
      const b = s.boxes[key]
      if (!b) return
      b.rejected = undefined
      if (!eq(b.committed, b.draft) || extra !== undefined || !b.base) { b.typedAt = new Date().toISOString(); b.extra = extra }
      b.committed = b.draft
      if (!eq(b.committed, b.saved)) b.base ??= { was: b.saved }
      b.owner = s.opts.keep?.()
      const where = keptAt()
      if (where && !eq(b.committed, b.saved)) writeKept(where, key, { value: b.committed, was: b.base!.was, typedAt: b.typedAt ?? new Date().toISOString(), extra: b.extra })
      if (b.sent !== undefined) return // in flight: this goes when it returns
      return send(key)
    },
    /** Show a problem with what was typed, without sending anything. */
    invalid: (key: string, message: string) => {
      if (s.boxes[key]) s.boxes[key]!.rejected = message
      setState(key, 'error', message, false)
    },
    waiting,
    /** With `keep`: every key with a value on this device the server hasn't confirmed, on screen or not. */
    keptKeys: () => { const where = keptAt(); return where ? Object.keys(readKept(where)) : [] },
    retryAll,
    /** What this box was for has gone (its row was closed or removed). */
    forget: (key: string) => {
      delete s.boxes[key]
      registry.mark(regKey(key), null)
    },
    /** Nothing in these boxes is unsaved or on its way: false while one is saving, failed or refused. */
    settled: (keys: string[]) => keys.every((k) => { const b = s.boxes[k]; return !b || (b.sent === undefined && b.state !== 'error' && eq(b.draft, b.saved)) }),
    retry: (key: string) => send(key),
    undo: (key: string) => {
      const b = s.boxes[key]
      if (!b || b.sent !== undefined) return
      b.draft = b.saved
      b.committed = b.saved
      b.rejected = undefined
      b.base = undefined
      const where = keptAt()
      if (where) writeKept(where, key, null)
      setState(key, 'idle')
    },
    stateOf: (key: string): SaveState => s.boxes[key]?.state ?? 'idle',
    messageOf: (key: string) => s.boxes[key]?.message,
    retryableOf: (key: string) => !!s.boxes[key]?.retryable,
  }
}
