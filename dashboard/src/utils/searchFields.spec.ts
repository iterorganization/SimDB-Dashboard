import { describe, expect, it } from 'vitest'
import {
  defaultComparator,
  defaultSearchFields,
  metadataKeyTypes,
  parseSearchFields,
  resolveFieldType,
  wantsSuggestions
} from './searchFields'

it('resolveFieldType: configured type, else server type, else text', () => {
  expect(resolveFieldType('number', 'text')).toBe('number') // config wins
  expect(resolveFieldType(undefined, 'number')).toBe('number')
  expect(resolveFieldType(undefined, undefined)).toBe('text') // e.g. alias, or no server type
})

it('wantsSuggestions: configured value, else text fields except alias and description', () => {
  expect(wantsSuggestions('code.name', undefined, 'text')).toBe(true)
  expect(wantsSuggestions('global_quantities.ip.value', undefined, 'number')).toBe(false)
  expect(wantsSuggestions('alias', undefined, 'text')).toBe(false)
  expect(wantsSuggestions('description', undefined, 'text')).toBe(false)
  expect(wantsSuggestions('pulse', true, 'number')).toBe(true)
  expect(wantsSuggestions('machine', false, 'text')).toBe(false)
})

it('metadataKeyTypes maps PostgreSQL /metadata types, dropping unknown and mixed ones', () => {
  const types = metadataKeyTypes([
    { name: 'code.name', type: 'string' },
    { name: 'pulse', type: 'number' },
    { name: 'local.separatrix.q.value', type: 'Range' },
    { name: 'machine', type: 'string' },
    { name: 'machine', type: 'null' }, // null values are not a conflict
    { name: 'mixed', type: 'string' },
    { name: 'mixed', type: 'number' }, // different types: unknown
    { name: 'ids', type: 'array' },
    { name: 'flag', type: 'boolean' },
    { name: 'legacy' } // older server without type
  ])
  expect(Object.fromEntries(types)).toEqual({
    'code.name': 'text',
    pulse: 'number',
    'local.separatrix.q.value': 'number',
    machine: 'text'
  })
})

it('defaultComparator: "in" for text, "eq" for numbers and unknown type', () => {
  expect(defaultComparator('text')).toBe('in')
  expect(defaultComparator('number')).toBe('eq')
  expect(defaultComparator(undefined)).toBe('eq')
})

describe('parseSearchFields', () => {
  it('uses the built-in fields with short labels when not configured', () => {
    const fields = parseSearchFields(undefined)
    expect(fields.map((f) => f.label)).toEqual([
      'alias/uuid',
      'code name',
      'ip',
      'b0',
      'power_additional',
      'description'
    ])
    expect(fields).toHaveLength(defaultSearchFields.length)
    // Numeric fields stay configured, for servers that do not report types
    expect(fields.filter((f) => f.type === 'number').map((f) => f.label)).toEqual(['ip', 'b0', 'power_additional'])
    // Same suggestions as before: only code.name fetches /metadata/<key>
    const suggested = fields.filter((f) => wantsSuggestions(f.key, f.suggestions, resolveFieldType(f.type, undefined)))
    expect(suggested.map((f) => f.key)).toEqual(['code.name'])
  })

  it('leaves type and suggestions unset when not configured', () => {
    const [field] = parseSearchFields(['machine'])
    expect(field).toEqual({ key: 'machine', label: 'machine', type: undefined, suggestions: undefined })
  })

  it('keeps a custom label, type and suggestions', () => {
    expect(
      parseSearchFields([
        { key: 'global_quantities.ip.value', label: 'Plasma current', type: 'number' },
        { key: 'pulse', suggestions: false }
      ])
    ).toEqual([
      { key: 'global_quantities.ip.value', label: 'Plasma current', type: 'number', suggestions: undefined },
      { key: 'pulse', label: 'pulse', type: undefined, suggestions: false }
    ])
  })

  it('allows an empty list', () => {
    expect(parseSearchFields([])).toEqual([])
  })

  it.each([
    ['not a list', 'alias', /must be a list/],
    ['empty key', [''], /entry 1 needs a non-empty "key"/],
    ['object without key', [{ label: 'x' }], /entry 1 needs a non-empty "key"/],
    ['number entry', [42], /entry 1 must be a metadata key/],
    ['bad type', [{ key: 'pulse', type: 'int' }], /"type" must be 'text' or 'number'/],
    ['empty label', [{ key: 'pulse', label: '' }], /"label" must be a non-empty string/],
    ['bad suggestions', [{ key: 'pulse', suggestions: 'yes' }], /"suggestions" must be true or false/],
    ['duplicate key', ['machine', { key: 'machine', label: 'Machine' }], /lists "machine" more than once/]
  ])('rejects %s', (_name, input, message) => {
    expect(() => parseSearchFields(input)).toThrow(message)
  })
})
