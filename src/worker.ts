import type { OrcaWorkerApi } from 'orca/worker'
import { findOrcaCli, makeRun } from './cli'
import { start, type Service } from './service'

let service: Service | null = null

export default function activate(orca: OrcaWorkerApi): void {
  const cli = findOrcaCli()
  service = start(orca, { run: cli === null ? null : makeRun(cli) })
}

export function deactivate(): void {
  service?.stop()
  service = null
}
