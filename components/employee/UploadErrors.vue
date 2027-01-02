<!--
  "Upload errors" on the Employee Overview (docs/ERROR-LOG.md): drop the Excel error log in,
  check what it changes, save, undo. The file is read here in the browser (utils/errorLog.ts);
  only this team's rows are sent.
-->
<template>
  <UiModal :title="TITLES[step]()" :busy="busy" size="lg" @close="emit('close')">
    <div class="space-y-4 text-sm text-gray-900">
      <!-- 1. The file, or rows pasted from it -->
      <template v-if="step === 'file' || step === 'paste'">
        <p v-if="step === 'file'">Drop in the whole error log. Only {{ team }}'s people are kept.</p>
        <ol v-else class="list-decimal space-y-1 pl-5">
          <li>In Excel, clear any filters. Hidden rows aren't copied.</li>
          <li>Click any cell in the log. Press Ctrl+A twice, then Ctrl+C.</li>
          <li>Click in the box below and press Ctrl+V.</li>
        </ol>
        <p class="flex items-center gap-1 font-medium">What the Excel sheet needs
          <UiHelpButton title="What the Excel sheet needs" size="xl">
            <ul class="list-disc space-y-1 pl-5">
              <li>One row with the headings below, near the top of the sheet, and one error on each row under it.</li>
              <li>The columns can be in any order, with any others beside them. Capitals and extra spaces don't matter.</li>
              <li>The names of the file and the tab don't matter. Save it as an Excel file (.xlsx).</li>
              <li>Starting a new sheet is fine. Errors uploaded from the old one stay.</li>
            </ul>
            <table class="table-std mt-3">
              <thead><tr><th class="w-[20%]">Heading</th><th class="w-[16%]">Needed?</th><th class="w-[44%]">What goes in it</th><th class="w-[20%]">Example</th></tr></thead>
              <tbody>
                <tr v-for="c in LOG_COLUMNS" :key="c.key">
                  <th scope="row">{{ c.heading }}</th>
                  <td data-label="Needed?">{{ c.needed ? 'Yes' : 'Helpful' }}</td>
                  <td class="fold-main">{{ c.holds }}</td>
                  <td data-label="Example">{{ c.example }}</td>
                </tr>
              </tbody>
            </table>
            <p class="mt-3"><a class="link" href="/error-log-template.xlsx" download>Download a ready-made sheet</a>, with lists to pick from so the wording stays the same.</p>
          </UiHelpButton>
        </p>
        <p v-if="error" role="alert" class="form-error">{{ error }} Nothing was saved.</p>
        <div
          v-if="step === 'file'"
          class="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center"
          :class="dragging ? 'border-blue-600 bg-blue-50' : 'border-gray-500 bg-gray-50'"
        >
          <svg class="h-9 w-9 text-blue-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
          <p class="text-base font-semibold">{{ busy ? 'Reading the log…' : 'Drag the Excel file here' }}</p>
          <p class="text-gray-600">or</p>
          <button type="button" data-autofocus class="btn-main" :disabled="busy" @click="picker?.click()">Choose the file</button>
          <input ref="picker" type="file" accept=".xlsx,.csv" class="hidden" aria-label="The error log" @change="onPick" />
        </div>
        <div v-else>
          <label for="pasted-log" class="field-label">Paste the sheet here</label>
          <textarea id="pasted-log" v-model="pasted" rows="7" class="field" data-autofocus></textarea>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p v-if="last" class="text-[13px] text-gray-600">
            Last upload: {{ dayOf(last.uploaded_at) }}{{ last.uploaded_by_name ? ` by ${last.uploaded_by_name}` : '' }}, {{ countOf(last.added, 'error') }}.
            <button type="button" class="link" :disabled="busy" @click="undoing = last.id">Undo it</button>
          </p>
          <span v-else></span>
          <button type="button" class="link" :disabled="busy" @click="error = ''; step = step === 'file' ? 'paste' : 'file'">{{ step === 'file' ? 'Copy paste entire sheet' : 'Use the file instead' }}</button>
        </div>
      </template>

      <!-- 2. What it would change -->
      <template v-else-if="step === 'check'">
        <p v-if="error" role="alert" class="form-error">{{ error }}</p>
        <ul class="divide-y divide-gray-200 border-y border-gray-200" aria-live="polite">
          <li v-for="line in summary" :key="line.text" class="flex gap-3 py-2">
            <b class="w-14 flex-none text-right text-base tabular-nums">{{ line.n.toLocaleString('en-US') }}</b>
            <span class="pt-0.5">{{ line.text }}</span>
          </li>
        </ul>

        <details v-if="skipped.length">
          <summary class="cursor-pointer font-medium text-blue-700">See the rows to fix in Excel</summary>
          <ul class="mt-1 max-h-64 space-y-1 overflow-y-auto text-[13px]">
            <li v-for="r in skipped.slice(0, MOST_SHOWN)" :key="r.where">{{ r.where }}{{ r.name || r.username ? `, ${r.name || r.username}` : '' }}: {{ r.why }}</li>
            <li v-if="skipped.length > MOST_SHOWN">and {{ skipped.length - MOST_SHOWN }} more</li>
          </ul>
          <p class="mt-1 text-[13px] text-gray-600">Save the rest now if you like. Once fixed, they come in with the next upload.</p>
        </details>

        <div v-if="plan?.goneCount" class="rounded-lg border border-orange-300 bg-orange-50 p-3">
          <label class="flex items-start gap-2">
            <input v-model="remove" type="checkbox" class="mt-0.5 h-5 w-5 flex-none" />
            <span><b>Remove {{ countOf(plan.goneCount, 'saved error') }} no longer in the log.</b> They were deleted in Excel. {{ manyGone ? 'That is a lot: only tick this if it is the whole log.' : '' }}</span>
          </label>
          <details class="mt-1 pl-7">
            <summary class="cursor-pointer font-medium text-blue-700">See them</summary>
            <ul class="mt-1 space-y-1 text-[13px]">
              <li v-for="g in plan.gone" :key="g.id">{{ dayLabel(g.date) }}, {{ g.employee }}: {{ [g.type, g.comment].filter(Boolean).join(', ') }}</li>
              <li v-if="plan.goneCount > plan.gone.length">and {{ plan.goneCount - plan.gone.length }} more</li>
            </ul>
          </details>
        </div>

        <div v-if="asked.length || askedJobs.length" class="space-y-3 rounded-lg border border-blue-300 bg-blue-50 p-3">
          <p><b>{{ asked.length + askedJobs.length === 1 ? 'One quick question' : 'Quick questions' }}</b><span class="block text-[13px] text-gray-700">Asked once, then remembered. Skip any you're not sure of.</span></p>
          <div v-for="p in asked" :key="p.username" class="flex flex-wrap items-center justify-between gap-2">
            <template v-if="p.guesses.length === 1">
              <p class="min-w-0 break-words">Is <b>{{ p.username }}</b> {{ nameOf(p.guesses[0]!) }}?<span class="block text-[13px] text-gray-700">{{ countOf(p.count, 'error') }}{{ p.name ? `, "${p.name}" in Excel` : ', no name in Excel' }}{{ p.like ? `. Their username is ${p.like}` : '' }}</span></p>
              <UiSegments :model-value="answerOf(p.username)" :options="YES_NO" :label="`Is ${p.username} ${nameOf(p.guesses[0]!)}?`" @update:model-value="(v: string) => who[p.username] = v === 'yes' ? p.guesses[0]! : NOBODY" />
            </template>
            <template v-else>
              <label :for="`who-${p.username}`" class="min-w-0 break-words">Who is <b>{{ p.username }}</b>?<span class="block text-[13px] text-gray-700">{{ countOf(p.count, 'error') }}{{ p.name ? `, "${p.name}" in Excel` : ', no name in Excel' }}</span></label>
              <select :id="`who-${p.username}`" v-model="who[p.username]" class="field sm:w-56">
                <option :value="undefined">Skip for now</option>
                <option v-for="id in p.guesses" :key="id" :value="id">{{ nameOf(id) }}</option>
                <option :value="NOBODY">Not on {{ team }}</option>
              </select>
            </template>
          </div>
          <div v-for="o in askedJobs" :key="o.operation" class="flex flex-wrap items-center justify-between gap-2">
            <template v-if="o.guess && !notGuess[o.operation]">
              <p class="min-w-0 break-words">Is <b>"{{ o.label }}"</b> the job {{ jobName(o.guess) }}?<span class="block text-[13px] text-gray-700">{{ countOf(o.count, 'error') }}</span></p>
              <UiSegments :model-value="jobs[o.operation] === o.guess ? 'yes' : ''" :options="YES_NO" :label="`Is ${o.label} the job ${jobName(o.guess)}?`" @update:model-value="(v: string) => { if (v !== 'yes') notGuess[o.operation] = true; answerJob(o.operation, v === 'yes' ? o.guess! : undefined) }" />
            </template>
            <template v-else>
              <label :for="`job-${o.operation}`" class="min-w-0 break-words">What job is <b>"{{ o.label }}"</b>?<span class="block text-[13px] text-gray-700">{{ countOf(o.count, 'error') }}</span></label>
              <select :id="`job-${o.operation}`" :value="jobs[o.operation] ?? ''" class="field sm:w-56" @change="answerJob(o.operation, ($event.target as HTMLSelectElement).value || undefined)">
                <option value="">Skip for now</option>
                <option v-for="f in jobChoices" :key="f.id" :value="f.id">{{ f.name }}</option>
                <option :value="NOBODY">No job</option>
              </select>
            </template>
          </div>
        </div>

        <!-- Nobody has to open this; it's where a wrong match is put right. -->
        <details>
          <summary class="cursor-pointer font-medium text-blue-700">Who was matched to whom</summary>
          <p class="mt-1 text-[13px] text-gray-600">Change one here if it's wrong.</p>
          <ul class="mt-2 max-h-64 space-y-2 overflow-y-auto pr-1">
            <li v-for="p in everybody" :key="p.username" class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <label :for="`all-${p.username}`" class="min-w-0 break-words">{{ p.username }}<span v-if="p.name" class="text-gray-600">, {{ p.name }}</span></label>
              <select :id="`all-${p.username}`" v-model="who[p.username]" class="field sm:w-56">
                <option v-if="!who[p.username]" :value="undefined">Not decided</option>
                <option :value="NOBODY">Not on {{ team }}</option>
                <option v-for="e in people" :key="e.id" :value="e.id">{{ nameOf(e.id) }}</option>
              </select>
            </li>
            <li v-for="o in knownJobs" :key="o.operation" class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <label :for="`alljob-${o.operation}`" class="min-w-0 break-words">Operation "{{ o.label }}"</label>
              <select :id="`alljob-${o.operation}`" v-model="jobs[o.operation]" class="field sm:w-56">
                <option v-if="!jobs[o.operation]" :value="undefined">Not decided</option>
                <option :value="NOBODY">No job</option>
                <option v-for="f in jobChoices" :key="f.id" :value="f.id">{{ f.name }}</option>
              </select>
            </li>
          </ul>
        </details>
      </template>

      <!-- 3. Done -->
      <template v-else>
        <p v-if="saved!.added">They are on each person's overview now. The log runs through {{ dayLabel(through) }}.</p>
        <p v-else>The log runs through {{ dayLabel(through) }}.</p>
        <p v-if="saved!.corrected">{{ countOf(saved!.corrected, 'error') }} changed in Excel {{ saved!.corrected === 1 ? 'was' : 'were' }} updated.</p>
        <p v-if="saved!.removed">{{ countOf(saved!.removed, 'error') }} no longer in the log {{ saved!.removed === 1 ? 'was' : 'were' }} removed.</p>
        <p class="text-gray-600">Next time, drop in the same log again. Only what's new is added.</p>
      </template>
    </div>

    <template #footer>
      <template v-if="step === 'file'"><button type="button" class="btn-line" :disabled="busy" @click="emit('close')">Close</button></template>
      <template v-else-if="step === 'paste'">
        <button type="button" class="btn-line" :disabled="busy" @click="emit('close')">Close</button>
        <button type="button" class="btn-main" :disabled="busy || !pasted.trim()" @click="open(() => readPastedLog(pasted, today))">Next</button>
      </template>
      <template v-else-if="step === 'check'">
        <button type="button" class="btn-line" :disabled="busy" @click="error = ''; step = 'file'">Back</button>
        <button type="button" class="btn-main" :disabled="busy || !plan" @click="save">{{ busy ? 'Checking…' : plan?.added ? `Save ${countOf(plan.added, 'error')}` : 'Save' }}</button>
      </template>
      <template v-else>
        <button type="button" class="btn-line" @click="undoing = saved!.id">Undo this upload</button>
        <button type="button" data-autofocus class="btn-main" @click="emit('close')">Done</button>
      </template>
    </template>
  </UiModal>

  <UiConfirmDialog
    v-if="undoing" title="Undo this upload?" confirm-label="Undo it" danger :busy="busy" :error="undoError"
    message="The errors it added go away, the ones it removed come back, and its answers about people and jobs are forgotten."
    @confirm="undo" @cancel="undoing = ''; undoError = ''"
  />
</template>

<script setup lang="ts">
import { coveredDays, LOG_COLUMNS, readLogFile, readPastedLog, squash, type ErrorLog, type WhichJob, type WhoIs } from '~/utils/errorLog'
import { dayLabel } from '~/utils/supplyMath'
import { toLocalISO } from '~/utils/localDate'
import { countOf } from '~/utils/siteMetricsDisplay'

const props = defineProps<{ team: string; people: { id: string; first_name: string; last_name: string }[]; jobFunctions: { id: string; name: string }[] }>()
const emit = defineEmits<{ close: []; changed: [] }>()

/** A select can't hold null: "not on this team" and "no job". */
const NOBODY = 'nobody'
const YES_NO = [{ key: 'yes', label: 'Yes' }, { key: 'no', label: 'No' }]
const PREVIEW_PAUSE_MS = 250
const MOST_SHOWN = 100
/** More than this many gone, and more than a tenth of what was saved: probably not the whole log. */
const FEW_GONE = 5
const GONE_SHARE = 0.1

const TITLES = {
  file: () => 'Upload errors',
  paste: () => 'Upload errors',
  check: () => 'Check before saving',
  done: () => (saved.value?.added ? `${countOf(saved.value.added, 'error')} saved` : 'Saved, no new errors'),
}
const step = ref<keyof typeof TITLES>('file')
const busy = ref(false)
const error = ref('')
const today = toLocalISO(new Date())
const messageOf = (e: any) => e?.data?.message || e?.message || 'Something went wrong.'

interface Last { id: string; added: number; uploaded_at: string; uploaded_by_name: string | null }
const last = ref<Last | null>(null)
const dayOf = (moment: string) => dayLabel(toLocalISO(new Date(moment)))
const loadLast = async () => { last.value = (await $fetch<{ last: Last | null }>('/api/performance/uploads').catch(() => ({ last: null }))).last }

// ---- 1. Reading it --------------------------------------------------------------------------------
const picker = ref<HTMLInputElement | null>(null)
const dragging = ref(false)
const pasted = ref('')
const log = ref<ErrorLog | null>(null)
type Person = WhoIs & { name: string; count: number }
const everybody = ref<Person[]>([])
const operations = ref<{ operation: string; label: string; known: boolean; guess: string | null }[]>([])
/** username → employee id, NOBODY, or undefined while nobody has said. */
const who = ref<Record<string, string | undefined>>({})
const jobs = ref<Record<string, string | undefined>>({})
/** Operations it was said not to be the job suggested: the list is shown instead. */
const notGuess = ref<Record<string, boolean>>({})

const readFile = (file: File | undefined) => { if (file && !busy.value && step.value === 'file') open(() => readLogFile(file, today)) }
const onPick = (e: Event) => {
  const input = e.target as HTMLInputElement
  readFile(input.files?.[0])
  input.value = '' // the same file again must count as a choice
}
const open = async (read: () => Promise<ErrorLog> | ErrorLog) => {
  busy.value = true
  error.value = ''
  try {
    const found = await read()
    const seen = new Map<string, { username: string; name: string; count: number }>()
    const ops = new Map<string, string>()
    for (const r of found.rows) {
      const p = seen.get(r.username) ?? { username: r.username, name: '', count: 0 }
      seen.set(r.username, { ...p, name: p.name || r.name, count: p.count + 1 })
      if (r.operation) ops.set(r.operation.toLowerCase(), r.operation)
    }
    const match = await $fetch<{ people: WhoIs[]; jobs: WhichJob[] }>('/api/performance/uploads/match', {
      method: 'POST', body: { people: [...seen.values()].map(({ username, name }) => ({ username, name })), operations: [...ops.keys()] },
    })
    // Seen more as an Error Type than as an Operation: typed in the wrong column, not worth a question.
    const times = (k: 'type' | 'operation') => found.rows.reduce((n, r) => n.set(r[k].toLowerCase(), (n.get(r[k].toLowerCase()) ?? 0) + 1), new Map<string, number>())
    const [asType, asOperation] = [times('type'), times('operation')]
    const wrongColumn = (op: string) => (asType.get(op) ?? 0) > asOperation.get(op)!
    log.value = found
    everybody.value = match.people.map((p) => ({ ...p, ...seen.get(p.username)! })).sort((a, b) => Number(a.status === 'none') - Number(b.status === 'none') || a.username.localeCompare(b.username))
    who.value = Object.fromEntries(match.people.map((p) => [p.username, p.status === 'team' ? p.employeeId! : p.status === 'none' ? NOBODY : undefined]))
    operations.value = match.jobs.map((j) => ({ operation: j.operation, label: ops.get(j.operation) ?? j.operation, known: j.known || wrongColumn(j.operation), guess: j.guess }))
    notGuess.value = {}
    jobs.value = Object.fromEntries(match.jobs.map((j) => [j.operation, j.known ? j.jobFunctionId ?? NOBODY : undefined]))
    plan.value = null
    await preview(true)
    step.value = 'check'
  } catch (e) {
    error.value = messageOf(e)
  } finally {
    busy.value = false
  }
}

// ---- 2. Checking it -------------------------------------------------------------------------------
interface Gone { id: string; employee: string; date: string; type: string | null; comment: string | null }
interface Plan { added: number; corrected: number; addedPeople: number; kept: number; goneCount: number; gone: Gone[]; savedBefore: number }
const plan = ref<Plan | null>(null)
const remove = ref(true)
const manyGone = computed(() => !!plan.value && plan.value.goneCount > FEW_GONE && plan.value.goneCount > plan.value.savedBefore * GONE_SHARE)

const nameOf = (id: string) => { const e = props.people.find((p) => p.id === id); return e ? `${e.last_name}, ${e.first_name}` : 'somebody' }
const answerOf = (username: string) => (who.value[username] === undefined ? '' : who.value[username] === NOBODY ? 'no' : 'yes')
const jobName = (id: string) => props.jobFunctions.find((f) => f.id === id)?.name ?? 'somewhere else'
const jobChoices = computed(() => [...props.jobFunctions].sort((a, b) => a.name.localeCompare(b.name)))
const onTeam = (username: string) => !!who.value[username] && who.value[username] !== NOBODY
const ours = computed(() => (log.value?.rows ?? []).filter((r) => onTeam(r.username)))
const asked = computed(() => everybody.value.filter((p) => p.status === 'ask'))
const ourOperations = computed(() => {
  const n = new Map<string, number>()
  for (const r of ours.value) n.set(r.operation.toLowerCase(), (n.get(r.operation.toLowerCase()) ?? 0) + 1)
  return operations.value.filter((o) => n.has(o.operation)).map((o) => ({ ...o, count: n.get(o.operation)! }))
})
/** "Locus Picking" and "Locus-Picking" in one log are one question, and one answer. */
const askedJobs = computed(() => {
  const one = new Map<string, (typeof ourOperations.value)[number]>()
  for (const o of ourOperations.value.filter((x) => !x.known)) {
    const key = squash(o.operation) || o.operation, first = one.get(key)
    one.set(key, first ? { ...first, count: first.count + o.count } : o)
  }
  return [...one.values()]
})
const answerJob = (operation: string, v: string | undefined) => {
  for (const o of operations.value) if (!o.known && (o.operation === operation || (squash(operation) && squash(o.operation) === squash(operation)))) jobs.value[o.operation] = v
}
const knownJobs = computed(() => ourOperations.value.filter((o) => o.known))

/** The unreadable rows that could be this team's. Another team's are theirs to fix. */
const skipped = computed(() => (log.value?.unread ?? []).filter((r) => !r.username || onTeam(r.username) || asked.value.some((p) => p.username === r.username)))

const summary = computed(() => {
  const p = plan.value
  if (!p || !log.value) return []
  const waiting = asked.value.filter((a) => who.value[a.username] === undefined).reduce((n, a) => n + a.count, 0)
  const lines = [
    { n: p.added, text: p.added ? `new, for ${countOf(p.addedPeople, 'person', 'people')} on ${props.team}` : `new for ${props.team}` },
    { n: p.corrected, text: 'changed in Excel since, updated here' },
    { n: p.kept, text: 'already saved, left alone' },
    { n: waiting, text: 'waiting for an answer below, skipped for now' },
    { n: ours.value.filter((r) => !jobs.value[r.operation.toLowerCase()] || jobs.value[r.operation.toLowerCase()] === NOBODY).length, text: 'with no job, kept but left out of the error rate' },
    { n: log.value.rows.length - ours.value.length - waiting + log.value.unread.length - skipped.value.length, text: `for people not on ${props.team}, skipped` },
    { n: skipped.value.length, text: 'with no username or no date that can be right, skipped' },
  ]
  return lines.filter((l, i) => i === 0 || l.n > 0)
})

const body = () => {
  const said = (all: Record<string, string | undefined>, only: (k: string) => boolean) =>
    Object.fromEntries(Object.entries(all).filter(([k, v]) => v !== undefined && only(k)).map(([k, v]) => [k, v === NOBODY ? null : v]))
  // "Not on this team" is only worth remembering where it was a question, or changed by hand.
  const worthSaying = new Set(everybody.value.filter((p) => onTeam(p.username) || p.status !== 'none').map((p) => p.username))
  const inUse = new Set(ourOperations.value.map((o) => o.operation))
  return {
    rows: ours.value.map(({ name, ...r }) => r),
    covers: coveredDays(log.value!.rows),
    people: said(who.value, (k) => worthSaying.has(k)),
    jobs: said(jobs.value, (k) => inUse.has(k)),
  }
}
let asking = 0
const preview = async (first = false) => {
  const mine = ++asking
  const p = await $fetch<Plan>('/api/performance/uploads', { method: 'POST', body: { ...body(), preview: true } })
  if (mine !== asking) return
  plan.value = p
  if (first) remove.value = !manyGone.value
}
let timer: ReturnType<typeof setTimeout> | undefined
watch([who, jobs], () => {
  if (step.value !== 'check') return
  busy.value = true
  clearTimeout(timer)
  timer = setTimeout(async () => {
    const mine = asking + 1
    try { await preview(); error.value = '' } catch (e) { plan.value = null; error.value = messageOf(e) } finally { if (mine === asking) busy.value = false }
  }, PREVIEW_PAUSE_MS)
}, { deep: true })

// ---- 3. Saving and undoing --------------------------------------------------------------------------
const saved = ref<{ id: string; added: number; corrected: number; removed: number } | null>(null)
const through = computed(() => coveredDays(log.value?.rows ?? []).at(-1)?.to ?? today)
const save = async () => {
  busy.value = true
  error.value = ''
  try {
    saved.value = await $fetch<{ id: string; added: number; corrected: number; removed: number }>('/api/performance/uploads', {
      method: 'POST', body: { ...body(), remove: remove.value, expect: { added: plan.value!.added, corrected: plan.value!.corrected, goneCount: plan.value!.goneCount } },
    })
    step.value = 'done'
    emit('changed')
  } catch (e: any) {
    error.value = messageOf(e)
    if (e?.statusCode === 409) await preview().catch(() => {})
  } finally {
    busy.value = false
  }
}

const undoing = ref('')
const undoError = ref('')
const undo = async () => {
  busy.value = true
  undoError.value = ''
  try {
    await $fetch(`/api/performance/uploads/${undoing.value}`, { method: 'DELETE' })
    undoing.value = ''
    step.value = 'file'
    emit('changed')
    await loadLast()
  } catch (e) {
    undoError.value = messageOf(e)
  } finally {
    busy.value = false
  }
}

// A file dropped beside the box would otherwise open in place of the app.
const onDrag = (e: DragEvent) => {
  if (!e.dataTransfer?.types.includes('Files')) return
  e.preventDefault()
  dragging.value = e.type === 'dragover'
  if (e.type === 'drop') readFile(e.dataTransfer.files[0])
}
const DRAG_EVENTS = ['dragover', 'dragleave', 'drop'] as const
onMounted(() => { loadLast(); DRAG_EVENTS.forEach((t) => window.addEventListener(t, onDrag)) })
onBeforeUnmount(() => { clearTimeout(timer); DRAG_EVENTS.forEach((t) => window.removeEventListener(t, onDrag)) })
</script>
