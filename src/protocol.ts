// The contract between the panel and the worker, declared once: src/panel.tsx and src/service.ts both read it.
import type { Problem, WaitingItem } from './list'

export {}

declare module 'orca' {
  interface PluginRequests {
    /** The panel tells the worker which language Orca uses; the worker remembers it. */
    'locale.set': { input: { locale: string }; output: { locale: 'en' | 'ja' } }
    /** The current waiting list (oldest first) and what could not be read. */
    'waiting.list': { output: { items: WaitingItem[]; problems: Problem[] } }
    /** Switch to the row's terminal. `reason` says why it could not. */
    'waiting.open': { input: { key: string }; output: { focused: boolean; reason?: 'remote' | 'gone' | 'failed' } }
  }
  interface PluginPanelEvents {
    /** Sent to every open panel whenever the list or the problems change. */
    'waiting.changed': { items: WaitingItem[]; problems: Problem[] }
  }
}
