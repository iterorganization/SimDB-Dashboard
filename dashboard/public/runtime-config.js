const dashboard_internal = `/scenarios/api`;

window.__SIMDB_RUNTIME_CONFIG__ = {
  // Required runtime settings loaded by index.html.
  // This file is overwritten at docker-compose time for production and testing purposes.
  servers: [
    dashboard_internal,
  ],
  defaultServer: dashboard_internal,
  serverConfig: {
    [dashboard_internal]: { requiresAuth: false },
  },
  // Optional: filters on the search page. Omit to use the built-in list (src/utils/searchFields.ts).
  // For a site, set them in runtime-config.local.js instead: upgrades overwrite this file
  // (docs/installation.md#site-settings-runtime-configlocaljs).
  // An entry is a metadata key, or { key, label?, type?: 'text' | 'number', suggestions?: boolean }.
  // searchFields: [
  //   { key: 'alias', label: 'alias/uuid' },
  //   { key: 'code.name', label: 'code name' },
  //   'machine',
  //   { key: 'global_quantities.ip.value', label: 'ip', type: 'number' },
  // ],
  // Optional: metadata keys shown by default on a simulation page, or 'all'.
  // Omit to use the built-in list (src/config.ts).
  // displayFields: ['description', 'global_quantities.ip.value', 'global_quantities.b0.value'],
  // Optional: sections shown below the metadata on a simulation page (default: all three).
  // displaySections: ['inputs', 'outputs', 'related'],
};
