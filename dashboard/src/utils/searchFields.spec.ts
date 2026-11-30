import { describe, expect, it } from 'vitest'
import { defaultSearchFields, parseSearchFields } from './searchFields'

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
    // Same suggestions as before: only code.name fetches /metadata/<key>
    expect(fields.filter((f) => f.suggestions).map((f) => f.key)).toEqual(['code.name'])
    expect(fields.filter((f) => f.type === 'number').map((f) => f.label)).toEqual(['ip', 'b0', 'power_additional'])
  })

  it('turns a plain key into a text field labelled with the key', () => {
    expect(parseSearchFields(['machine'])).toEqual([
      { key: 'machine', label: 'machine', type: 'text', suggestions: true }
    ])
  })

  it('keeps a custom label, type and suggestions', () => {
    expect(
      parseSearchFields([
        { key: 'global_quantities.ip.value', label: 'Plasma current', type: 'number' },
        { key: 'pulse', suggestions: false }
      ])
    ).toEqual([
      { key: 'global_quantities.ip.value', label: 'Plasma current', type: 'number', suggestions: false },
      { key: 'pulse', label: 'pulse', type: 'text', suggestions: false }
    ])
  })

  it('does not fetch suggestions for alias and description by default', () => {
    expect(parseSearchFields(['alias', 'description']).map((f) => f.suggestions)).toEqual([false, false])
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
