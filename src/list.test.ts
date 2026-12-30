import { assert, test } from 'orca/testing'
import { ordered, type WaitingItem } from './list'

const item = (over: Partial<WaitingItem> = {}): WaitingItem => ({
  key: 'local:a:1',
  environment: null,
  machine: '',
  paneKey: 'a:1',
  project: 'ProjA',
  session: 'Review',
  since: 1000,
  question: '',
  ...over
})

test('ordered puts the oldest first and does not change its input', () => {
  const late = item({ key: 'local:a:1', since: 9000 })
  const early = item({ key: 'local:a:2', since: 1000 })
  const input = [late, early]
  assert.deepEqual(ordered(input), [early, late])
  assert.deepEqual(input, [late, early])
})
