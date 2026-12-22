<!-- eslint-disable no-prototype-builtins -->
<script setup lang="ts">
import { ref, watch } from 'vue'
import { to_i32_array, to_f32_array, to_f64_array } from '../common'
import { config } from '../config'

import PlotlyLoader from './PlotlyLoader.vue'
import { truncateSummary } from '../utils/utils'

type Data = { element: string; value: any }
type UUIDValue = { _type: string; hex: string }
type NumpyValue = { _type: string; bytes: string; dtype: string }
type RangeValue = { min: number; max: number }
type Trace = { name: string; x?: number[]; y: number[] }

const props = defineProps<{
  name: string
  value?: number | string | NumpyValue | UUIDValue | RangeValue
  index: number
  data: Data[]
  server: string | null
  meta_name: string
  simId?: string
  showRemoveButton?: boolean
}>()

const emit = defineEmits(['remove'])

type QuantityData = {
  name: string
  units: string
  data: any
}

// API response shape matching ImasDataResponse from the backend
type ApiResult = {
  simulation?: string
  file_uuid?: string
  path?: string
  occurrence?: number
  field: QuantityData
  coordinates: QuantityData[]
}

const fetchedValue = ref<ApiResult | null>(null)
const isFetching = ref(false)
const fetchError = ref<string | null>(null)
let currentAbortController: AbortController | null = null

/** metadata keys are stored in the database as dot-separated strings, 
 *  and without summary prefix(ids)
 */
function toDataPath(metaName: string): string {
  const name = metaName.startsWith('summary.') ? metaName.substring(8) : metaName
  return 'summary/' + name.replace(/\./g, '/')
}

function getMetadataDdVersion(): string {
  const version = props.data.find(
    (item) => item.element === 'metadata_dd_version'
  )?.value as string | undefined
  return version === undefined ? '4.1.0' : version
}

async function fetchData() {
  if (!props.simId || !props.server) return

  const server = decodeURIComponent(props.server)

  // abort any in-flight request before starting a new one
  if (currentAbortController) currentAbortController.abort()
  currentAbortController = new AbortController()
  const signal = currentAbortController.signal

  isFetching.value = true
  fetchError.value = null
  fetchedValue.value = null
  try {
    const ddVersion = encodeURIComponent(getMetadataDdVersion())
    const url = `${config.dataAPI(server)}/simulation/${props.simId}/data?path=${encodeURIComponent(toDataPath(props.meta_name))}&dd_version=${ddVersion}`
    const resp = await fetch(url, { signal })
    if (!resp.ok) {
      // Prefer the server's own error message, e.g. {"error": "..."}
      let error: string | undefined
      try {
        error = (await resp.json())?.error
      } catch { /* non-JSON body */ }
      // 404 without an error body: the server has no /data endpoint -> not an error, fall back
      // 404 with an error body (e.g. "has no IMAS output files") -> thrown below and shown as an error
      if (resp.status === 404 && !error) {
        fetchedValue.value = isNumpyMetadataArray()
          ? { field: { name: props.meta_name, units: '', data: props.value }, coordinates: [] }
          : null
        return
      }
      throw new Error(`HTTP ${resp.status}: ${error ?? resp.statusText}`)
    }
    fetchedValue.value = await resp.json()
  } catch (err: any) {
    if (err?.name === 'AbortError') return 
    // Show fetch errors from the simdb server
    fetchError.value = err instanceof Error ? err.message : 'Failed to load data'
  } finally {
    isFetching.value = false
  }
}

function isNumpyArray(val: any): boolean {
  return val !== null && typeof val === 'object' && val._type === 'numpy.ndarray'
}

function toNumberArray(val: any): number[] {
  if (Array.isArray(val)) return val as number[]
  if (isNumpyArray(val)) {
    if (val.dtype === 'int32') return Array.from(to_i32_array(val.bytes))
    if (val.dtype === 'float32') return Array.from(to_f32_array(val.bytes))
    if (val.dtype === 'float64') return Array.from(to_f64_array(val.bytes))
  }
  return []
}

function getFetchedTraces(): Trace[] {
  if (!fetchedValue.value) return []
  const fieldData = fetchedValue.value.field?.data
  const yArr = toNumberArray(fieldData)
  if (yArr.length === 0) return []
  const trace: Trace = { name: props.name, y: yArr }
  const coordData = fetchedValue.value.coordinates?.[0]?.data
  if (coordData !== null && coordData !== undefined) {
    const xArr = toNumberArray(coordData)
    if (xArr.length === yArr.length) trace.x = xArr
  }
  return [trace]
}

/** Label for x-axis */
function getCoordinateLabel(): string {
  const coord = fetchedValue.value?.coordinates?.[0]
  if (!coord) return ''
  const name = coord.name.replace(/^summary\//, '')
  return coord.units ? `${name} [${coord.units}]` : name
}

/** Label for y-axis  */
function getFieldLabel(): string {
  const field = fetchedValue.value?.field
  if (!field) return props.meta_name
  const name = field.name.replace(/^summary\//, '')
  return field.units ? `${name} [${field.units}]` : name
}

function isFetchedArray(): boolean {
  if (!fetchedValue.value) return false
  const v = fetchedValue.value.field?.data
  return Array.isArray(v) || isNumpyArray(v)
}

function processValue(value: any) {
  if (value !== 0 && !value) {
    return 'No data available.'
  }
  
  // lists as plain text
  if (Array.isArray(value)) return value.join(', ')

  if (value && typeof value === 'object' && 'min' in value && 'max' in value) {
    if (value.min === value.max) return `${value.min}`
    return `Range: [${value.min}, ${value.max}]`
  }
  
  if (value.hasOwnProperty('_type') && value._type === 'numpy.ndarray') {
    if (value.dtype === 'int32') {
      return to_i32_array(value.bytes)
    } else if (value.dtype === 'float32') {
      return to_f32_array(value.bytes)
    } else if (value.dtype === 'float64') {
      return to_f64_array(value.bytes)
    } else {
      return 'Unknown data type: ' + value.dtype
    }
  }
  return value
}

function isNumpyMetadataArray(): boolean {
  return !!(
    props.value &&
    typeof props.value === 'object' &&
    '_type' in props.value &&
    (props.value as NumpyValue)._type === 'numpy.ndarray'
  )
}

function isRangeValue(): boolean {
  return !!(
    props.value &&
    typeof props.value === 'object' &&
    'min' in props.value &&
    'max' in props.value
  )
}

/** Range with min == max: one value, nothing to plot */
function isSingleValueRange(): boolean {
  return isRangeValue() && (props.value as RangeValue).min === (props.value as RangeValue).max
}

function isXML() {
  return typeof props.value === 'string' && props.value.startsWith('<?xml')
}

function isArray() {
  // Check if it's a numpy array (compatibility with old database)
  if (
    props.value &&
    typeof props.value === 'object' &&
    '_type' in props.value &&
    props.value._type === 'numpy.ndarray' &&
    props.name !== 'time'
  ) {
    return true
  }
  
  // Check if it's a range object 
  // Arrays are stored as { min: value, max: value } in metadata
  if (
    props.value &&
    typeof props.value === 'object' &&
    'min' in props.value &&
    'max' in props.value &&
    props.name !== 'time'
  ) {
    return true
  }
  
  return false
}

function isUUID() {
  return (
    props.value &&
    typeof props.value === 'object' &&
    '_type' in props.value &&
    props.value._type === 'uuid.UUID'
  )
}

function isShortString() {
  return props.value && props.value.toString && props.value.toString().length < 20
}

function getHex(value: number | string | NumpyValue | UUIDValue | RangeValue | undefined): string {
  return (value && typeof value === 'object' && 'hex' in value) ? value.hex : '';
}

// Keep the current server in links to other simulations
function serverQuery(): string {
  return props.server ? '?server=' + encodeURIComponent(props.server) : ''
}

// replaces / replaced_by refer to another simulation, by alias or by UUID
// (string or {_type: 'uuid.UUID', hex}). It may not exist on this server.
const SIMULATION_REFS = ['replaces', 'replaced_by']

type SimulationRef = { state: 'checking' | 'found' | 'missing'; text: string; href?: string }
const simulationRef = ref<SimulationRef | null>(null)

function isSimulationRef(): boolean {
  return SIMULATION_REFS.includes(props.meta_name) && refId() !== ''
}

function refId(): string {
  if (isUUID()) return getHex(props.value)
  return typeof props.value === 'string' ? props.value.trim() : ''
}

// Look the simulation up: link it by alias (UUID if it has none) only if it exists
async function resolveSimulationRef() {
  const id = refId()
  simulationRef.value = { state: 'checking', text: id }
  if (!props.server) return
  try {
    const url = config.rootAPI(decodeURIComponent(props.server)) + '/simulation/' + encodeURIComponent(id)
    const resp = await fetch(url)
    if (id !== refId()) return // value changed meanwhile
    if (!resp.ok) {
      simulationRef.value = { state: 'missing', text: id }
      return
    }
    const data = await resp.json()
    const alias: string | null = data?.alias || null
    const hex: string = getHex(data?.uuid) || id.replace(/-/g, '')
    const path = alias ? '/alias/' + encodeURIComponent(alias) : '/uuid/' + hex
    simulationRef.value = { state: 'found', text: alias ?? hex, href: '/' + config.prefix + path + serverQuery() }
  } catch {
    simulationRef.value = { state: 'missing', text: id }
  }
}

function handleRemove() {
  emit('remove', props.index)
}

watch(
  [() => props.value, () => props.simId, () => props.server, () => props.meta_name],
  () => {
    fetchedValue.value = null
    fetchError.value = null
    if (isArray() && !isSingleValueRange()) fetchData()
    simulationRef.value = null
    if (isSimulationRef()) resolveSimulationRef()
  },
  { immediate: true }
)
</script>

<template>
  <tr>
    <td style="min-width: 25em">{{ name }}</td>
    <td style="min-width: 35em">
      <v-container style="width: 70%;white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;" class="ml-0">
        <template v-if="isXML()">
          <v-card height="400px" class="scroll">
            <pre style="max-height: 400px"
              >{{ value }}
            </pre>
          </v-card>
        </template>
        <template v-else-if="isArray()">
          <!-- only render text for range values; numpy arrays are shown via the plot below -->
          <span v-if="isRangeValue()" style="white-space: pre-wrap">{{ processValue(value) }}</span>
        </template>
        <template v-else-if="isSimulationRef() && simulationRef">
          <a v-if="simulationRef.state === 'found'" :href="simulationRef.href" :title="'Open simulation ' + simulationRef.text">{{
            simulationRef.text
          }}</a>
          <span v-else-if="simulationRef.state === 'missing'" title="This simulation is not available on this server">
            {{ simulationRef.text }} <span class="text-medium-emphasis">(not available)</span>
          </span>
          <span v-else>{{ simulationRef.text }}</span>
        </template>
        <template v-else-if="isUUID()">
          <a :href="'/' + config.prefix + '/uuid/' + getHex(value) + serverQuery()" :title="getHex(value)">{{ getHex(value) }}</a>
        </template>
        <template v-else-if="isShortString()">
          <a :href="'/' + config.prefix + '/?__server=' + server + '&' + meta_name + '=eq:' + value">{{
            processValue(value)
          }}</a>
        </template>
        <template v-else-if="value !== null && value !== undefined">
          <span style="white-space: pre-wrap">
            {{ processValue(value) }}
          </span>
        </template>
        <template v-else> No data available. </template>
        <PlotlyLoader
          v-if="isFetchedArray()"
          :id="'plot' + index"
          :traces="getFetchedTraces()"
          :ylabel="getFieldLabel()"
          :xlabel="getCoordinateLabel()"
        ></PlotlyLoader>
        <!-- show fetch error -->
        <span v-if="fetchError" class="text-error text-caption ml-1" :title="fetchError">{{ fetchError }}</span>
        <v-progress-circular
          v-if="isFetching"
          class="ml-2"
          indeterminate
          size="14"
          width="2"
        ></v-progress-circular>
      </v-container>
    </td>
    <td v-if="showRemoveButton !== false" style="width: 1em; text-align: center;">
      <v-btn
        icon
        size="x-small"
        variant="text"
        color="error"        
        title="Remove metadata"
        @click="handleRemove"
      >      
        <v-icon size="large">mdi-minus-box</v-icon>
      </v-btn>
    </td>
  </tr>
</template>
