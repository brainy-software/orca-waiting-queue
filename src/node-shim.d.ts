// Minimal type declarations for the few Node features this plugin uses.
// Orca's bundled types (.orca/types) have no Node types, and @types/node would need a node_modules folder, so they are declared here.

declare module 'node:child_process' {
  export function execFile(
    file: string,
    args: readonly string[],
    options: { timeout?: number; maxBuffer?: number },
    callback: (error: Error | null, stdout: string, stderr: string) => void
  ): unknown
}

declare module 'node:fs' {
  export function existsSync(path: string): boolean
}

declare const process: {
  env: Record<string, string | undefined>
  execPath: string
}
