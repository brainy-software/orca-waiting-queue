import { assert, test } from 'orca/testing'
import { MESSAGES, pickLocale, problemText, t } from './i18n'

test('Japanese tags pick Japanese and everything else picks English', () => {
  for (const tag of ['ja', 'ja-JP', 'ja_JP', 'JA', 'Ja-jp']) assert.equal(pickLocale(tag), 'ja', tag)
  for (const tag of ['en', 'en-US', 'fr', 'fr-FR', 'jaa', 'zh-CN', '', 'xx']) assert.equal(pickLocale(tag), 'en', tag)
  for (const tag of [undefined, null, 5, {}]) assert.equal(pickLocale(tag), 'en')
})

test('both languages have exactly the same message ids', () => {
  assert.deepEqual(Object.keys(MESSAGES.ja).sort(), Object.keys(MESSAGES.en).sort())
  for (const locale of ['en', 'ja'] as const) {
    for (const [id, text] of Object.entries(MESSAGES[locale])) assert.ok(text.length > 0, `${locale}.${id} is empty`)
  }
})

test('both languages use the same placeholders in every message', () => {
  const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
  for (const id of Object.keys(MESSAGES.en) as (keyof typeof MESSAGES.en)[]) {
    assert.deepEqual(names(MESSAGES.ja[id]), names(MESSAGES.en[id]), id)
  }
})

test('t fills the placeholders and leaves unknown ones as they are', () => {
  assert.equal(t('en', 'heading', { count: 3 }), 'Waiting for you (3)')
  assert.equal(t('ja', 'heading', { count: 3 }), '質問待ち（3件）')
  assert.equal(t('en', 'heading'), 'Waiting for you ({count})')
  assert.equal(t('en', 'heading', { count: 1, extra: 'x' }), 'Waiting for you (1)')
})

test('problemText words each kind of problem in both languages', () => {
  assert.equal(problemText('en', { kind: 'unreachable', environment: 'remote-mac' }), 'Cannot reach remote-mac')
  assert.equal(problemText('en', { kind: 'unreachable', environment: null }), 'Cannot reach This Mac')
  assert.equal(problemText('ja', { kind: 'unreachable', environment: 'remote-mac' }), 'remote-mac に接続できません')
  assert.equal(problemText('ja', { kind: 'unreachable', environment: null }), 'この Mac に接続できません')
  assert.ok(problemText('en', { kind: 'no-cli' }).includes('ORCA_CLI'))
  assert.ok(problemText('ja', { kind: 'no-cli' }).includes('ORCA_CLI'))
})
