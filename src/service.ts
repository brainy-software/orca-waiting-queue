// The worker: reads Orca's CLI at a fixed interval and keeps the list, the panel and the status bar in step.
// The list is rebuilt from the CLI output on every read. Events are not used; storage only remembers the language.
import type { OrcaWorkerApi } from 'orca/worker'
import type { Run } from './cli'
import { pickLocale, problemText, t, type Locale } from './i18n'
import { ordered, type Problem, type WaitingItem } from './list'
import { extractEnvironments, extractTerminals, extractWaiting } from './parse'

const STATUS_BAR_ID = 'waiting-count'
const POLL_MS = 5_000
const ENVIRONMENTS_MS = 60_000

export type Schedule = (task: () => Promise<void>, ms: number) => { stop(): void }

export type ServiceOptions = {
  /** Runs the CLI. null means the CLI was not found. */
  run: Run | null
  /** Replaced in tests. Defaults to setInterval. */
  schedule?: Schedule
  /** Replaced in tests. Defaults to Date.now. */
  now?: () => number
  /** Replaced in tests. The first guess of the language, before the panel says which one Orca uses. */
  systemLocale?: string
}

export type Service = { stop(): void }

const defaultSchedule: Schedule = (task, ms) => {
  const id = setInterval(() => void task(), ms)
  return { stop: () => clearInterval(id) }
}

type Target = { environment: string | null; args: string[] }

/** Whether the output of `terminal switch --json` says Orca switched the screen. */
function switched(answer: unknown): boolean {
  if (typeof answer !== 'object' || answer === null) return false
  const result = (answer as { result?: unknown }).result
  if (typeof result !== 'object' || result === null) return false
  const focus = (result as { focus?: unknown }).focus
  return typeof focus === 'object' && focus !== null && (focus as { navigated?: unknown }).navigated === true
}

export function start(orca: OrcaWorkerApi, options: ServiceOptions): Service {
  const { run } = options
  const schedule = options.schedule ?? defaultSchedule
  const now = options.now ?? Date.now
  // The worker cannot read Orca's language setting; the OS language is only the first guess.
  let locale: Locale = pickLocale(options.systemLocale ?? Intl.DateTimeFormat().resolvedOptions().locale)

  let environments: string[] = []
  let environmentsAt = Number.NEGATIVE_INFINITY
  /** The last rows read from each target. A target that could not be read keeps its previous rows. */
  const byTarget = new Map<string, WaitingItem[]>()
  /** Read targets whose last read failed (target id -> environment, null for this machine) */
  const failed = new Map<string, string | null>()
  let current: { items: WaitingItem[]; problems: Problem[] } = { items: [], problems: [] }
  let lastPublished = ''
  let polling = false

  const publish = async (): Promise<void> => {
    const json = JSON.stringify({ current, locale })
    if (json === lastPublished) return
    orca.panels.post('waiting.changed', current)
    const count = current.items.length
    await orca.host.call('statusBar.update', {
      id: STATUS_BAR_ID,
      text: t(locale, 'statusText', { count }),
      tone: count > 0 ? 'warning' : 'neutral',
      tooltip:
        current.problems.length > 0
          ? current.problems.map((problem) => problemText(locale, problem)).join(', ')
          : t(locale, 'statusTooltip'),
      visible: true
    })
    // Remember it only after it reached the status bar; if it failed, the next read sends it again.
    lastPublished = json
  }

  /** A publish failure is only logged and the read goes on; the next read sends it again. */
  const safePublish = async (): Promise<void> => {
    try {
      await publish()
    } catch (error) {
      orca.log(`publish failed: ${String(error)}`)
    }
  }

  const refreshEnvironments = async (cli: Run): Promise<void> => {
    if (now() - environmentsAt < ENVIRONMENTS_MS) return
    try {
      environments = extractEnvironments(JSON.parse(await cli(['environment', 'list', '--json'])))
      environmentsAt = now()
    } catch (error) {
      // If it cannot be read, keep the previous list and try again on the next read.
      orca.log(`environment list failed: ${String(error)}`)
    }
  }

  const poll = async (): Promise<void> => {
    if (polling) return
    polling = true
    try {
      if (run === null) {
        current = { items: [], problems: [{ kind: 'no-cli' }] }
        await safePublish()
        return
      }
      await refreshEnvironments(run)
      const targets: Target[] = [
        { environment: null, args: ['worktree', 'ps', '--json'] },
        ...environments.map((name) => ({ environment: name, args: ['worktree', 'ps', '--environment', name, '--json'] }))
      ]
      const known = new Set<string>()
      // Publish as each target is read, so one that does not answer cannot delay the others.
      const rebuild = (): void => {
        current = {
          items: ordered([...byTarget.values()].flat()),
          problems: [...failed.values()].map((environment) => ({ kind: 'unreachable' as const, environment }))
        }
      }
      for (const target of targets) {
        const id = target.environment ?? 'local'
        known.add(id)
        try {
          byTarget.set(id, extractWaiting(target.environment, target.environment ?? '', JSON.parse(await run(target.args))))
          failed.delete(id)
        } catch (error) {
          orca.log(`${id}: ${String(error)}`)
          failed.set(id, target.environment)
        }
        rebuild()
        await safePublish()
      }
      for (const id of [...byTarget.keys()]) if (!known.has(id)) byTarget.delete(id)
      for (const id of [...failed.keys()]) if (!known.has(id)) failed.delete(id)
      rebuild()
      await safePublish()
    } finally {
      polling = false
    }
  }

  /** The language the panel last told us, if it was saved. It wins over the OS guess. */
  const loadLocale = async (): Promise<void> => {
    try {
      const stored = await orca.storage.get('locale')
      if (stored === 'en' || stored === 'ja') locale = stored
    } catch (error) {
      orca.log(`reading the saved language failed: ${String(error)}`)
    }
  }

  const ready: Promise<void> = loadLocale()
    .then(poll)
    .catch((error) => orca.log(`first read failed: ${String(error)}`))
  const timer = schedule(async () => {
    try {
      await poll()
    } catch (error) {
      orca.log(`read failed: ${String(error)}`)
    }
  }, POLL_MS)

  orca.panels.handle('locale.set', async ({ locale: tag }) => {
    await ready
    const next = pickLocale(tag)
    if (next !== locale) {
      locale = next
      try {
        await orca.storage.set('locale', next)
      } catch (error) {
        orca.log(`saving the language failed: ${String(error)}`)
      }
      await safePublish()
    }
    return { locale }
  })

  orca.panels.handle('waiting.list', async () => {
    await ready
    return current
  })

  orca.panels.handle('waiting.open', async ({ key }) => {
    await ready
    const item = current.items.find((i) => i.key === key)
    if (!item) return { focused: false, reason: 'gone' as const }
    // A row of another machine cannot be opened from this window (the CLI reports success, but this screen does not switch).
    if (item.environment !== null) return { focused: false, reason: 'remote' as const }
    if (run === null) return { focused: false, reason: 'failed' as const }
    try {
      const terminals = extractTerminals(JSON.parse(await run(['terminal', 'list', '--json'])))
      const handle = terminals.find((t) => t.paneKey === item.paneKey)?.handle
      if (!handle) return { focused: false, reason: 'gone' as const }
      const answer: unknown = JSON.parse(await run(['terminal', 'switch', '--terminal', handle, '--json']))
      return switched(answer) ? { focused: true } : { focused: false, reason: 'failed' as const }
    } catch (error) {
      orca.log(`waiting.open failed: ${String(error)}`)
      return { focused: false, reason: 'failed' as const }
    }
  })

  return { stop: () => timer.stop() }
}
