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
  /** 'text' offers eq/ne/in/ni, 'number' also the ordering and range comparators */
  type: SearchFieldType
  /** Offer the existing values from /metadata/<key> as suggestions */
  suggestions: boolean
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
    const type = (obj.type as SearchFieldType | undefined) ?? 'text'
    return {
      key,
      label: (obj.label as string | undefined)?.trim() ?? key,
      type,
      suggestions: (obj.suggestions as boolean | undefined) ?? (type === 'text' && !NO_SUGGESTIONS.includes(key))
    }
  })
}
