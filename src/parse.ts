// Pure functions that interpret the output of Orca's CLI (--json). The shape of that output is not a documented
// interface, so an unexpected shape throws an Error (the caller treats it as a failure of that read target).
import type { WaitingItem } from './list'

const MAX_LENGTH = 120
/** States that mean the agent needs a person */
const NEEDS_A_PERSON = new Set(['waiting', 'blocked'])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** Takes the array out of { ok: true, result: { <key>: [...] } }. */
function resultList(json: unknown, key: string): unknown[] {
  if (!isRecord(json) || !isRecord(json.result) || !Array.isArray(json.result[key])) {
    throw new Error(`unexpected CLI output: result.${key} is missing`)
  }
  return json.result[key] as unknown[]
}

/** The first non-empty line of toolInput, cut to at most 120 characters (by code point). */
export function formatQuestion(toolName: unknown, toolInput: unknown): string {
  const firstLine =
    text(toolInput)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line !== '') ?? ''
  const name = text(toolName)
  const line = firstLine !== '' && name !== '' && name !== 'AskUserQuestion' ? `${name}: ${firstLine}` : firstLine
  const chars = Array.from(line)
  return chars.length > MAX_LENGTH ? chars.slice(0, MAX_LENGTH - 1).join('') + '…' : line
}

/** Picks the waiting agents out of the output of `orca worktree ps --json`. */
export function extractWaiting(environment: string | null, machine: string, json: unknown): WaitingItem[] {
  const items: WaitingItem[] = []
  for (const worktree of resultList(json, 'worktrees')) {
    if (!isRecord(worktree) || !Array.isArray(worktree.agents)) continue
    for (const agent of worktree.agents) {
      if (!isRecord(agent) || !NEEDS_A_PERSON.has(text(agent.state)) || text(agent.paneKey) === '') continue
      const activity = isRecord(agent.activity) ? agent.activity : {}
      const paneKey = text(agent.paneKey)
      items.push({
        key: `${environment ?? 'local'}:${paneKey}`,
        environment,
        machine,
        paneKey,
        project: text(worktree.repo) || text(worktree.displayName),
        session: text(agent.conversationName) || text(activity.title) || text(worktree.displayName),
        since:
          typeof agent.stateStartedAt === 'number'
            ? agent.stateStartedAt
            : typeof agent.updatedAt === 'number'
              ? agent.updatedAt
              : 0,
        question: formatQuestion(agent.toolName, agent.toolInput)
      })
    }
  }
  return items
}

/** Picks the environment names out of the output of `orca environment list --json`. */
export function extractEnvironments(json: unknown): string[] {
  const names: string[] = []
  for (const environment of resultList(json, 'environments')) {
    if (isRecord(environment) && text(environment.name) !== '') names.push(text(environment.name))
  }
  return names
}

/** Picks each terminal's handle and paneKey (tabId:leafId) out of the output of `orca terminal list --json`. */
export function extractTerminals(json: unknown): { handle: string; paneKey: string }[] {
  const terminals: { handle: string; paneKey: string }[] = []
  for (const terminal of resultList(json, 'terminals')) {
    if (!isRecord(terminal)) continue
    const handle = text(terminal.handle)
    const tabId = text(terminal.tabId)
    const leafId = text(terminal.leafId)
    if (handle !== '' && tabId !== '' && leafId !== '') terminals.push({ handle, paneKey: `${tabId}:${leafId}` })
  }
  return terminals
}
