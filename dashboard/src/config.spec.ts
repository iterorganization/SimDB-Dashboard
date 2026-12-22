import { beforeAll, describe, expect, it } from 'vitest'

// config.ts reads the runtime config when imported: set it up first
const g = globalThis as Record<string, unknown>
g.__SIMDB_RUNTIME_CONFIG__ = {
  servers: ['/a', '/b'],
  defaultServer: '/a',
  serverConfig: { '/a': { requiresAuth: false, label: 'A' }, '/b': { requiresAuth: true } },
  searchFields: ['alias'],
  displayFields: ['description'],
  displaySections: ['inputs', 'outputs', 'related']
}
g.__SIMDB_RUNTIME_CONFIG_LOCAL__ = {
  searchFields: ['alias', 'machine'],
  displayFields: ['machine', 'global_quantities.ip.value'],
  displaySections: ['inputs'],
  serverConfig: { '/b': { searchFields: [{ key: 'h_mode', label: 'H-mode' }] } }
}

let mod: typeof import('./config')
beforeAll(async () => {
  mod = await import('./config')
})

describe('site settings (runtime-config.local.js)', () => {
  it('replace the global searchFields', () => {
    expect(mod.config.searchFieldsFor('/a').map((f: { key: string }) => f.key)).toEqual(['alias', 'machine'])
  })

  it('give a server its own searchFields, keeping its other settings', () => {
    expect(mod.config.searchFieldsFor('/b')).toEqual([
      { key: 'h_mode', label: 'H-mode', type: undefined, suggestions: undefined }
    ])
    expect(mod.config.serverConfig['/b'].requiresAuth).toBe(true)
    expect(mod.config.serverLabel('/a')).toBe('A')
  })

  it('replace the simulation page settings (displayFields, displaySections)', () => {
    expect(mod.config.displayFields).toEqual(['machine', 'global_quantities.ip.value'])
    expect(mod.config.displaySections).toEqual(['inputs'])
  })
})

describe('mergeRuntimeConfig', () => {
  const base = {
    servers: ['/a'],
    defaultServer: '/a',
    serverConfig: { '/a': { requiresAuth: true, label: 'A' } }
  }

  it('returns the base config without site settings', () => {
    expect(mod.mergeRuntimeConfig(base, undefined)).toBe(base)
  })

  it('merges serverConfig per server and adds new servers', () => {
    const merged = mod.mergeRuntimeConfig(base, {
      serverConfig: { '/a': { label: 'Renamed' }, '/c': { label: 'C' } }
    })
    expect(merged?.serverConfig['/a']).toEqual({ requiresAuth: true, label: 'Renamed' })
    expect(merged?.serverConfig['/c']).toEqual({ requiresAuth: false, label: 'C' })
    expect(merged?.servers).toEqual(['/a'])
  })

  it('rejects site settings that are not an object', () => {
    expect(() => mod.mergeRuntimeConfig(base, ['x'] as never)).toThrow('__SIMDB_RUNTIME_CONFIG_LOCAL__')
  })
})
