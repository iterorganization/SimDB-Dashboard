<!-- eslint-disable vue/valid-v-slot -->
<script setup lang="ts">
import { ref, watch } from 'vue'
import { config } from '../config'
import { fetchJson } from '../utils/utils'
import type { VDataTable } from 'vuetify/components'

import AuthDialog from './AuthDialog.vue'
import DataRow from './DataRow.vue'
import { onMounted } from 'vue'
// import TestDialog from './TestDialog.vue'

type TableHeader = {
  title: string
  align?: 'center' | 'end' | 'start'
  sortable: boolean
  key: string
}

const loading = ref(false)
const expanded = ref([])
const headers = ref<TableHeader[]>([])
const count = ref(0)
const items = ref([])
const page = ref(1)
const pageCount = ref(0)
const dialog = ref(false)
const token = ref<string | null>(null)
const selectedSimulations = ref([])
const sortDesc = ref(true)
const sortBy = ref<string>('')
const sortItems = ref<string[]>(['status', 'run', 'shot'])
const authentication = ref(null)
const selectedServer = ref<string | null>(null)
type AlertType = 'error' | 'success' | 'warning' | 'info' | undefined
const status = ref<{ show: boolean; text: string | null; type: AlertType }>({
  show: false,
  text: null,
  type: undefined
})

const props = defineProps({
  query: String
})
const params = ref<URLSearchParams>(new URLSearchParams(props.query))

onMounted(() => {
  params.value = new URLSearchParams(window.location.search)
  selectedServer.value = params.value.get('__server')
  updateServer().then((_) => {
    doQuery()
  })
})

watch(
  () => props.query,
  (query, _) => {
    selectedSimulations.value = []
    params.value = new URLSearchParams(query)
    selectedServer.value = params.value.get('__server')
    updateServer().then((_) => {
      doQuery()
    })
  }
)

function onlyUnique(value: any, index: any, self: any) {
  return self.indexOf(value) === index
}

function updateServer() {
  const new_server = params.value.get('__server')
  let promise: Promise<void> = Promise.resolve()
  if (new_server) {
    selectedServer.value = new_server
    promise = updateAuth()
  }
  return promise
}

function doQuery() {
  if (Array.from(params.value).length) {
  // if (params.value.size) {
    if (requiresAuth() && !getToken()) {
      dialog.value = true
    } else {
      fetchData('', '')
    }
  } else {
    items.value = []
    count.value = 0
    page.value = 1
    pageCount.value = 0
    return
  }

  sortDesc.value = !Array.from(params.value.keys()).includes('__sort_asc')
  sortItems.value = Array.from(params.value.keys())
    .filter((el) => !el.startsWith('__'))
    .sort()

  let additionalColumns = Array.from(params.value.keys())
    .filter((el) => !el.startsWith('__'))
    .filter((el) => params.value.getAll(el).join(''))
    .filter(onlyUnique)
    .filter((el) => !config.searchOutputColumns.includes(el))
    .filter((el) => el !== 'alias' && el !== 'uuid') // Exclude 'alias' and 'uuid' from additional columns
  let searchColumns: string[] = config.searchOutputColumns.concat(additionalColumns)
  headers.value = searchColumns.map((el: string) => {
      let value = ''
      if (el === 'alias/UUID') {
        value = 'alias' // el
      } else if (el === 'uuid') {
        value = 'uuid.hex'
      } else if (el === 'Upload Date' ){
        value = 'datetime'
      } else {
        value = 'metadata.' + el.replaceAll('.', '_dot_')
      }

      return { title: el.toLabel(), align: 'start', sortable: true, key: value }
    })
  }

function doCompare() {
  window.location.href =
    'compare/?uuid=' +
    selectedSimulations.value.join('&uuid=') +
    '&server=' +
    encodeURIComponent(selectedServer.value ?? '')
}

function getLabel(item: any) {
  return `${item.alias}`
}

function updateAuth(): Promise<void> {
  if (selectedServer.value === null) {
    return Promise.resolve()
  }
  status.value.show = false
  const url = config.rootURL(decodeURIComponent(selectedServer.value))
  return fetch(url)
    .then((response) => response.json())
    .then((data) => {
      authentication.value = data.authentication
    })
    .catch(function (error) {
      status.value.show = true
      status.value.text = error
      status.value.type = 'error'
    })
}

function requiresAuth() {
  if (selectedServer.value !== null && config.serverConfig && selectedServer.value in config.serverConfig) {
    return config.serverConfig[selectedServer.value].requiresAuth;
  }
  return authentication.value !== null && authentication.value !== 'None';
}

function getToken() {
  if (!token.value) {
    token.value = window.sessionStorage.getItem('simdb-token-' + selectedServer.value)
  }
  return token.value
}

// Add these conversion functions
function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryString = atob(base64)
  const bytes = new Uint8Array(binaryString.length)
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i)
  }
  return bytes.buffer
}

function to_f64_array(base64Bytes: string): number[] {
  const buffer = base64ToArrayBuffer(base64Bytes)
  const float64Array = new Float64Array(buffer)

  return Array.from(float64Array)
}

function to_f32_array(base64Bytes: string): number[] {
  const buffer = base64ToArrayBuffer(base64Bytes)
  const float32Array = new Float32Array(buffer)
  return Array.from(float32Array)
}

function to_i32_array(base64Bytes: string): number[] {
  const buffer = base64ToArrayBuffer(base64Bytes)
  const int32Array = new Int32Array(buffer)
  return Array.from(int32Array)
}

function formatNumberWithUnits(num: number): string {
  const absNum = Math.abs(num)
  if (absNum === 0) {
    return '0'
  } else if (absNum >= 1e9) {
    return `${(num / 1e9).toFixed(2)}G`
  } else if (absNum >= 1e6) {
    return `${(num / 1e6).toFixed(2)}M`
  } else if (absNum >= 1e3) {
    return `${(num / 1e3).toFixed(2)}k`
  } else if (absNum >= 1) {
    return num.toFixed(2)
  } else if (absNum >= 1e-3) {
    return `${(num * 1e3).toFixed(2)}m`
  } else if (absNum >= 1e-6) {
    return `${(num * 1e6).toFixed(2)}μ`
  } else if (absNum >= 1e-9) {
    return `${(num * 1e9).toFixed(2)}n`
  } else if (absNum >= 1e-12) {
    return `${(num * 1e12).toFixed(2)}p`
  } else {
    return num.toExponential(2)
  }
}

function convertNumpyValue(value: any): any {
  if (value && typeof value === 'object' && value._type === 'numpy.ndarray') {
    try {
      let array: number[]
      switch (value.dtype) {
        case 'float64':
          array = to_f64_array(value.bytes)
          break
        case 'float32':
          array = to_f32_array(value.bytes)
          break
        case 'int32':
          array = to_i32_array(value.bytes)
          break
        default:
          return `[Array: ${value.dtype}]`
      }

      if (array.length === 1) {
        return `${formatNumberWithUnits(array[0])}`
      }
      else{
        const min = Math.min(...array)
        const max = Math.max(...array)
        const count = array.length
        const range = max - min
        return `${formatNumberWithUnits(min)} ↔ ${formatNumberWithUnits(max)} (Δ${formatNumberWithUnits(range)})`
      }
    } catch (error) {
      console.error('Error converting numpy array:', error)
      return `[Error converting ${value.dtype} array]`
    }
  }
  return value
}

function fetchData(username: string, password: string) {
  dialog.value = false
  if (!params.value) {
    return
  }
  loading.value = true
  const args: { headers: { [key: string]: any } } = {
    headers: { 'simdb-result-limit': 0, 'simdb-page': page.value }
  }
  if (sortBy.value) {
    args.headers['simdb-sort-by'] = sortBy.value
    args.headers['simdb-sort-asc'] = !sortDesc.value
  }
  if (requiresAuth()) {
    if (getToken()) {
      args.headers['Authorization'] = 'JWT-Token ' + token.value
    } else {
      args.headers['Authorization'] = 'Basic ' + btoa(username + ':' + password)
    }
  }
  const new_params = new URLSearchParams(params.value)
  const keys: string[] = Array.from(new_params.keys())
  var has_value = false
  for (let key of keys) {
    if (key.startsWith('__')) {
      new_params.delete(key)
    }
    if(key.match("value"))
    {
      has_value = true
    }  
  }

  if (has_value === true){
    new_params.append("time","")
  }
  if (selectedServer.value === null) {
    return
  }
  const url = config.rootAPI(decodeURIComponent(selectedServer.value))
  status.value.show = false

  const search = (p: URLSearchParams) =>
    fetchJson(url + '/simulations?' + p.toString(), args).then((response) => {
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`)
      }
      return response.json()
    })

  // The server ANDs constraints, so "alias or UUID contains X" needs a second
  // search with uuid=in:X when X could be part of a UUID (hex digits/dashes).
  let uuid_params: URLSearchParams | null = null
  const alias = new_params.get('alias')
  if (alias?.startsWith('in:') && /^[0-9a-f-]+$/i.test(alias.slice(3))) {
    uuid_params = new URLSearchParams(new_params)
    uuid_params.delete('alias')
    uuid_params.append('uuid', alias)
  }
  // Some SimDB servers fail on uuid=in:<full UUID>; eq gives the same result.
  for (const p of [new_params, uuid_params]) {
    const v = p?.get('uuid')
    if (p && v?.startsWith('in:') && /^[0-9a-f]{32}$/i.test(v.slice(3).replace(/-/g, ''))) {
      p.set('uuid', 'eq:' + v.slice(3))
    }
  }

  Promise.all([
    search(new_params),
    // Extra search: if it fails, show the alias results only
    uuid_params ? search(uuid_params).catch(() => null) : null
  ])
    .then(([data, alt]: any[]) => {
      if (alt) {
        const seen = new Set(data.results.map((r: any) => r.uuid.hex))
        data.results.push(...alt.results.filter((r: any) => !seen.has(r.uuid.hex)))
        data.count = data.results.length
      }
      items.value = data.results.map((el: any) => {
        // Adding a version of the metadata so that the table can dynamically read
        el.metadata.forEach((m: any) => {
          const convertedValue = convertNumpyValue(m.value)
          el.metadata[m.element.replaceAll('.', '_dot_')] = convertedValue
          // el.metadata[m.element.replaceAll('.', '_dot_')] = m.value
        })
        return el
      })
      // comp.items = data.results;
      count.value = data.count
      page.value = data.page
      pageCount.value = Math.ceil(data.count / 10)
    })
    .catch(function (error) {
      status.value.show = true
      // For more specific error handling:
      if (error.message.includes('NetworkError when attempting to fetch resource.') || error.message.includes('JSON.parse: unexpected character at line 1 column 1 of the JSON data')) {
        status.value.text = 'Search failed: Invalid query parameters. Please check your search criteria and try again.'
      } else if (error.message.includes('400')) {
        status.value.text = 'Bad request: Please verify your search parameters.'
      } else if (error.message.includes('500')) {
        status.value.text = 'Server error: Please try again or contact support.'
      } else {
        status.value.text = error.message
      }
      status.value.type = 'error'
      // Auto-hide the status message after 5 seconds
      setTimeout(() => {
        status.value.show = false
        status.value.text = ''
        status.value.type = undefined
      }, 5000)
    })
    .finally(function () {
      loading.value = false
    })
}

function getAlias(item: any) : string {
  // if (item.alias != 'None' && item.alias != null)
  // {
  //   return item.alias
  // } else{
  //   return getHex(item)
  // }
  return (typeof item === 'object' && item.alias) || getHex(item)
  // return typeof(item) === 'object' && 'alias' in item && item.alias
}

function getDatetime(item: any) : string {
  return typeof(item) === 'object' && 'datetime' in item && item.datetime
}

function getHex(item: any) : string {
  return typeof(item) === 'object' && 'uuid' in item && item.uuid.hex
}

function getMetadata(item: any) : any[] {
  return typeof(item) === 'object' && 'metadata' in item && item.metadata
}
</script>
<template>
  <AuthDialog
    :server="selectedServer"
    v-model="dialog"
    @ok="fetchData"
    @error="dialog = false"
  ></AuthDialog>
  <div>
    <v-row dense>
      <v-col cols="12">
        <v-alert variant="text" :value="status.show" :type="status.type">{{ status.text }}</v-alert>
      </v-col>
    </v-row>
    <v-data-table
      v-model="selectedSimulations"
      :items="items"
      :headers="headers"
      item-value="uuid.hex"
      v-model:expanded="expanded"
      single-expand="true"
      show-select
      show-expand
    >
      <template #top>
        <v-card fluid class="d-flex align-center" flat tile>
          <v-toolbar-title>Search Results</v-toolbar-title>
          <v-spacer></v-spacer>
          <v-btn dense variant="text" @click="doCompare" :disabled="selectedSimulations.length < 2">
            Compare
          </v-btn>
        </v-card>
      </template>
      <template #[`item.alias`]="{ item }">
        <a :href="'uuid/' + getHex(item) + '?server=' + encodeURIComponent(selectedServer ?? '')" @click.stop="">{{
          getAlias(item)
        }}</a>
      </template>
      <template #[`item.datetime`]="{ item }">
        {{ new Date(getDatetime(item)).toUTCString() }}
      </template>
      <template #expanded-row="{ columns, item }">
        <tr>
          <td :colspan="columns.length">
            <v-table>
              <thead>
                <tr>
                  <th>Key</th>
                  <th>Value</th>
                </tr>
              </thead>
              <tbody>
                <DataRow
                  v-for="(field, index) in getMetadata(item)"
                  :key="index"
                  :name="field.element === 'code.name' ? 'Code Name' : field.element"
                  :value="field.value"
                  :index="index"
                  :data="getMetadata(item)"
                  :server="selectedServer"        
                  :meta_name="field.element"
                  :showRemoveButton="false"
                >
                </DataRow>
              </tbody>
            </v-table>
          </td>
        </tr>
      </template>
    </v-data-table>
    <v-overlay :value="loading">
      <v-progress-circular indeterminate size="64"></v-progress-circular>
    </v-overlay>
  </div>
</template>
