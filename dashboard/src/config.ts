import { parseSearchFields, type SearchField, type SearchFieldConfig } from './utils/searchFields'

export { config, mergeRuntimeConfig }

type ServerConfig = {
  requiresAuth: boolean
  /** Display name in the UI; defaults to the server URL. */
  label?: string
  /** Search filters for this server only; overrides the global searchFields. */
  searchFields?: SearchFieldConfig[]
}

type RuntimeConfig = {
  servers: string[]
  serverConfig: Record<string, ServerConfig>
  defaultServer: string
  /** Front-page search filters; see utils/searchFields.ts */
  searchFields?: SearchFieldConfig[]
  /** Metadata keys shown by default on a simulation page, or 'all' */
  displayFields?: string[] | 'all'
  /** Sections shown below the metadata on a simulation page */
  displaySections?: DisplaySection[]
}

export type DisplaySection = 'inputs' | 'outputs' | 'related'
const SECTIONS: DisplaySection[] = ['inputs', 'outputs', 'related']

/** Site settings from runtime-config.local.js: any RuntimeConfig setting, all optional. */
type LocalRuntimeConfig = Partial<Omit<RuntimeConfig, 'serverConfig'>> & {
  serverConfig?: Record<string, Partial<ServerConfig>>
}

/**
 * Apply the site settings (runtime-config.local.js, kept outside the package so
 * upgrades do not overwrite them) over runtime-config.js. Top-level settings are
 * replaced; serverConfig is merged per server, so a site file can set only e.g.
 * the searchFields of one server.
 */
function mergeRuntimeConfig(
  base: RuntimeConfig | undefined,
  local: LocalRuntimeConfig | undefined
): RuntimeConfig | undefined {
  if (!base || !local) return base
  if (typeof local !== 'object' || Array.isArray(local)) {
    throw new Error('Invalid runtime configuration: window.__SIMDB_RUNTIME_CONFIG_LOCAL__ must be an object.')
  }
  const serverConfig: Record<string, ServerConfig> = { ...base.serverConfig }
  for (const [server, settings] of Object.entries(local.serverConfig ?? {})) {
    const merged = { ...serverConfig[server], ...settings }
    serverConfig[server] = { ...merged, requiresAuth: merged.requiresAuth ?? false }
  }
  return { ...base, ...local, serverConfig } as RuntimeConfig
}

const runtimeConfig = mergeRuntimeConfig(
  (globalThis as { __SIMDB_RUNTIME_CONFIG__?: RuntimeConfig }).__SIMDB_RUNTIME_CONFIG__,
  (globalThis as { __SIMDB_RUNTIME_CONFIG_LOCAL__?: LocalRuntimeConfig }).__SIMDB_RUNTIME_CONFIG_LOCAL__
)

if (!runtimeConfig) {
  throw new Error('Missing required runtime configuration: window.__SIMDB_RUNTIME_CONFIG__.')
}

if (!Array.isArray(runtimeConfig.servers) || runtimeConfig.servers.length === 0) {
  throw new Error('Invalid runtime configuration: "servers" must be a non-empty array.')
}

if (!runtimeConfig.serverConfig || typeof runtimeConfig.serverConfig !== 'object') {
  throw new Error('Invalid runtime configuration: "serverConfig" must be an object.')
}

if (typeof runtimeConfig.defaultServer !== 'string' || runtimeConfig.defaultServer.length === 0) {
  throw new Error('Invalid runtime configuration: "defaultServer" must be a non-empty string.')
}

const fields = runtimeConfig.displayFields
if (
  fields !== undefined &&
  fields !== 'all' &&
  !(Array.isArray(fields) && fields.every((f) => typeof f === 'string'))
) {
  throw new Error('Invalid runtime configuration: "displayFields" must be a list of metadata keys or \'all\'.')
}

const sections = runtimeConfig.displaySections
if (sections !== undefined && !(Array.isArray(sections) && sections.every((s) => SECTIONS.includes(s)))) {
  throw new Error(
    'Invalid runtime configuration: "displaySections" must be a list of ' + SECTIONS.map((s) => `'${s}'`).join(', ') + '.'
  )
}

const servers = runtimeConfig.servers
const serverConfig = runtimeConfig.serverConfig
const defaultServer = runtimeConfig.defaultServer
// Throws an error for an invalid list; undefined uses the built-in fields.
const searchFields = parseSearchFields(runtimeConfig.searchFields)
// Per-server lists (serverConfig[server].searchFields), validated up front too
const serverSearchFields = new Map<string, SearchField[]>()
for (const [server, settings] of Object.entries(serverConfig)) {
  if (settings?.searchFields === undefined) continue
  try {
    serverSearchFields.set(server, parseSearchFields(settings.searchFields))
  } catch (err) {
    throw new Error(`${(err as Error).message} (serverConfig["${server}"])`)
  }
}

// Used when runtime-config.js has no displayFields; rows without a value show "No data available."
const defaultDisplayFields = [
  'description',
  'code.name',
  'status',
  'machine',
  'pulse',
  'global_quantities.ip.value',
  'global_quantities.b0.value',
  'global_quantities.h_mode.value',
  'line_average.n_e.value',
  'local.magnetic_axis.n_e.value',
  'local.separatrix.n_e.value',
  'line_average.zeff.value',
  'local.magnetic_axis.zeff.value',
  'local.separatrix.zeff.value',
  'volume_average.meff_hydrogenic.value',
  'heating_current_drive.power_additional.value',
  'heating_current_drive.power_ec.value',
  'heating_current_drive.power_ic.value',
  'heating_current_drive.power_nbi.value',
  'heating_current_drive.power_lh.value',
  'global_quantities.power_loss.value',
  'ids',
  'ids_properties.creation_date'
]

const config: Readonly<{ [key: string]: any }> = {
  api_version: '1.2',
  servers,
  serverConfig,
  defaultServer,
  searchFields,
  searchOutputFields: [
    'code.name',
    'status',
    'uploaded_by'
  ],
  displayHeaders: [
    { label: 'Server', value: 'server' },
    { label: 'Simulation', value: 'uuid' },
    { label: 'Alias', value: 'alias' },
    { label: 'Upload Info', value: 'upload_info' },
  ],
  displayFields: fields ?? defaultDisplayFields,
  // List used when "Show all metadata" is switched off and displayFields is 'all'
  defaultDisplayFields,
  displaySections: sections ?? SECTIONS,
  prefix: 'dashboard',
  searchOutputColumns: ['alias/UUID', 'status', 'Upload Date'],
  rootURL: function (server: string) {
    return server + '/'
  },
  serverLabel: function (server: string): string {
    return serverConfig[server]?.label || server
  },
  // Search filters of a server: its own list, else the global one
  searchFieldsFor: function (server: string): SearchField[] {
    return serverSearchFields.get(server) ?? searchFields
  },
  rootAPI: function (server: string) {
    return server + '/v' + config.api_version
  },
  // /simulation/<id>/data exists since API v1.3
  dataAPI: function (server: string) {
    return server + '/v1.3'
  }
}
