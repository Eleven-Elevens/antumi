import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { ADAPTER_PROTOCOL, parseAdapterManifest, type LoadedAdapterManifest } from '@antumi/protocol'
import { Rejection } from '../../rejection'
import { adaptersDir, loadConnectorManifests } from './manifest-loader'

const exists = (target: string): Promise<boolean> => stat(target).then(
  () => true,
  (error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return false
    throw error
  }
)

// Copies the connector folder the user picked (manifest.json beside its icon and bridge) into the
// home's adapters directory, under the manifest's own id. A folder that cannot be read as a
// connector, or an id already installed, is refused with a readable reason; nothing existing is
// overwritten. The folder is copied whole: a bridge script ships beside its manifest.
export async function installConnectorFolder(source: string): Promise<LoadedAdapterManifest> {
  const dir = path.resolve(source)
  const manifestPath = path.join(dir, 'manifest.json')
  let text: string
  try {
    text = await readFile(manifestPath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new Rejection('connector-invalid', `这个文件夹里没有 manifest.json：${dir}`)
    throw new Rejection('connector-invalid', `读不了 ${manifestPath}：${error instanceof Error ? error.message : String(error)}`)
  }
  const parsed = parseAdapterManifest(text, dir)
  if (!parsed.ok) throw new Rejection('connector-invalid', parsed.error)
  const manifest = parsed.manifest
  const installed = loadConnectorManifests().manifests.find((each) => each.manifest.id === manifest.id)
  if (installed) throw new Rejection('connector-exists', `已存在 id 为「${manifest.id}」的接入：${installed.dir}`)
  const target = path.join(adaptersDir(), manifest.id)
  if (await exists(target)) throw new Rejection('connector-exists', `目标文件夹已存在：${target}`)
  await mkdir(adaptersDir(), { recursive: true, mode: 0o700 })
  try {
    await cp(dir, target, { recursive: true, errorOnExist: true, force: false })
  } catch (error) {
    await rm(target, { recursive: true, force: true }).catch(() => {})
    throw new Rejection('connector-invalid', `复制接入文件夹失败：${error instanceof Error ? error.message : String(error)}`)
  }
  return { manifest, dir: target }
}

const CONNECTOR_ICON_MAX_BYTES = 256 * 1024

// The icon's bytes, checked against what its format says: a PNG starts with its signature, an SVG
// names its root element. Kept beside the manifest as icon.png / icon.svg.
function connectorIconFile(icon: { format: 'png' | 'svg'; data: string }): { name: string; bytes: Buffer } {
  const bytes = Buffer.from(icon.data, 'base64')
  if (bytes.length === 0 || bytes.length > CONNECTOR_ICON_MAX_BYTES) throw new Rejection('connector-invalid', '图标文件要在 256 KiB 以内')
  if (icon.format === 'png') {
    const signature = [0x89, 0x50, 0x4e, 0x47]
    if (!signature.every((byte, index) => bytes[index] === byte)) throw new Rejection('connector-invalid', '图标不是有效的 PNG 文件')
    return { name: 'icon.png', bytes }
  }
  if (!/<svg[\s>]/i.test(bytes.toString('utf8'))) throw new Rejection('connector-invalid', '图标不是有效的 SVG 文件')
  return { name: 'icon.svg', bytes }
}

// Adds a connector directly from an agent's name and ACP command: writes a minimal manifest into
// the home's adapters directory and checks it with the same rules as an imported folder. argv is
// an array, never a shell command. A chosen icon goes beside the manifest as icon.png / icon.svg.
export async function createConnector({ id, label, argv, icon }: { id: string; label: string; argv: readonly string[]; icon?: { format: 'png' | 'svg'; data: string } }): Promise<LoadedAdapterManifest> {
  const target = path.join(adaptersDir(), id)
  if (loadConnectorManifests().manifests.some((each) => each.manifest.id === id) || await exists(target)) {
    throw new Rejection('connector-exists', `已存在 id 为「${id}」的接入`)
  }
  const iconFile = icon ? connectorIconFile(icon) : null
  const manifest = {
    protocol: ADAPTER_PROTOCOL,
    id,
    label,
    cli: argv[0]!,
    setup: 'first-use',
    command: { argv: [...argv] },
    modes: { ask: { label: '询问', description: '运行工具前先询问' } },
    startModes: ['ask'],
    defaultStartMode: 'ask',
    ...(iconFile ? { icon: iconFile.name } : {}),
    environment: {
      role: `通过 ${argv.join(' ')} 运行「${label}」（标准 ACP）。`,
      install: `安装「${label}」并确保 ${argv[0]} 在 PATH 中`,
      signIn: `按「${label}」自己的说明登录`
    }
  }
  const parsed = parseAdapterManifest(JSON.stringify(manifest), target)
  if (!parsed.ok) throw new Rejection('connector-invalid', parsed.error)
  await mkdir(target, { recursive: true, mode: 0o700 })
  try {
    if (iconFile) await writeFile(path.join(target, iconFile.name), iconFile.bytes, { flag: 'wx' })
    await writeFile(path.join(target, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' })
  } catch (error) {
    await rm(target, { recursive: true, force: true }).catch(() => {})
    throw new Rejection('connector-invalid', `写入接入文件夹失败：${error instanceof Error ? error.message : String(error)}`)
  }
  return { manifest: parsed.manifest, dir: target }
}
