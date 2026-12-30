import { readFile, stat } from 'node:fs/promises'
import type { ConnectorInfo, LoadedAdapterManifest } from '@antumi/protocol'
import { connectorIconPath } from './manifest-loader'

// An icon larger than this is left out: a manifest's icon is a small square, and the environment
// travels to every client with each change.
const CONNECTOR_ICON_MAX_BYTES = 256 * 1024

async function connectorIconDataUrl(file: string): Promise<string | undefined> {
  try {
    const info = await stat(file)
    if (!info.isFile() || info.size > CONNECTOR_ICON_MAX_BYTES) return undefined
    const bytes = await readFile(file)
    const mime = /\.svg$/i.test(file) ? 'image/svg+xml' : 'image/png'
    return `data:${mime};base64,${bytes.toString('base64')}`
  } catch {
    return undefined
  }
}

// What clients show of an installed connector (docs/ADAPTERS.md): the labels the manifest gives,
// in both languages, its icon as a data URL, and the manifest itself — the descriptor fields it
// overrides (capabilities, start modes, mode words, environment texts) are read from it. Only
// present fields are set.
export async function connectorInfo({ manifest, dir }: LoadedAdapterManifest): Promise<ConnectorInfo> {
  const iconPath = connectorIconPath({ manifest, dir })
  const icon = iconPath ? await connectorIconDataUrl(iconPath) : undefined
  const en = manifest.translations?.en
  return {
    id: manifest.id,
    label: manifest.label,
    ...(en?.label ? { labelEn: en.label } : {}),
    ...(manifest.shortLabel ? { shortLabel: manifest.shortLabel } : {}),
    ...(en?.shortLabel ? { shortLabelEn: en.shortLabel } : {}),
    ...(icon ? { icon } : {}),
    manifest
  }
}
