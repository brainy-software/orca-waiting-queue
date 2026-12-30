import { assert, test } from 'orca/testing'
import { findOrcaCli, makeRun } from './cli'

test('ORCA_CLI wins when it exists', () => {
  const found = findOrcaCli({ ORCA_CLI: '/custom/orca', HOME: '/home/user' }, (p) => p === '/custom/orca')
  assert.equal(found, '/custom/orca')
})

test('the default application location is used', () => {
  const app = '/Applications/Orca.app/Contents/Resources/bin/orca'
  assert.equal(findOrcaCli({ HOME: '/home/user' }, (p) => p === app), app)
})

test('the per-user application location is used last', () => {
  const user = '/home/user/Applications/Orca.app/Contents/Resources/bin/orca'
  assert.equal(findOrcaCli({ HOME: '/home/user' }, (p) => p === user), user)
})

test('a missing CLI is null, and an ORCA_CLI that does not exist is skipped', () => {
  assert.equal(findOrcaCli({ ORCA_CLI: '/nope', HOME: '/home/user' }, () => false), null)
  const app = '/Applications/Orca.app/Contents/Resources/bin/orca'
  assert.equal(findOrcaCli({ ORCA_CLI: '/nope' }, (p) => p === app), app)
})

test('makeRun resolves with the standard output', async () => {
  const run = makeRun(process.execPath)
  assert.equal(await run(['-e', 'process.stdout.write("hello")']), 'hello')
})

test('makeRun rejects when the command exits with an error', async () => {
  const run = makeRun(process.execPath)
  await assert.rejects(run(['-e', 'process.exit(3)']))
})

test('makeRun rejects when the command is not found', async () => {
  const run = makeRun('/definitely/not/here/orca')
  await assert.rejects(run(['worktree', 'ps']))
})

test('makeRun rejects when the command takes longer than the timeout', async () => {
  const run = makeRun(process.execPath, 300)
  await assert.rejects(run(['-e', 'setTimeout(() => {}, 5000)']))
})
