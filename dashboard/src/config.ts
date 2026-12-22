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
}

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
  // displayFields: 'all',
  displayFields: [    
    'code.name',
    'ids',
    'description',
    'status',
    'ids_properties.creation_date'
  ],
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
