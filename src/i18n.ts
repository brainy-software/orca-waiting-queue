// All user-visible wording, in English and Japanese. Message ids are shared; both languages must have every id.
import type { Problem } from './list'

export type Locale = 'en' | 'ja'

const en = {
  heading: 'Waiting for you ({count})',
  empty: 'Nothing is waiting for you.',
  listLabel: 'Sessions waiting for you',
  thisMac: 'This Mac',
  unknownProject: '(unknown project)',
  unknownSession: '(unnamed session)',
  unreachable: 'Cannot reach {machine}',
  noCli: 'The Orca CLI was not found. Set the ORCA_CLI environment variable to its location.',
  moveRemote: 'Sessions on {machine} cannot be opened from this window. Open "{project} / {session}" in the sidebar.',
  moveGone: 'That session is no longer waiting for you.',
  moveFailed: 'Could not switch to that session. Check the plugin log (orca plugin logs).',
  statusText: 'Waiting {count}',
  statusTooltip: 'Sessions waiting for you'
}

export type MessageId = keyof typeof en

const ja: Record<MessageId, string> = {
  heading: '質問待ち（{count}件）',
  empty: '質問待ちはありません',
  listLabel: '質問待ちのセッション',
  thisMac: 'この Mac',
  unknownProject: '（プロジェクト不明）',
  unknownSession: '（名前の無いセッション）',
  unreachable: '{machine} に接続できません',
  noCli: 'Orca の CLI が見つかりません（環境変数 ORCA_CLI で場所を指定できます）',
  moveRemote: '{machine} のセッションへは、この画面から移動できません。サイドバーで「{project} / {session}」を開いてください。',
  moveGone: 'そのセッションは、もう質問待ちではないようです。',
  moveFailed: '移動を依頼できませんでした。プラグインのログ（orca plugin logs）を確認してください。',
  statusText: '質問待ち {count}',
  statusTooltip: '質問待ちのセッション数'
}

export const MESSAGES: Record<Locale, Record<MessageId, string>> = { en, ja }

/** Japanese for `ja`, `ja-…` and `ja_…` tags; English for everything else, including non-strings. */
export function pickLocale(tag: unknown): Locale {
  return typeof tag === 'string' && /^ja($|[-_])/i.test(tag) ? 'ja' : 'en'
}

/** Fills `{name}` placeholders. A placeholder without a value is left as it is. */
export function t(locale: Locale, id: MessageId, params: Record<string, string | number> = {}): string {
  return MESSAGES[locale][id].replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole))
}

export function problemText(locale: Locale, problem: Problem): string {
  return problem.kind === 'no-cli'
    ? t(locale, 'noCli')
    : t(locale, 'unreachable', { machine: problem.environment ?? t(locale, 'thisMac') })
}
