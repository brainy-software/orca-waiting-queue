import { assert, test } from 'orca/testing'
import { extractEnvironments, extractTerminals, extractWaiting, formatQuestion } from './parse'

const QUESTION = 'Do you want to reconcile the four open items now?'

const agent = (over: Record<string, unknown> = {}) => ({
  paneKey: 'tab1:leaf1',
  state: 'waiting',
  toolName: 'AskUserQuestion',
  toolInput: QUESTION,
  conversationName: 'Review',
  stateStartedAt: 1798414395032,
  updatedAt: 1798414395163,
  parentPaneKey: null,
  activity: { title: 'Review' },
  ...over
})

const ps = (agents: unknown[], over: Record<string, unknown> = {}) => ({
  ok: true,
  result: { worktrees: [{ repo: 'Accounting', displayName: 'main', path: '/work/proj', agents, ...over }] }
})

test('extracts a waiting agent with project, session, time and question', () => {
  assert.deepEqual(extractWaiting('remote-mac', 'remote-mac', ps([agent()])), [
    {
      key: 'remote-mac:tab1:leaf1',
      environment: 'remote-mac',
      machine: 'remote-mac',
      paneKey: 'tab1:leaf1',
      project: 'Accounting',
      session: 'Review',
      since: 1798414395032,
      question: QUESTION
    }
  ])
})

test('the local machine has a null environment and a local key', () => {
  const [item] = extractWaiting(null, 'この Mac', ps([agent()]))
  assert.equal(item.environment, null)
  assert.equal(item.key, 'local:tab1:leaf1')
  assert.equal(item.machine, 'この Mac')
})

test('a blocked agent is listed too, and working or done agents are not', () => {
  const agents = [
    agent({ paneKey: 'a:1', state: 'blocked' }),
    agent({ paneKey: 'a:2', state: 'working' }),
    agent({ paneKey: 'a:3', state: 'done' })
  ]
  assert.deepEqual(extractWaiting(null, 'M', ps(agents)).map((i) => i.paneKey), ['a:1'])
})

test('a sub-agent that waits is listed too', () => {
  const sub = agent({ paneKey: 'a:9', parentPaneKey: 'a:1' })
  assert.equal(extractWaiting(null, 'M', ps([sub])).length, 1)
})

test('agents without a paneKey are ignored and several worktrees are read', () => {
  const json = {
    ok: true,
    result: {
      worktrees: [
        { repo: 'A', displayName: 'main', agents: [agent({ paneKey: '' }), agent({ paneKey: 'x:1' })] },
        { repo: 'B', displayName: 'main', agents: [agent({ paneKey: 'y:1' })] },
        { repo: 'C', displayName: 'main' }
      ]
    }
  }
  assert.deepEqual(extractWaiting(null, 'M', json).map((i) => [i.project, i.paneKey]), [['A', 'x:1'], ['B', 'y:1']])
})

test('the session name falls back to the activity title, then the worktree name', () => {
  const noConversation = agent({ conversationName: null, activity: { title: '活動' } })
  assert.equal(extractWaiting(null, 'M', ps([noConversation]))[0].session, '活動')
  const nothing = agent({ conversationName: null, activity: {} })
  assert.equal(extractWaiting(null, 'M', ps([nothing]))[0].session, 'main')
})

test('the project falls back to the worktree name', () => {
  assert.equal(extractWaiting(null, 'M', ps([agent()], { repo: null }))[0].project, 'main')
})

test('the time falls back to updatedAt, then zero', () => {
  assert.equal(extractWaiting(null, 'M', ps([agent({ stateStartedAt: undefined })]))[0].since, 1798414395163)
  assert.equal(extractWaiting(null, 'M', ps([agent({ stateStartedAt: undefined, updatedAt: undefined })]))[0].since, 0)
})

test('an unexpected output is an error, not an empty list', () => {
  assert.throws(() => extractWaiting(null, 'M', { ok: false, error: { code: 'x' } }))
  assert.throws(() => extractWaiting(null, 'M', { ok: true, result: {} }))
  assert.throws(() => extractWaiting(null, 'M', null))
  assert.throws(() => extractWaiting(null, 'M', 'text'))
})

test('formatQuestion keeps only the first non-empty line', () => {
  assert.equal(formatQuestion('AskUserQuestion', '\n  最初の行  \n2行目'), '最初の行')
})

test('formatQuestion prefixes the tool name except for AskUserQuestion', () => {
  assert.equal(formatQuestion('Bash', 'rm -rf node_modules\nremove'), 'Bash: rm -rf node_modules')
  assert.equal(formatQuestion('AskUserQuestion', 'どちらにしますか？'), 'どちらにしますか？')
  assert.equal(formatQuestion('', '内容'), '内容')
  assert.equal(formatQuestion(null, '内容'), '内容')
})

test('formatQuestion is empty when there is no input', () => {
  assert.equal(formatQuestion('Bash', ''), '')
  assert.equal(formatQuestion('Bash', '  \n '), '')
  assert.equal(formatQuestion('Bash', null), '')
  assert.equal(formatQuestion('Bash', { command: 'ls' }), '')
})

test('formatQuestion cuts to 120 characters by code point without splitting a surrogate pair', () => {
  const long = '😀'.repeat(200)
  const out = formatQuestion('AskUserQuestion', long)
  assert.equal(out, '😀'.repeat(119) + '…')
  assert.equal(Array.from(out).length, 120)
  assert.equal(formatQuestion('AskUserQuestion', 'あ'.repeat(120)), 'あ'.repeat(120))
})

test('extractEnvironments reads the names', () => {
  const json = { ok: true, result: { environments: [{ id: 'e1', name: 'remote-mac' }, { id: 'e2', name: 'other' }] } }
  assert.deepEqual(extractEnvironments(json), ['remote-mac', 'other'])
  assert.deepEqual(extractEnvironments({ ok: true, result: { environments: [] } }), [])
})

test('extractEnvironments rejects an unexpected output', () => {
  assert.throws(() => extractEnvironments({ ok: false }))
  assert.throws(() => extractEnvironments({ ok: true, result: {} }))
})

test('extractTerminals builds the pane key from the tab id and the leaf id', () => {
  const json = {
    ok: true,
    result: {
      terminals: [
        { handle: 'term_1', tabId: 'tab1', leafId: 'leaf1', title: 'x' },
        { handle: 'term_2', tabId: 'tab2' },
        { tabId: 'tab3', leafId: 'leaf3' }
      ]
    }
  }
  assert.deepEqual(extractTerminals(json), [{ handle: 'term_1', paneKey: 'tab1:leaf1' }])
})

test('extractTerminals rejects an unexpected output', () => {
  assert.throws(() => extractTerminals({ ok: true, result: {} }))
})
