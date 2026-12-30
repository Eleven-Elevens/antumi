import { z } from 'zod'
import { COMMON_PERMISSION_MODES } from './chat'
import { ProviderWire } from './model-provider'

// The public contract an outside agent connector speaks to Antumi (docs/ADAPTERS.md): a manifest
// describes the agent, its optional bridge translates a private protocol into ACP on stdio, and
// this version gates what a manifest may say. A manifest of another version is refused with a
// clear error rather than half-read.
export const ADAPTER_PROTOCOL = 'antumi-adapter/1'

// The modes a manifest may offer: Antumi's common ones, never an agent's private spellings.
export const AdapterMode = z.enum(COMMON_PERMISSION_MODES)
export type AdapterMode = z.infer<typeof AdapterMode>

const ModeText = z.object({ label: z.string().min(1).max(80), description: z.string().max(500).optional() })

// What the agent may do. Every feature is opt-in and the defaults are the careful ones: a manifest
// that says nothing about a capability gets the narrowest reading of it.
export const AdapterCapabilities = z.object({
  // False where the agent cannot work in a read-only folder at all.
  readOnly: z.boolean().default(false),
  // Runs with nobody there (schedules and routines).
  unattended: z.boolean().default(false),
  // Can run with nothing asked and nothing sandboxed, where the user allows it.
  bypass: z.boolean().default(false),
  // Offers auto where its catalog says the model takes it.
  autoMode: z.boolean().default(false),
  // Reads `@path` in a message itself; without it the agent gets the path to read.
  pathMentions: z.boolean().default(false),
  // Takes a mode, model or effort switch while a turn runs.
  optionsWhileBusy: z.boolean().default(false),
  // Loads a folder of Agent Skills Antumi built for its start.
  skills: z.boolean().default(false),
  // Takes the user's MCP servers at its start, beside Antumi's.
  userMcp: z.boolean().default(true),
  // Signs in to more than one account, each in a config folder of its own.
  accounts: z.boolean().default(false),
  // The memory its CLI keeps by itself still comes along when it runs as a saved agent.
  keepsOwnMemory: z.boolean().default(false),
  // The wires it can reach a third-party model provider over; none, and it only runs on its own.
  modelProviders: z.array(ProviderWire).default([])
})
export type AdapterCapabilities = z.infer<typeof AdapterCapabilities>

// What Antumi starts for a conversation. argv[0] is resolved on PATH, or as a path relative to the
// manifest's own folder — a bridge script ships beside its manifest. No shell is ever involved.
export const AdapterCommand = z.object({
  argv: z.array(z.string().min(1).max(4096)).min(1).max(32),
  env: z.record(z.string(), z.string()).default({}),
  unsetEnv: z.array(z.string().min(1)).default([])
})
export type AdapterCommand = z.infer<typeof AdapterCommand>

const EnvironmentText = z.object({
  // Why Antumi needs it, and how it runs it.
  role: z.string().min(1).max(2000),
  // What the user runs or installs to get the agent.
  install: z.string().min(1).max(2000),
  // Where the user signs in.
  signIn: z.string().min(1).max(2000),
  // Can check the installed agent's native model catalog on demand instead of assuming a login.
  verifyNativeModels: z.boolean().optional()
})

// One manifest per connector, in its own folder under the adapters directory. The fields mirror an
// AgentDescriptor's, trimmed to what an outside author can declare without reading Antumi's code:
// everything left out keeps its careful default.
export const AdapterManifest = z.object({
  protocol: z.literal(ADAPTER_PROTOCOL),
  // The instance id, unique across manifests: kebab-case, 2-40 characters (ChatSettings.agentBackends
  // holds it as the chosen backend), and the agent's name in Settings and conversations.
  id: z.string().min(2).max(40).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, 'kebab-case, 2-40 characters'),
  label: z.string().min(1).max(80),
  // Where a card has room for a few letters only; the full label stays in its tooltip.
  shortLabel: z.string().min(1).max(8).optional(),
  // The command the user runs themselves, to sign in or refresh its credentials.
  cli: z.string().min(1).max(120),
  // Where native credentials come from.
  setup: z.enum(['account', 'provider', 'first-use']).default('account'),
  // What Antumi starts for a conversation: the ACP service itself, or the bridge that fronts one.
  command: AdapterCommand,
  // Antumi's modes it offers, each with the words its users know it by. A mode left out is one it
  // lacks; startModes and defaultStartMode must be among them.
  modes: z.partialRecord(AdapterMode, ModeText).default({}),
  // What its sessions call each of those modes: the session mode ids the agent's ACP lists, which
  // Antumi switches with. A mode left out is never switched to: the agent's own default stands.
  modeValues: z.partialRecord(AdapterMode, z.string().min(1).max(200)).default({}),
  startModes: z.array(AdapterMode).min(1).optional(),
  defaultStartMode: AdapterMode.optional(),
  capabilities: AdapterCapabilities.prefault({}),
  // What Settings → Agents and the install flow tell the user about this agent.
  environment: EnvironmentText,
  // Where a usage reset can be used, in the agent's own terms.
  usageWhere: z.string().max(500).optional(),
  // The icon file beside this manifest: png or svg, square, 512px or more reads best.
  icon: z.string().regex(/^[A-Za-z0-9._-]+\.(?:png|svg)$/i).optional(),
  // Other executable names that mean the agent is installed, beside `cli`.
  detect: z.object({ commands: z.array(z.string().min(1).max(120)).max(8).default([]) }).optional(),
  // How it reaches the network until the user picks a proxy: a service in mainland China may want
  // 'noProxy' where a system proxy would break it.
  proxyPolicy: z.enum(['noProxy']).optional(),
  // The English words, for an app running in English.
  translations: z.object({
    en: z.object({
      label: z.string().min(1).max(80).optional(),
      shortLabel: z.string().min(1).max(8).optional(),
      modes: z.partialRecord(AdapterMode, ModeText).optional(),
      environment: EnvironmentText.partial().optional(),
      usageWhere: z.string().max(500).optional()
    }).optional()
  }).optional()
})
export type AdapterManifest = z.infer<typeof AdapterManifest>

// The manifest as core reads it: the parsed data plus where it came from, which resolves its icon
// and any relative argv entry.
export type LoadedAdapterManifest = { manifest: AdapterManifest; dir: string }

// What a client shows of an installed connector (docs/ADAPTERS.md), sent with the environment
// check so clients never read the adapters folder themselves. icon: the manifest's icon file as a
// data URL (svg or png), when it names one that could be read. manifest: the manifest as read, so
// core and clients can follow what it declares — its capabilities, start modes, mode words and
// environment texts fill the connector descriptor while it is active (older cores omit it).
export const ConnectorInfo = z.object({
  id: z.string(),
  label: z.string(),
  labelEn: z.string().optional(),
  shortLabel: z.string().optional(),
  shortLabelEn: z.string().optional(),
  icon: z.string().optional(),
  manifest: AdapterManifest.optional()
})
export type ConnectorInfo = z.infer<typeof ConnectorInfo>

// A folder under the adapters directory that did not load as a connector, and why.
export const ConnectorProblem = z.object({ dir: z.string(), error: z.string() })
export type ConnectorProblem = z.infer<typeof ConnectorProblem>

// The curated index of outside connectors (community/adapters/index.json): one entry per connector
// whose author submits it by pull request. A client may list them; nothing installs one by itself.
const IndexUrl = z.string().max(500).url().refine((value) => /^https:\/\//i.test(value), { message: 'https only' })

export const AdapterIndexEntry = z.object({
  id: z.string().min(2).max(40).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
  name: z.string().min(1).max(80),
  description: z.string().min(1).max(500),
  author: z.string().min(1).max(80),
  repository: IndexUrl,
  // Where the connector's manifest.json is served, when it is published outside the repository.
  manifest: IndexUrl.optional(),
  icon: IndexUrl.optional()
})
export type AdapterIndexEntry = z.infer<typeof AdapterIndexEntry>

export const AdapterIndex = z.object({ version: z.literal(1), adapters: z.array(AdapterIndexEntry).max(500) })
export type AdapterIndex = z.infer<typeof AdapterIndex>

// A manifest is refused whole, never half-read: the error names the folder and the first problem.
export function parseAdapterManifest(text: string, dir: string): { ok: true; manifest: AdapterManifest } | { ok: false; error: string } {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error) {
    return { ok: false, error: `${dir}: manifest is not valid JSON (${error instanceof Error ? error.message : String(error)})` }
  }
  const parsed = AdapterManifest.safeParse(json)
  if (!parsed.success) {
    const problem = parsed.error.issues[0]
    return { ok: false, error: `${dir}: manifest is invalid (${problem ? `${problem.path.join('.') || '(root)'}: ${problem.message}` : 'unknown problem'})` }
  }
  const manifest = parsed.data
  // Cross-field rules zod cannot say: what a conversation may start in has to be offered.
  const offered = Object.keys(manifest.modes)
  for (const mode of [...(manifest.startModes ?? []), ...(manifest.defaultStartMode ? [manifest.defaultStartMode] : [])]) {
    if (!offered.includes(mode)) return { ok: false, error: `${dir}: manifest starts in '${mode}' but does not offer it in modes` }
  }
  for (const mode of Object.keys(manifest.modeValues)) {
    if (!offered.includes(mode)) return { ok: false, error: `${dir}: modeValues names '${mode}' but modes does not offer it` }
  }
  if (manifest.defaultStartMode === undefined && manifest.startModes === undefined && offered.length > 1) return { ok: false, error: `${dir}: manifest offers several modes but picks no startModes or defaultStartMode` }
  return { ok: true, manifest }
}