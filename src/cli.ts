// Finds and runs Orca's own CLI. It runs under the user's account (a `trusted-worker` always does).
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'

/** Runs the CLI and returns its standard output. A failure rejects. */
export type Run = (args: string[]) => Promise<string>

const APP_CLI = '/Applications/Orca.app/Contents/Resources/bin/orca'
const USER_APP_CLI = 'Applications/Orca.app/Contents/Resources/bin/orca'

/** ORCA_CLI wins if it exists. Returns null when no CLI is found. */
export function findOrcaCli(
  env: Record<string, string | undefined> = process.env,
  exists: (path: string) => boolean = existsSync
): string | null {
  const candidates = [env.ORCA_CLI, APP_CLI, env.HOME ? `${env.HOME}/${USER_APP_CLI}` : undefined].filter(
    (path): path is string => typeof path === 'string' && path !== ''
  )
  return candidates.find((path) => exists(path)) ?? null
}

export function makeRun(cli: string, timeoutMs = 20_000): Run {
  return (args) =>
    new Promise<string>((resolve, reject) => {
      execFile(cli, args, { timeout: timeoutMs, maxBuffer: 20 * 1024 * 1024 }, (error, stdout) => {
        if (error) reject(error)
        else resolve(stdout)
      })
    })
}
