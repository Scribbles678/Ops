import type { AttendanceCheck, AttendanceMark, MarkState } from '~/utils/attendance'

interface Tap { key: string; kind: 'shift' | 'roll_call'; id: string; employeeId: string; state: MarkState; at: number }

const RETRY_MS = 5000
/** On weak Wi-Fi a request can hang instead of failing. Sending a mark again is safe, so give up and try again. */
const TIMEOUT_MS = 8000
/** Older taps are refused by the server (MAX_SECONDS_AGO in server/api/attendance/mark.post.ts). */
const KEEP_MS = 12 * 3600_000

/** An id made here, so a roll call can start with no Wi-Fi. (crypto.randomUUID needs https.) */
export const newCheckId = (): string => {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6]! & 0x0f) | 0x40
  b[8] = (b[8]! & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/**
 * Today's attendance. A tap shows at once, is kept on the device until the server has it,
 * and is sent again until it does: a fire drill happens outside, where the Wi-Fi may not reach.
 * `isToday`: marks are always today's, so a page showing another day sends them but never shows them.
 */
export const useAttendance = (isToday: () => boolean) => {
  const { user } = useAuth()
  const checks = ref<AttendanceCheck[]>([])
  const waiting = ref<Tap[]>([])
  const error = ref('')
  const offline = ref(false)

  const storeKey = () => `attendance:${user.value?.team_id ?? ''}`
  const store = () => {
    try {
      if (waiting.value.length) localStorage.setItem(storeKey(), JSON.stringify(waiting.value))
      else localStorage.removeItem(storeKey())
    } catch { /* private window: they still wait in memory */ }
  }

  /** The checks with the taps that haven't reached the server yet. */
  const shown = computed<AttendanceCheck[]>(() => {
    const out: AttendanceCheck[] = checks.value.map((c) => ({ ...c, marks: c.marks.map((m) => ({ ...m })) }))
    for (const t of isToday() ? waiting.value : []) {
      const at = new Date(t.at).toISOString()
      let c = out.find((x) => (t.kind === 'shift' ? x.kind === 'shift' && x.shift_id === t.id : x.id === t.id))
      if (!c) out.push((c = { id: t.id, kind: t.kind, shift_id: t.kind === 'shift' ? t.id : null, shift_name: null, shift_start: null, started_at: at, started_by_name: null, marks: [] }))
      const m: AttendanceMark | undefined = c.marks.find((x) => x.employee_id === t.employeeId)
      if (t.state === 'undo_here') {
        if (m?.not_here_at) m.here_at = null
        else c.marks = c.marks.filter((x) => x !== m)
      } else if (t.state === 'undo_not_here') {
        if (!m?.here_at) c.marks = c.marks.filter((x) => x !== m)
      } else if (!m) c.marks.push({ employee_id: t.employeeId, here_at: t.state === 'here' ? at : null, not_here_at: t.state === 'here' ? null : at })
      else if (t.state === 'here') m.here_at ??= at
    }
    return out.filter((c) => c.marks.length)
  })

  const refresh = async (date: string) => {
    const got = await $fetch<AttendanceCheck[]>(`/api/attendance/${date}`)
    checks.value = got
  }

  let timer: ReturnType<typeof setTimeout> | null = null
  let sending = false
  let gone = false
  const later = (ms: number) => { if (timer) clearTimeout(timer); timer = gone ? null : setTimeout(send, ms) }

  const send = async () => {
    if (sending || !waiting.value.length) return
    sending = true
    const key = waiting.value[0]!.key
    const batch = waiting.value.filter((t) => t.key === key)
    const { kind, id } = batch[0]!
    try {
      const saved = await $fetch<AttendanceCheck>('/api/attendance/mark', {
        method: 'POST',
        timeout: TIMEOUT_MS,
        body: {
          kind, ...(kind === 'shift' ? { shift_id: id } : { check_id: id }),
          marks: batch.map((t) => ({ employee_id: t.employeeId, state: t.state, seconds_ago: Math.max(0, (Date.now() - t.at) / 1000) })),
        },
      })
      if (saved && isToday()) checks.value = [...checks.value.filter((c) => c.id !== saved.id), saved]
      waiting.value = waiting.value.filter((t) => !batch.includes(t))
      offline.value = false
      error.value = ''
    } catch (e: any) {
      const status = e?.statusCode ?? e?.status
      // Refused, not lost: keep nothing the server will never take, and say so.
      if (status && status >= 400 && status < 500 && status !== 401 && status !== 408 && status !== 429) {
        waiting.value = waiting.value.filter((t) => !batch.includes(t))
        error.value = `Not saved: ${e?.data?.message || e?.message}`
      } else offline.value = true
    } finally {
      sending = false
      store()
      if (waiting.value.length) later(offline.value ? RETRY_MS : 0)
    }
  }

  const tap = (kind: 'shift' | 'roll_call', id: string, employeeIds: string[], state: MarkState) => {
    const at = Date.now()
    waiting.value = [...waiting.value, ...employeeIds.map((employeeId) => ({ key: `${kind}:${id}`, kind, id, employeeId, state, at }))]
    store()
    later(150)
  }

  const online = () => later(0)
  onMounted(() => {
    try {
      const kept = JSON.parse(localStorage.getItem(storeKey()) ?? '[]') as Tap[]
      waiting.value = kept.filter((t) => Date.now() - t.at < KEEP_MS)
    } catch { /* nothing kept */ }
    window.addEventListener('online', online)
    if (waiting.value.length) later(0)
  })
  onBeforeUnmount(() => { gone = true; if (timer) clearTimeout(timer); window.removeEventListener('online', online) })

  return { checks: shown, waiting, offline, error, refresh, tap }
}
