// The type of a waiting row, and sorting.

/** One waiting session. */
export type WaitingItem = {
  /** Row id: "<environment>:<paneKey>" ("local:<paneKey>" for this machine) */
  key: string
  /** null for this machine, otherwise the environment name */
  environment: string | null
  /** Environment name of another machine; empty for this machine */
  machine: string
  /** Where the terminal is: tabId:leafId */
  paneKey: string
  /** Project name */
  project: string
  /** Session name */
  session: string
  /** When it started waiting (ms) */
  since: number
  /** The question (first line); empty if there is none */
  question: string
}

/** Why a read target could not be read. The worker sends this; the panel words it. */
export type Problem = { kind: 'unreachable'; environment: string | null } | { kind: 'no-cli' }

/** Oldest first. */
export function ordered(items: WaitingItem[]): WaitingItem[] {
  return [...items].sort((a, b) => a.since - b.since)
}
