import { assert, hostError, mockHost, mountWorker, test } from 'orca/testing'
import type { OrcaWorkerApi } from 'orca/worker'
import type { Run } from './cli'
import { start, type Schedule } from './service'

const QUESTION = 'Do you want to reconcile the four open items now?'

const agent = (over: Record<string, unknown> = {}) => ({
  paneKey: 'tab1:leaf1',
  state: 'waiting',
  toolName: 'AskUserQuestion',
  toolInput: QUESTION,
  conversationName: 'Review',
  stateStartedAt: 5000,
  parentPaneKey: null,
  ...over
})

const ps = (...agents: unknown[]) =>
  JSON.stringify({ ok: true, result: { worktrees: [{ repo: 'Accounting', displayName: 'main', agents }] } })

const envs = (...names: string[]) =>
  JSON.stringify({ ok: true, result: { environments: names.map((name) => ({ id: name, name })) } })

const LOCAL_PS = 'worktree ps --json'
const REMOTE_PS = 'worktree ps --environment remote-mac --json'
const ENV_LIST = 'environment list --json'

type Script = Record<string, string | (() => string | Promise<string>)>

/** CLI の代わり。引数をつなげた文字列で、返す出力を引く。登録の無い呼び出しは失敗する。 */
function fakeRun(script: Script) {
  const calls: string[] = []
  const run: Run = async (args) => {
    const key = args.join(' ')
    calls.push(key)
    const answer = script[key]
    if (answer === undefined) throw new Error(`no script for: ${key}`)
    return typeof answer === 'function' ? answer() : answer
  }
  return { run, calls }
}

/** 手で進めるタイマー。 */
function manualSchedule() {
  let task: (() => Promise<void>) | null = null
  const schedule: Schedule = (t) => {
    task = t
    return { stop() {} }
  }
  return { schedule, tick: () => (task ? task() : Promise.resolve()) }
}

type Booted = Awaited<ReturnType<typeof boot>>

async function boot(
  run: Run | null,
  timer = manualSchedule(),
  now: () => number = () => 0,
  statusBarWorks = true,
  systemLocale = 'en-US',
  storage: Record<string, string> = {}
) {
  // statusBarWorks が false のあいだ、statusBar.update は失敗する（host.respond で成功に切り替えられる）
  const host = mockHost({
    results: { 'statusBar.update': statusBarWorks ? { ok: true } : hostError('unavailable', 'the status bar is down') },
    storage
  })
  const worker = await mountWorker(
    { default: (orca: OrcaWorkerApi) => void start(orca, { run, schedule: timer.schedule, now, systemLocale }) },
    { host }
  )
  return { host, worker, timer }
}

const listed = (b: Booted) => b.worker.request('waiting.list')

const last = <T>(values: readonly T[]): T | undefined => values[values.length - 1]

const bar = (b: Booted) => last(b.host.callsOf('statusBar.update')) as { text: string; tone: string }

test('right after start the list is empty and the status bar shows zero', async () => {
  const b = await boot(fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: ps() }).run)
  assert.deepEqual(await listed(b), { items: [], problems: [] })
  assert.equal(bar(b).text, 'Waiting 0')
  assert.equal(bar(b).tone, 'neutral')
  await b.worker.deactivate()
})

test('a waiting local session is listed and the status bar counts it', async () => {
  const b = await boot(fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: ps(agent()) }).run)
  const { items, problems } = await listed(b)
  assert.deepEqual(problems, [])
  assert.deepEqual(items, [
    {
      key: 'local:tab1:leaf1',
      environment: null,
      machine: '',
      paneKey: 'tab1:leaf1',
      project: 'Accounting',
      session: 'Review',
      since: 5000,
      question: QUESTION
    }
  ])
  assert.equal(bar(b).text, 'Waiting 1')
  assert.equal(bar(b).tone, 'warning')
  assert.deepEqual(last(b.worker.posts), { event: 'waiting.changed', payload: { items, problems: [] } })
  await b.worker.deactivate()
})

test('a waiting session of another machine is listed with that machine name', async () => {
  const { run } = fakeRun({
    [ENV_LIST]: envs('remote-mac'),
    [LOCAL_PS]: ps(),
    [REMOTE_PS]: ps(agent({ paneKey: 'tab9:leaf9' }))
  })
  const b = await boot(run)
  const { items } = await listed(b)
  assert.equal(items.length, 1)
  assert.equal(items[0].machine, 'remote-mac')
  assert.equal(items[0].environment, 'remote-mac')
  assert.equal(items[0].key, 'remote-mac:tab9:leaf9')
  await b.worker.deactivate()
})

test('a session that goes back to work leaves the list on the next read', async () => {
  let state = 'waiting'
  const { run } = fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: () => ps(agent({ state })) })
  const b = await boot(run)
  assert.equal((await listed(b)).items.length, 1)
  state = 'working'
  await b.timer.tick()
  assert.deepEqual((await listed(b)).items, [])
  assert.equal(bar(b).text, 'Waiting 0')
  await b.worker.deactivate()
})

test('an unreachable environment keeps its previous rows and reports a problem, then recovers', async () => {
  let remote: string | Error = ps(agent({ paneKey: 'tab9:leaf9' }))
  const { run } = fakeRun({
    [ENV_LIST]: envs('remote-mac'),
    [LOCAL_PS]: ps(),
    [REMOTE_PS]: () => {
      if (remote instanceof Error) throw remote
      return remote
    }
  })
  const b = await boot(run)
  assert.equal((await listed(b)).items.length, 1)

  remote = new Error('connection refused')
  await b.timer.tick()
  let now = await listed(b)
  assert.equal(now.items.length, 1)
  assert.deepEqual(now.problems, [{ kind: 'unreachable', environment: 'remote-mac' }])
  assert.equal(bar(b).text, 'Waiting 1')

  remote = ps()
  await b.timer.tick()
  now = await listed(b)
  assert.deepEqual(now, { items: [], problems: [] })
  await b.worker.deactivate()
})

test('an unexpected CLI output is a failure of that machine, not a crash', async () => {
  const { run } = fakeRun({
    [ENV_LIST]: envs('remote-mac'),
    [LOCAL_PS]: ps(agent()),
    [REMOTE_PS]: JSON.stringify({ ok: false, error: { code: 'bad' } })
  })
  const b = await boot(run)
  const { items, problems } = await listed(b)
  assert.equal(items.length, 1)
  assert.deepEqual(problems, [{ kind: 'unreachable', environment: 'remote-mac' }])
  await b.worker.deactivate()
})

test('a broken JSON output is a failure of that machine', async () => {
  const { run } = fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: 'not json at all' })
  const b = await boot(run)
  assert.deepEqual(await listed(b), { items: [], problems: [{ kind: 'unreachable', environment: null }] })
  await b.worker.deactivate()
})

test('when the environment list cannot be read the local machine is still read', async () => {
  const { run } = fakeRun({ [LOCAL_PS]: ps(agent()) })
  const b = await boot(run)
  const { items, problems } = await listed(b)
  assert.equal(items.length, 1)
  assert.deepEqual(problems, [])
  await b.worker.deactivate()
})

test('environments are read again after a minute and a removed environment loses its rows', async () => {
  let clock = 0
  let environments = envs('remote-mac')
  const { run, calls } = fakeRun({
    [ENV_LIST]: () => environments,
    [LOCAL_PS]: ps(),
    [REMOTE_PS]: ps(agent({ paneKey: 'tab9:leaf9' }))
  })
  const b = await boot(run, manualSchedule(), () => clock)
  assert.equal((await listed(b)).items.length, 1)

  clock = 30_000
  await b.timer.tick()
  assert.equal(calls.filter((c) => c === ENV_LIST).length, 1)

  environments = envs()
  clock = 61_000
  await b.timer.tick()
  assert.equal(calls.filter((c) => c === ENV_LIST).length, 2)
  assert.deepEqual((await listed(b)).items, [])
  await b.worker.deactivate()
})

test('an unchanged result is not posted again', async () => {
  const { run } = fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: ps(agent()) })
  const b = await boot(run)
  await listed(b)
  const posted = b.worker.posts.length
  const updates = b.host.callsOf('statusBar.update').length
  await b.timer.tick()
  await b.timer.tick()
  assert.equal(b.worker.posts.length, posted)
  assert.equal(b.host.callsOf('statusBar.update').length, updates)
  await b.worker.deactivate()
})

test('a read that is still running blocks the next one', async () => {
  let release!: () => void
  const held = new Promise<string>((resolve) => {
    release = () => resolve(ps())
  })
  let first = true
  const { run, calls } = fakeRun({
    [ENV_LIST]: envs(),
    [LOCAL_PS]: () => {
      if (first) {
        first = false
        return ps()
      }
      return held
    }
  })
  const b = await boot(run)
  await listed(b) // 起動時の最初の読み取りが終わるのを待つ
  const slow = b.timer.tick()
  await b.timer.tick()
  assert.equal(calls.filter((c) => c === LOCAL_PS).length, 2)
  release()
  await slow
  assert.equal(calls.filter((c) => c === LOCAL_PS).length, 2)
  await b.worker.deactivate()
})

test('without the Orca CLI the panel is told and nothing crashes', async () => {
  const b = await boot(null)
  const { items, problems } = await listed(b)
  assert.deepEqual(items, [])
  assert.deepEqual(problems, [{ kind: 'no-cli' }])
  assert.equal(bar(b).text, 'Waiting 0')
  await b.timer.tick()
  assert.equal((await listed(b)).problems.length, 1)
  await b.worker.deactivate()
})

test('two sessions are listed oldest first', async () => {
  const { run } = fakeRun({
    [ENV_LIST]: envs(),
    [LOCAL_PS]: ps(agent({ paneKey: 'b:1', stateStartedAt: 9000 }), agent({ paneKey: 'a:1', stateStartedAt: 1000 }))
  })
  const b = await boot(run)
  assert.deepEqual((await listed(b)).items.map((i) => i.paneKey), ['a:1', 'b:1'])
  await b.worker.deactivate()
})

const TERMINALS = JSON.stringify({
  ok: true,
  result: { terminals: [{ handle: 'term_abc', tabId: 'tab1', leafId: 'leaf1' }, { handle: 'term_other', tabId: 'tab2', leafId: 'leaf2' }] }
})
const SWITCHED = JSON.stringify({ ok: true, result: { focus: { handle: 'term_abc', navigated: true } } })
const NOT_SWITCHED = JSON.stringify({ ok: true, result: { focus: { handle: 'term_abc', navigated: false } } })

const open = (b: Booted, key: string) => b.worker.request('waiting.open', { key })

test('opening a local row switches to its terminal', async () => {
  const { run, calls } = fakeRun({
    [ENV_LIST]: envs(),
    [LOCAL_PS]: ps(agent()),
    'terminal list --json': TERMINALS,
    'terminal switch --terminal term_abc --json': SWITCHED
  })
  const b = await boot(run)
  assert.deepEqual(await open(b, 'local:tab1:leaf1'), { focused: true })
  assert.ok(calls.includes('terminal switch --terminal term_abc --json'))
  await b.worker.deactivate()
})

test('opening a row of another machine does not call the CLI', async () => {
  const { run, calls } = fakeRun({
    [ENV_LIST]: envs('remote-mac'),
    [LOCAL_PS]: ps(),
    [REMOTE_PS]: ps(agent({ paneKey: 'tab9:leaf9' }))
  })
  const b = await boot(run)
  await listed(b) // 起動時の最初の読み取りが終わるのを待つ
  const before = calls.length
  assert.deepEqual(await open(b, 'remote-mac:tab9:leaf9'), { focused: false, reason: 'remote' })
  assert.equal(calls.length, before)
  await b.worker.deactivate()
})

test('opening an unknown row says it is gone', async () => {
  const b = await boot(fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: ps() }).run)
  assert.deepEqual(await open(b, 'local:nope'), { focused: false, reason: 'gone' })
  await b.worker.deactivate()
})

test('a terminal that was closed since the last read is reported as gone', async () => {
  const noTerminals = JSON.stringify({ ok: true, result: { terminals: [] } })
  const { run } = fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: ps(agent()), 'terminal list --json': noTerminals })
  const b = await boot(run)
  assert.deepEqual(await open(b, 'local:tab1:leaf1'), { focused: false, reason: 'gone' })
  await b.worker.deactivate()
})

test('a switch that Orca did not perform is a failure and the row stays', async () => {
  const { run } = fakeRun({
    [ENV_LIST]: envs(),
    [LOCAL_PS]: ps(agent()),
    'terminal list --json': TERMINALS,
    'terminal switch --terminal term_abc --json': NOT_SWITCHED
  })
  const b = await boot(run)
  assert.deepEqual(await open(b, 'local:tab1:leaf1'), { focused: false, reason: 'failed' })
  assert.equal((await listed(b)).items.length, 1)
  await b.worker.deactivate()
})

test('a failing CLI call while opening is a failure, not a crash', async () => {
  // terminal list の登録が無い fakeRun は、その呼び出しを失敗させる
  const { run } = fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: ps(agent()) })
  const b = await boot(run)
  assert.deepEqual(await open(b, 'local:tab1:leaf1'), { focused: false, reason: 'failed' })
  await b.worker.deactivate()
})

test('opening a row when there is no Orca CLI reports gone', async () => {
  const b = await boot(null)
  assert.deepEqual(await open(b, 'local:tab1:leaf1'), { focused: false, reason: 'gone' })
  await b.worker.deactivate()
})

/** 条件が成り立つまで、イベントループを回して待つ（固定時間の sleep ではない）。 */
async function until(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !condition(); i++) await new Promise<void>((resolve) => setTimeout(resolve, 0))
  assert.ok(condition(), 'the condition was never reached')
}

test('a status bar update that failed once is retried on the next read', async () => {
  const { run } = fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: ps(agent()) })
  const b = await boot(run, manualSchedule(), () => 0, false)
  assert.equal((await listed(b)).items.length, 1)
  const failedAttempts = b.host.callsOf('statusBar.update').length
  assert.ok(failedAttempts >= 1, 'the status bar was never tried')

  b.host.respond('statusBar.update', { ok: true })
  await b.timer.tick()
  const afterRetry = b.host.callsOf('statusBar.update').length
  assert.ok(afterRetry > failedAttempts, 'the status bar was not updated again after the failure')

  await b.timer.tick()
  assert.equal(b.host.callsOf('statusBar.update').length, afterRetry) // 届いたあとは、変化が無ければ送らない
  await b.worker.deactivate()
})

test('a machine that does not answer does not delay the others', async () => {
  let release!: () => void
  const held = new Promise<string>((resolve) => {
    release = () => resolve(ps())
  })
  let local = ps()
  let remote: string | Promise<string> = ps()
  const { run } = fakeRun({
    [ENV_LIST]: envs('remote-mac'),
    [LOCAL_PS]: () => local,
    [REMOTE_PS]: () => remote
  })
  const b = await boot(run)
  await listed(b)

  local = ps(agent())
  remote = held
  const slow = b.timer.tick()
  const items = () => (last(b.worker.posts)?.payload as { items: unknown[] } | undefined)?.items ?? []
  await until(() => items().length === 1)
  assert.equal(bar(b).text, 'Waiting 1')

  release()
  await slow
  assert.equal(items().length, 1)
  await b.worker.deactivate()
})

test('the status bar follows the system language until the panel tells another', async () => {
  const { run } = fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: ps(agent()) })
  const b = await boot(run, manualSchedule(), () => 0, true, 'ja-JP')
  await listed(b)
  assert.equal(bar(b).text, '質問待ち 1')
  await b.worker.deactivate()
})

test('the status bar tooltip words a problem in the current language', async () => {
  const b = await boot(null)
  await listed(b)
  const tooltip = (last(b.host.callsOf('statusBar.update')) as { tooltip: string }).tooltip
  assert.ok(tooltip.includes('ORCA_CLI'))
  assert.ok(!/[ぁ-んァ-ン一-龥]/.test(tooltip))
  await b.worker.deactivate()
})

test('locale.set switches the status bar to that language and remembers it', async () => {
  const { run } = fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: ps(agent()) })
  const b = await boot(run)
  await listed(b)
  assert.equal(bar(b).text, 'Waiting 1')

  assert.deepEqual(await b.worker.request('locale.set', { locale: 'ja-JP' }), { locale: 'ja' })
  assert.equal(bar(b).text, '質問待ち 1')
  assert.equal(b.host.data().storage.locale, 'ja')

  assert.deepEqual(await b.worker.request('locale.set', { locale: 'en-GB' }), { locale: 'en' })
  assert.equal(bar(b).text, 'Waiting 1')
  assert.equal(b.host.data().storage.locale, 'en')
  await b.worker.deactivate()
})

test('locale.set with the same language does not send the status bar again', async () => {
  const b = await boot(fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: ps() }).run)
  await listed(b)
  const calls = b.host.callsOf('statusBar.update').length
  await b.worker.request('locale.set', { locale: 'en-US' })
  assert.equal(b.host.callsOf('statusBar.update').length, calls)
  await b.worker.deactivate()
})

test('a remembered language wins over the system language at start', async () => {
  const { run } = fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: ps(agent()) })
  const b = await boot(run, manualSchedule(), () => 0, true, 'en-US', { locale: 'ja' })
  await listed(b)
  assert.equal(bar(b).text, '質問待ち 1')
  await b.worker.deactivate()
})

test('a damaged remembered language is ignored', async () => {
  const { run } = fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: ps(agent()) })
  const b = await boot(run, manualSchedule(), () => 0, true, 'en-US', { locale: 'klingon' })
  await listed(b)
  assert.equal(bar(b).text, 'Waiting 1')
  await b.worker.deactivate()
})

test('locale.set with a strange value falls back to English', async () => {
  const b = await boot(fakeRun({ [ENV_LIST]: envs(), [LOCAL_PS]: ps() }).run, manualSchedule(), () => 0, true, 'ja-JP')
  await listed(b)
  assert.deepEqual(await b.worker.request('locale.set', { locale: '' }), { locale: 'en' })
  await b.worker.deactivate()
})
