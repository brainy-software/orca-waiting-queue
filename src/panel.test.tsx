import { assert, hostError, mockHost, mount, test } from 'orca/testing'
import type { Problem, WaitingItem } from './list'
import * as panel from './panel'

const LOCAL: WaitingItem = {
  key: 'local:t1:l1', environment: null, machine: '', paneKey: 't1:l1',
  project: 'ProjA', session: 'Review', since: 1000, question: 'Do you want to proceed?'
}
const REMOTE: WaitingItem = {
  key: 'remote-mac:t2:l2', environment: 'remote-mac', machine: 'remote-mac', paneKey: 't2:l2',
  project: 'ProjB', session: 'Billing', since: 2000, question: ''
}

/** 描かれた木を文字列にして、中身（質問・案内文）が出ているかを調べる。 */
const drawn = (view: Awaited<ReturnType<typeof mount>>): string => JSON.stringify(view.tree())

type Open = (key: string) => { focused: boolean; reason?: 'remote' | 'gone' | 'failed' }

function hostFor(items: WaitingItem[], problems: Problem[], open: Open = () => ({ focused: true })) {
  return mockHost({
    requests: {
      'waiting.list': () => ({ items, problems }),
      'waiting.open': ({ key }) => open(key)
    }
  })
}

test('shows each waiting session with its project, session, machine and question', async () => {
  const view = await mount(panel, { host: hostFor([LOCAL, REMOTE], []) })
  assert.ok(view.summary().includes('Heading "Waiting for you (2)"'))
  assert.equal(view.findAll({ type: 'ListItem' }).length, 2)
  assert.ok(view.find({ type: 'ListItem', label: /ProjA \/ Review/ }))
  assert.ok(view.find({ type: 'ListItem', label: /ProjB \/ Billing/ }))
  assert.ok(drawn(view).includes('Do you want to proceed?'))
  assert.ok(drawn(view).includes('remote-mac'))
  assert.ok(drawn(view).includes('This Mac'))
  assert.equal(view.find({ type: 'Callout' }), null)
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('shows an empty state when nothing is waiting', async () => {
  const view = await mount(panel, { host: hostFor([], []) })
  assert.ok(view.summary().includes('Heading "Waiting for you (0)"'))
  assert.ok(view.find({ type: 'EmptyState' }))
  assert.equal(view.findAll({ type: 'ListItem' }).length, 0)
  await view.unmount()
})

test('shows every problem as a notice', async () => {
  const view = await mount(panel, { host: hostFor([LOCAL], [{ kind: 'unreachable', environment: 'remote-mac' }, { kind: 'unreachable', environment: null }]) })
  assert.equal(view.findAll({ type: 'Callout' }).length, 2)
  assert.ok(drawn(view).includes('Cannot reach remote-mac'))
  assert.equal(view.findAll({ type: 'ListItem' }).length, 1)
  await view.unmount()
})

test('pressing a local row asks the worker to open it', async () => {
  const opened: string[] = []
  const view = await mount(panel, {
    host: hostFor([LOCAL, REMOTE], [], (key) => {
      opened.push(key)
      return { focused: true }
    })
  })
  await view.press({ type: 'ListItem', label: /ProjA/ })
  assert.deepEqual(opened, ['local:t1:l1'])
  assert.equal(view.find({ type: 'Callout' }), null)
  await view.unmount()
})

test('pressing a row of another machine tells where to open it', async () => {
  const view = await mount(panel, { host: hostFor([LOCAL, REMOTE], [], () => ({ focused: false, reason: 'remote' })) })
  await view.press({ type: 'ListItem', label: /ProjB/ })
  assert.ok(view.find({ type: 'Callout' }))
  const out = drawn(view)
  assert.ok(out.includes('Sessions on remote-mac cannot be opened from this window'))
  assert.ok(out.includes('ProjB / Billing'))
  await view.unmount()
})

test('says so when the session is no longer waiting', async () => {
  const view = await mount(panel, { host: hostFor([LOCAL], [], () => ({ focused: false, reason: 'gone' })) })
  await view.press({ type: 'ListItem', label: /ProjA/ })
  assert.ok(drawn(view).includes('no longer waiting'))
  await view.unmount()
})

test('says so when the worker could not switch', async () => {
  const view = await mount(panel, { host: hostFor([LOCAL], [], () => ({ focused: false, reason: 'failed' })) })
  await view.press({ type: 'ListItem', label: /ProjA/ })
  assert.ok(drawn(view).includes('Could not switch to that session'))
  await view.unmount()
})

test('says so when the worker cannot be reached', async () => {
  const host = mockHost({
    requests: {
      'waiting.list': () => ({ items: [LOCAL], problems: [] }),
      'waiting.open': () => {
        throw hostError('unavailable', 'no worker')
      }
    }
  })
  const view = await mount(panel, { host })
  await view.press({ type: 'ListItem', label: /ProjA/ })
  assert.ok(drawn(view).includes('Could not switch to that session'))
  await view.unmount()
})

test('the move notice goes away after a successful move', async () => {
  let focused = false
  const view = await mount(panel, {
    host: hostFor([LOCAL], [], () => (focused ? { focused: true } : { focused: false, reason: 'failed' }))
  })
  await view.press({ type: 'ListItem', label: /ProjA/ })
  assert.ok(view.find({ type: 'Callout' }))
  focused = true
  await view.press({ type: 'ListItem', label: /ProjA/ })
  assert.equal(view.find({ type: 'Callout' }), null)
  await view.unmount()
})

test('follows the list and the problems the worker posts', async () => {
  const view = await mount(panel, { host: hostFor([LOCAL, REMOTE], []) })
  await view.post('waiting.changed', { items: [LOCAL], problems: [{ kind: 'unreachable', environment: 'remote-mac' }] })
  assert.ok(view.summary().includes('Heading "Waiting for you (1)"'))
  assert.ok(drawn(view).includes('Cannot reach remote-mac'))
  await view.post('waiting.changed', { items: [], problems: [] })
  assert.ok(view.find({ type: 'EmptyState' }))
  assert.equal(view.find({ type: 'Callout' }), null)
  await view.unmount()
})

test('shows Japanese when Orca is set to Japanese', async () => {
  const view = await mount(panel, {
    host: hostFor([LOCAL, REMOTE], [{ kind: 'unreachable', environment: 'remote-mac' }], () => ({ focused: false, reason: 'remote' })),
    locale: 'ja-JP'
  })
  assert.ok(view.summary().includes('Heading "質問待ち（2件）"'))
  const before = drawn(view)
  assert.ok(before.includes('この Mac'))
  assert.ok(before.includes('remote-mac に接続できません'))
  await view.press({ type: 'ListItem', label: /ProjB/ })
  assert.ok(drawn(view).includes('remote-mac のセッションへは、この画面から移動できません'))
  await view.unmount()
})

test('names a row that has no project or session name', async () => {
  const nameless: WaitingItem = { ...REMOTE, project: '', session: '' }
  const view = await mount(panel, { host: hostFor([nameless], []) })
  assert.ok(drawn(view).includes('(unknown project) / (unnamed session)'))
  await view.unmount()
})

test('tells the worker which language Orca uses', async () => {
  const sent: string[] = []
  const host = mockHost({
    requests: {
      'waiting.list': () => ({ items: [], problems: [] }),
      'locale.set': ({ locale }) => {
        sent.push(locale)
        return { locale: 'ja' as const }
      }
    }
  })
  const view = await mount(panel, { host, locale: 'ja-JP' })
  assert.deepEqual(sent, ['ja-JP'])
  await view.unmount()
})

test('works when the worker cannot take the language', async () => {
  // no 'locale.set' handler: the request fails and the panel must not break
  const view = await mount(panel, { host: hostFor([LOCAL], []) })
  assert.deepEqual(view.errors, [])
  assert.equal(view.findAll({ type: 'ListItem' }).length, 1)
  await view.unmount()
})
