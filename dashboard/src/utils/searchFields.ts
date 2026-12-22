// Front-page search filters ("searchFields" in runtime-config.js).

export type SearchFieldType = 'text' | 'number'

/** As written in runtime-config.js: a metadata key, or an object with options. */
export type SearchFieldConfig =
  | string
  | { key: string; label?: string; type?: SearchFieldType; suggestions?: boolean }

/** Normalized field used by SearchInput. */
export type SearchField = {
  /** Metadata key sent to the server, e.g. 'global_quantities.ip.value' */
  key: string
  /** Text shown in the search form (defaults to the key) */
  label: string
  /**
   * 'text' offers eq/ne/in/ni/exist, 'number' also the ordering and range comparators.
   * Unset: the type reported by the server, see resolveFieldType.
   */
  type?: SearchFieldType
  /**
   * Offer the existing values from /metadata/<key> as suggestions.
   * Unset: text fields except alias and description, see wantsSuggestions.
   */
  suggestions?: boolean
}

const TYPES: SearchFieldType[] = ['text', 'number']

// Keys whose value list is too long or not useful as suggestions.
const NO_SUGGESTIONS = ['alias', 'description']

// Used when runtime-config.js has no searchFields (same form as before).
export const defaultSearchFields: SearchFieldConfig[] = [
  { key: 'alias', label: 'alias/uuid' },
  { key: 'code.name', label: 'code name' },
  { key: 'global_quantities.ip.value', label: 'ip', type: 'number' },
  { key: 'global_quantities.b0.value', label: 'b0', type: 'number' },
  { key: 'heating_current_drive.power_additional.value', label: 'power_additional', type: 'number' },
  { key: 'description', label: 'description' }
]

/**
 * Comparator preselected in the search form: "in" (contains) for text, so part
 * of a name is enough; "eq" for numbers and for fields of unknown type.
 */
export function defaultComparator(type?: SearchFieldType): string {
  return type === 'text' ? 'in' : 'eq'
}

/**
 * Type of a configured field: the configured type, else the type the server
 * reports for the key, else 'text' (e.g. alias, which is not a metadata key).
 */
export function resolveFieldType(
  configured: SearchFieldType | undefined,
  server: SearchFieldType | undefined
): SearchFieldType {
  return configured ?? server ?? 'text'
}

/** Configured suggestions setting, else on for text fields except alias and description. */
export function wantsSuggestions(key: string, configured: boolean | undefined, type: SearchFieldType): boolean {
  return configured ?? (type === 'text' && !NO_SUGGESTIONS.includes(key))
}

// Value types reported by GET /metadata on a PostgreSQL SimDB server
// (jsonb_typeof, plus 'Range' for {min, max} time traces).
const SERVER_TYPES: { [serverType: string]: SearchFieldType } = {
  string: 'text',
  number: 'number',
  Range: 'number'
}

/**
 * Search type of each metadata key from the GET /metadata response
 * ([{ name, type }], one entry per key and value type). Keys with an unknown
 * type or with values of different types are left out. 'null' is ignored.
 */
export function metadataKeyTypes(keys: { name: string; type?: string }[]): Map<string, SearchFieldType> {
  const found = new Map<string, SearchFieldType | null>()
  for (const { name, type } of keys) {
    if (type === 'null') continue
    const t = (type && SERVER_TYPES[type]) || null
    found.set(name, found.has(name) && found.get(name) !== t ? null : t)
  }
  const types = new Map<string, SearchFieldType>()
  found.forEach((t, name) => {
    if (t) types.set(name, t)
  })
  return types
}

function invalid(message: string): Error {
  return new Error('Invalid runtime configuration: "searchFields" ' + message)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

/** Validate and normalize the searchFields setting; throws on invalid input. */
export function parseSearchFields(fields: unknown = defaultSearchFields): SearchField[] {
  if (!Array.isArray(fields)) {
    throw invalid('must be a list of metadata keys or { key, label, type, suggestions } objects.')
  }
  const seen = new Set<string>()
  return fields.map((entry: unknown, i: number) => {
    const where = `entry ${i + 1}`
    const obj = (typeof entry === 'string' ? { key: entry } : entry) as Record<string, unknown>
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      throw invalid(`${where} must be a metadata key or an object with a "key".`)
    }
    if (!isNonEmptyString(obj.key)) {
      throw invalid(`${where} needs a non-empty "key".`)
    }
    const key = obj.key.trim()
    if (obj.label !== undefined && !isNonEmptyString(obj.label)) {
      throw invalid(`${where} ("${key}"): "label" must be a non-empty string.`)
    }
    if (obj.type !== undefined && !TYPES.includes(obj.type as SearchFieldType)) {
      throw invalid(`${where} ("${key}"): "type" must be 'text' or 'number'.`)
    }
    if (obj.suggestions !== undefined && typeof obj.suggestions !== 'boolean') {
      throw invalid(`${where} ("${key}"): "suggestions" must be true or false.`)
    }
    if (seen.has(key)) {
      throw invalid(`lists "${key}" more than once.`)
    }
    seen.add(key)
    return {
      key,
      label: (obj.label as string | undefined)?.trim() ?? key,
      type: obj.type as SearchFieldType | undefined,
      suggestions: obj.suggestions as boolean | undefined
    }
  })
}
