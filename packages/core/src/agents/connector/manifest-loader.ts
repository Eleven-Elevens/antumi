import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { parseAdapterManifest, type LoadedAdapterManifest } from '@antumi/protocol'
import { antumiHome } from '@antumi/protocol/node'

// Where an outside agent connector is dropped: one folder per connector under the home's adapters
// directory, holding its manifest.json, its icon and (for a bridged agent) its bridge script.
// Nothing here writes to that folder; installing an adapter is the user's own act (docs/ADAPTERS.md).
export function adaptersDir(home: string = antumiHome()): string {
  return path.join(home, 'adapters')
}

// A folder that could not be read as a connector, and why. One bad folder never hides the others.
export type AdapterProblem = { dir: string; error: string }

export type AdapterLoadResult = {
  manifests: LoadedAdapterManifest[]
  problems: AdapterProblem[]
}

// Reads every connector folder under `dir`, in name order so a duplicate id resolves the same way
// every run: the first folder holding it wins, and the later one is a problem. Synchronous on
// purpose: the adapter asks at launch, and a handful of small JSON files is not heavy work.
export function loadConnectorManifests(dir: string = adaptersDir()): AdapterLoadResult {
  const manifests: LoadedAdapterManifest[] = []
  const problems: AdapterProblem[] = []
  const seen = new Map<string, string>()
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch (error) {
    // No adapters folder at all is the normal state of a machine that has none; any other failure
    // is a problem of the folder, reported like one bad manifest rather than thrown at the caller.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { manifests, problems }
    problems.push({ dir, error: error instanceof Error ? error.message : String(error) })
    return { manifests, problems }
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue
    const folder = path.join(dir, entry.name)
    let text: string
    try {
      text = readFileSync(path.join(folder, 'manifest.json'), 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        problems.push({ dir: folder, error: 'no manifest.json in this folder' })
      } else {
        problems.push({ dir: folder, error: error instanceof Error ? error.message : String(error) })
      }
      continue
    }
    const parsed = parseAdapterManifest(text, folder)
    if (!parsed.ok) {
      problems.push({ dir: folder, error: parsed.error })
      continue
    }
    const holder = seen.get(parsed.manifest.id)
    if (holder !== undefined) {
      problems.push({ dir: folder, error: `id '${parsed.manifest.id}' is already taken by ${holder}` })
      continue
    }
    seen.set(parsed.manifest.id, folder)
    manifests.push({ manifest: parsed.manifest, dir: folder })
  }
  return { manifests, problems }
}

// The manifest a conversation's backend names, or the only one there is when it names none: a
// backend is a free string (antigravity uses it for its runtimes), and for a connector it is the
// manifest id. Unknown backend with several manifests is the user's pick to make again.
export function manifestFor(manifests: readonly LoadedAdapterManifest[], backend: string | null | undefined): LoadedAdapterManifest | null {
  if (backend) return manifests.find((each) => each.manifest.id === backend) ?? null
  return manifests.length === 1 ? manifests[0]! : null
}

// Where argv resolves: a bare name is the user's own command (PATH); anything that looks like a
// path — holds a separator, starts with a dot, or is absolute — resolves in the connector's own
// folder, so a bridge script ships beside its manifest.
export function resolveConnectorArgv(command: { argv: readonly string[] }, dir: string): { command: string; args: string[] } {
  const resolve = (entry: string): string => (entry.includes('/') || entry.includes('\\') || entry.startsWith('.') || /^[A-Za-z]:/.test(entry)) ? path.resolve(dir, entry) : entry
  const [head, ...rest] = command.argv
  return { command: resolve(head!), args: rest.map(resolve) }
}

// The icon file of a manifest, resolved inside its own folder, or null when it names none or names
// something outside it (the schema already refuses path separators; this is the belt to that).
export function connectorIconPath(loaded: LoadedAdapterManifest): string | null {
  const icon = loaded.manifest.icon
  if (!icon) return null
  const resolved = path.resolve(loaded.dir, icon)
  return resolved.startsWith(path.resolve(loaded.dir) + path.sep) ? resolved : null
}