import { existsSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

// The ACP bridges live in the repo at packages/core/bridges. A packaged app copies them next to
// core.mjs (out/backend/bridges). Older installs may still have a copy under ~/.antumi/bridges.
export function bridgePath(name: string): string {
  const here = path.dirname(fileURLToPath(import.meta.url))
  const fallback = path.join(os.homedir(), '.antumi', 'bridges', name)
  const candidates = [
    path.join(here, '..', '..', 'bridges', name),
    path.join(here, 'bridges', name),
    fallback
  ]
  return candidates.find((candidate) => existsSync(candidate)) ?? fallback
}
