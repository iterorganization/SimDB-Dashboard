<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { config } from '../config'
import { fetchJson, truncateSummary } from '../utils/utils'
import {
  defaultComparator,
  metadataKeyTypes,
  resolveFieldType,
  wantsSuggestions,
  type SearchField,
  type SearchFieldType
} from '../utils/searchFields'

type SearchEntry = {
  name: string
  display: string
  value: string | null
  comparator: string
  hover: boolean
  items: string[]
  // Configured fields: config type, else server type, else text.
  // "+" filters: server type, unset when unknown or mixed.
  type?: SearchFieldType
  suggestions?: boolean
  // Configured fields only: the settings from config.searchFields
  configuredType?: SearchFieldType
  configuredSuggestions?: boolean
  // Configured fields only: comparator is still the type's default (not set
  // from the URL or by the user), so it follows the type once it is known
  autoComparator?: boolean
}

const servers = config.servers
const serverItems = servers.map((s: string) => ({ title: config.serverLabel(s), value: s }))

// Form fields of a server (serverConfig[server].searchFields, else searchFields)
function makeSearchEntries(server: string): SearchEntry[] {
  return (config.searchFieldsFor(server) as SearchField[]).map((field) => {
    // Until the server types are loaded (see applyFieldTypes)
    const type = resolveFieldType(field.type, undefined)
    return {
      name: field.key,
      display: field.label,
      value: null,
      comparator: defaultComparator(type),
      hover: false,
      items: [],
      type,
      suggestions: wantsSuggestions(field.key, field.suggestions, type),
      configuredType: field.type,
      configuredSuggestions: field.suggestions,
      autoComparator: true
    }
  })
}

const searchFields = ref<SearchEntry[]>(makeSearchEntries(config.defaultServer))
// Server whose field list searchFields shows
let fieldsServer = config.defaultServer

const comparators = [
  {value:'eq',title:"Equal to"},
  {value:'ne',title:"Not equal to"},
  {value:'in',title:"Contains"},
  {value:'ni',title:"Does not contain"},
  {value:'gt',title:"Greater than"},
  {value:'ge',title:"Greater than or equal to"},
  {value:'lt',title:"Less than"},
  {value:'le',title:"Less than or equal to"},
  {value:'ale',title:"Any less than or equal to"},
  {value:'alt',title:"Any less than"},
  {value:'agt',title:"Any greater than"},
  {value:'age',title:"Any greater than or equal to"},
  {value:'exist',title:"Exists (any value)"},
]

const string_comparators = [
  {value:'eq',title:"Equal to"},
  {value:'ne',title:"Not equal to"},
  {value:'in',title:"Contains"},
  {value:'ni',title:"Does not contain"},
  {value:'exist',title:"Exists (any value)"},
]

const isLoading = ref<boolean>(true)
const items = ref<{ value: string, text: string }[]>([])
const itemsFor = ref<{ [key: string]: string[] }>({})
const wildSearch = ref<SearchEntry[]>([])
// Search type of each metadata key, from the server's /metadata
let keyTypes = new Map<string, SearchFieldType>()
const selectedServer = ref<string>(config.defaultServer)
const errorMessage = ref('')
const showError = ref(false)

type AlertType = 'error' | 'success' | 'warning' | 'info' | undefined
const status = ref<{ show: boolean; text: string | null; type: AlertType }>({
  show: false,
  text: null,
  type: undefined
})

const helpText = function (item: string) {
  const help: { [key: string]: string } = {
    eq: 'Equal to',
    ne: 'Not equal to',
    in: 'Contains',
    ni: 'Does not contain',
    gt: 'Greater than',
    ge: 'Greater than or equal to',
    lt: 'Less than',
    le: 'Less than or equal to',
    ale:'Any less than or equal to',
    alt:'Any less than',
    agt:'Any greater than',
    age:'Any greater than or equal to',
    exist:'Has this metadata key, whatever its value',
  }
  return help[item]
}

// Tooltip of a configured field: the metadata key it searches on
const fieldTooltip = function (item: SearchEntry) {
  return item.name === 'alias' ? 'Simulation alias or UUID' : item.name
}

const shouldShow = servers.length > 1

onMounted(() => {
  let params = new URLSearchParams(window.location.search);
  let keys = new Set(params.keys());
  for (let key of keys) {
    if (key.startsWith('__')) {
      continue;
    }
    for (let value of params.getAll(key)) {
      let idx = value.search(':');
      if (idx >= 0) {
        let comp = value.substring(0, idx);
        let name = value.substring(idx + 1);
        setField(key, comp, name);
      } else {
        setField(key, "eq", value);
      }
    }
  }
  if (wildSearch.value.length === 0) {
    wildSearch.value = [];
  }
  setItems();
})

function setField(name: string, comp: string, value: string) {
  if (!value && comp !== 'exist') {
    return;
  }
  let found = false;
  // A uuid in the URL fills the alias/uuid field (when configured)
  const target = name === 'uuid' ? 'alias' : name;
  for (let i = 0; i < searchFields.value.length; i++) {
    if (searchFields.value[i].name === target && (!searchFields.value[i].value || name === 'uuid')) {
      searchFields.value[i].comparator = comp;
      searchFields.value[i].autoComparator = false;
      searchFields.value[i].value = value;
      found = true;
      break;
    }
  }
  if (found) {
    return;
  }
  wildSearch.value.push({name: name, display: name.toLabel(), value: value, comparator: comp, hover: false, items: []});
}

function addSearch() {
  wildSearch.value.push({
    name: '',
    display: '',
    value: null,
    comparator: 'eq',
    hover: false,
    items: []
  })
}

function deleteSearch(index: number) {
  wildSearch.value.splice(index, 1)
}

function clearSearch() {
  for (let i = 0; i < searchFields.value.length; i++) {
    searchFields.value[i].value = null
    searchFields.value[i].comparator = defaultComparator(searchFields.value[i].type)
    searchFields.value[i].autoComparator = true
  }
  for (let i = 0; i < wildSearch.value.length; i++) {
    wildSearch.value[i].value = null
    wildSearch.value[i].comparator = defaultComparator(wildSearch.value[i].type)
  }
}

// A key was picked in a "+" filter: use its type and default comparator
function keyPicked(item: SearchEntry) {
  item.type = item.name ? keyTypes.get(item.name) : undefined
  item.comparator = defaultComparator(item.type)
  loadFilterSuggestions(item)
}

// "+" filter: suggestions as for configured fields (text keys, not alias/description)
function loadFilterSuggestions(item: SearchEntry) {
  const name = item.name
  if (!name || name in itemsFor.value) return
  if (!wantsSuggestions(name, undefined, item.type ?? 'text')) {
    itemsFor.value[name] = []
    return
  }
  loadKeySuggestions(serverAPI(), name)
}

function serverAPI(): string {
  return config.rootAPI(decodeURIComponent(selectedServer.value))
}

// Resolve the type of each configured field once the server types are known:
// configured type, else server type, else text
function applyFieldTypes() {
  for (const field of searchFields.value) {
    const server = keyTypes.get(field.name)
    if (field.configuredType && server && field.configuredType !== server) {
      console.warn(
        `searchFields: "${field.name}" is configured as ${field.configuredType}, the server reports ${server}`
      )
    }
    const type = resolveFieldType(field.configuredType, server)
    field.type = type
    if (field.autoComparator) {
      field.comparator = defaultComparator(type)
    }
    field.suggestions = wantsSuggestions(field.name, field.configuredSuggestions, type)
  }
}

// Another server can have its own field list: switch to it, keeping what was
// typed in fields that both lists have
function useServerFields(server: string) {
  if (server === fieldsServer) return
  fieldsServer = server
  const previous = new Map(searchFields.value.map((entry) => [entry.name, entry]))
  searchFields.value = makeSearchEntries(server).map((entry) => {
    const old = previous.get(entry.name)
    if (!old) return entry
    return { ...entry, value: old.value, comparator: old.comparator, autoComparator: old.autoComparator }
  })
}

function setItems() {
  status.value.show = false
  useServerFields(selectedServer.value)
  // Suggestions are per server
  itemsFor.value = {}
  const url = serverAPI()
  // The field types (and so the suggestions) depend on /metadata
  loadMetadataKeys(url).finally(() => {
    applyFieldTypes()
    loadSuggestions(url)
    for (const item of wildSearch.value) loadFilterSuggestions(item)
  })
}

function loadSuggestions(url: string) {
  for (const field of searchFields.value) {
    if (field.suggestions) {
      loadKeySuggestions(url, field.name)
    } else {
      itemsFor.value[field.name] = []
    }
  }
}

// Existing values of a key, from /metadata/<key>. Suggestions are optional:
// a key unknown to this server just gives none.
function loadKeySuggestions(url: string, name: string) {
  fetch(url + '/metadata/' + name)
    .then((response) => (response.ok ? response.json() : []))
    .then((data) => {
      // Ignore answers from a server that is no longer selected
      if (url === serverAPI()) itemsFor.value[name] = Array.isArray(data) ? data : []
    })
    .catch((error) => {
      console.warn('No suggestions for ' + name + ':', error)
      if (url === serverAPI()) itemsFor.value[name] = []
    })
}

// Metadata keys for the "+" filters, and the type of each key
function loadMetadataKeys(url: string): Promise<void> {
  keyTypes = new Map()
  // fetchJson throws on HTTP errors, so the server's message is shown
  return fetchJson(url + '/metadata')
    .then((data) => {
      // A key with values of several types is listed once per type
      const names: string[] = Array.from(new Set(data.map((el: any) => el.name)))
      items.value = names.map((name) => ({ value: name, text: name }))
      keyTypes = metadataKeyTypes(data)
      // "+" filters from the URL keep their comparator, but get their type
      for (const item of wildSearch.value) {
        item.type = keyTypes.get(item.name)
      }
      isLoading.value = false
    })
    .catch(function (error) {
      status.value.show = true
      status.value.text = error.message
      status.value.type = 'error'
    })
}

function getQueryPath() {
  return (
    '?__server=' +
    encodeURIComponent(selectedServer.value) +
    '&' +
    config.searchOutputFields.join('&') +
    '&' +
    getQuery()
  )
}

// UUID helper functions at the top of your script
function isValidUUID(value: string): boolean {
  if (!value || typeof value !== 'string') return false

  // Remove dashes and check if it's 32 hex characters
  const cleanUUID = value.replace(/-/g, '').toLowerCase()
  return cleanUUID.length === 32 && /^[0-9a-f]{32}$/i.test(cleanUUID)
}

function getQuery() {
  let args = []
  for (let i = 0; i < searchFields.value.length; i++) {
    const name = searchFields.value[i].name
    const comp = searchFields.value[i].comparator + ':'
    const value = searchFields.value[i].value
    if (comp === 'exist:') {
      args.push(name + '=exist:')
      continue
    }
    if (value !== null) {
      if (value.toString().indexOf(':') >= 0){
        displayError('Invalid search character ":" in ' + value)
        return ''
      }

      if(name === 'alias'){
        if (isValidUUID(value.toString())){
          // A full UUID: eq/ne give the same result as in/ni, and some SimDB
          // servers fail on uuid=in:<full UUID>
          const uuidComp = comp === 'in:' ? 'eq:' : comp === 'ni:' ? 'ne:' : comp
          args.push('uuid' + '=' + uuidComp + value)
        }
        else{
          args.push(name + '=' + comp + value)
        }
      }
      else
      if (value.trim) {
        args.push(name + '=' + comp + value.trim())
      } else {
        args.push(name + '=' + comp + value)
      }
    }
  }
  for (let i = 0; i < wildSearch.value.length; i++) {
    const name = wildSearch.value[i].name
    const comp = wildSearch.value[i].comparator + ':'
    const value = wildSearch.value[i].value
    if (name && comp === 'exist:') {
      args.push(name + '=exist:')
      continue
    }
    if (name && value) {
      if (value.toString().indexOf(':') >= 0){
        displayError('Invalid search character ":" in ' + value)
        return ''
      }
      if (value.trim) {
        args.push(name + '=' + comp + value.trim())
      } else {
        args.push(name + '=' + comp + value)
      }
    }
  }
  return args.join('&')
}

// "exist" takes no value: clear the value box
function onComparator(item: SearchEntry) {
  if (item.comparator === 'exist') item.value = null
}

function displayError(message: string) {
  errorMessage.value = message
  showError.value = true
  setTimeout(() => {
    showError.value = false
    errorMessage.value = ''
  }, 5000)
}
</script>

<template>
  <div>
    <v-row dense>
      <v-col cols="12" v-if="shouldShow">
        <v-select
          filled
          :items="serverItems"
          v-model="selectedServer"
          label="SimDB Server"
          hide-details
          @update:model-value="setItems"
        ></v-select>
      </v-col>
    </v-row>
    <v-row dense>
      <v-col cols="12">
        <v-alert variant="text" :value="status.show" :type="status.type">{{ status.text }}</v-alert>
      </v-col>
    </v-row>
    <v-divider></v-divider>
    <v-row dense v-for="item in searchFields" :key="item.name" align="center">
      <v-col cols="6">
        <v-tooltip bottom>
          <template v-slot:activator="{ props }">
            <p v-bind="props" :for="item.name" style="cursor: help;">
              {{ item.display }}
            </p>
          </template>
          <span>{{ fieldTooltip(item) }}</span>
        </v-tooltip>
      </v-col>
      <v-col cols="2" class="p-0" style="padding-right: 0">
        <v-select
          dense
          filled
          hide-details
          :items="item.type === 'number' ? comparators : string_comparators"
          v-model="item.comparator"
          @update:model-value="item.autoComparator = false; onComparator(item)"
          @mouseover="item.hover = true"
          @mouseleave="item.hover = false"
          item-title="title"
          item-value="value"
          style="font-size: 0.7em"
        >
        <template v-slot:selection="{ item }">
            {{ item.raw.value }}
          </template>
          <template v-slot:item="{ props, item }">
            <v-list-item v-bind="props" :title="item.raw.title" :subtitle="item.raw.value">
            </v-list-item>
          </template>
        </v-select>
        <v-card v-if="item.hover" style="position: absolute; padding: 0.2em">{{
          helpText(item.comparator)
        }}</v-card>
      </v-col>
      <v-col cols="4" class="p-0" style="padding-left: 0">
        <v-combobox
          clearable
          v-model="item.value"
          :items="itemsFor[item.name]"
          dense
          filled
          hide-details
          :disabled="item.comparator === 'exist'"
          :loading="!itemsFor[item.name] && item.comparator !== 'exist'"
        ></v-combobox>
      </v-col>
    </v-row>
    <v-row dense v-for="(item, index) in wildSearch" :key="index" align="center">
      <v-col cols="6">
        <v-autocomplete
          auto-select-first
          clearable
          v-model="item.name"
          item-title="text"
          item-value="value"
          :items="items"
          dense
          filled
          no-data-text="No metadata available with given input"
          :loading="isLoading"
          @update:model-value="keyPicked(item)"
          hide-details
          style="white-space: nowrap;"
        >
        </v-autocomplete>
      </v-col>
      <v-col cols="2" class="p-0" style="padding-right: 0">
        <v-select
          dense
          filled
          hide-details
          @mouseover="item.hover = true"
          @mouseleave="item.hover = false"
          item-title="title"
          item-value="value"
          :items="item.type === 'text' ? string_comparators : comparators"
          v-model="item.comparator"
          @update:model-value="onComparator(item)"
          style="font-size: 0.7em"
        >
        <template v-slot:selection="{ item }">
            {{ item.raw.value }}
          </template>
          <template v-slot:item="{ props, item }">
            <v-list-item v-bind="props" :title="item.raw.title" :subtitle="item.raw.value">
            </v-list-item>
          </template>
        </v-select>
        <v-card v-if="item.hover" style="position: absolute; padding: 0.2em">{{
          helpText(item.comparator)
        }}</v-card>
      </v-col>
      <v-col cols="3" style="padding: 0">
        <v-combobox
          clearable
          v-model="item.value"
          :items="itemsFor[item.name] ?? []"
          dense
          filled
          hide-details
          :disabled="item.comparator === 'exist'"
        ></v-combobox>
      </v-col>
      <v-col cols="1">
        <v-btn @click="deleteSearch(index)" block small variant="text" style="padding: 0">
          <v-icon color="blue-grey">mdi-minus-box</v-icon>
        </v-btn>
      </v-col>
    </v-row>
    <v-row dense class="d-flex flex-row-reverse">
      <v-card tile flat dense class="mt-2 mb-2" style="padding: 0">
        <v-btn @click="addSearch" class="p-0" small variant="text" dense>
          <v-icon color="blue-grey">mdi-plus</v-icon>
        </v-btn>
        <v-spacer></v-spacer>
      </v-card>
    </v-row>
    <v-row dense>
      <v-divider></v-divider>
    </v-row>
    <v-row dense>
      <v-card tile flat dense class="d-flex flex-row-reverse p-0 mt-2">
        <v-btn @click="$emit('search', getQueryPath())">
          <template v-if="getQuery().length == 0"> Show All </template>
          <template v-else>
            Search
            <v-icon>mdi-database-search</v-icon>
          </template>
        </v-btn>
        <v-btn @click="clearSearch" class="mr-1" :disabled="getQuery().length == 0"> Clear </v-btn>
      </v-card>
    </v-row>
  </div>  
  <v-row dense style="padding-top: 20px;">
    <v-card flat class="pa-3">  
      <div class="d-flex align-center">
        <span class="text-body-1"> 
        For more information on how to use the SimDB, please refer to the
        </span>
      </div>
      <div class="d-flex align-center" style="padding-top: 20px;">
        <span class="text-body-1">        
          <a 
            href="https://simdb.readthedocs.io/en/stable/user_guide.html"
            target="_blank" 
            rel="noopener noreferrer"
            class="text-decoration-none"
            style="color: #1976D2; "
          >
            SimDB User Guide<v-icon class="ml-2">mdi-open-in-new</v-icon>
          </a>
        </span>      
      </div>
      <div class="d-flex align-center">
        <span class="text-body-1">        
          <a 
            href="https://simdb.readthedocs.io/en/stable/cli.html"
            target="_blank" 
            rel="noopener noreferrer"
            class="text-decoration-none"
            style="color: #1976D2;"
          >
            SimDB CLI Commands <v-icon class="ml-2" >mdi-open-in-new</v-icon>
          </a>
        </span>        
      </div>
    </v-card>   
  </v-row>
  <v-alert
    v-model="showError"
    type="error"
    variant="tonal"
    closable
    class="mb-2"
  >
    {{ errorMessage }}
  </v-alert>
</template>
