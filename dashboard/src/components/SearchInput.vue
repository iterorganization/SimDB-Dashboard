<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { config } from '../config'
import { fetchJson, truncateSummary } from '../utils/utils'

type SearchEntry = {
  name: string
  display: string
  value: string | null
  comparator: string
  hover: boolean
  items: string[]
}

const servers = config.servers
const serverItems = servers.map((s: string) => ({ title: config.serverLabel(s), value: s }))

const searchFields = ref<SearchEntry[]>(
  config.searchFields.map((el: any) => {
    return {
      name: el,
      display: el.includes('alias') ? 'alias/uuid': el.includes('name') ? 'code name': el.includes('description') ? 'description' : el.includes('power_additional') ? 'power_additional' : el.includes('global_quantities.ip') ? 'ip': el.includes('global_quantities.b0') ? 'b0' :el.toLabel(),
      value: null,
      comparator: 'eq',
      hover: false,
      items: []
    }
  })
)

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
  {value:'not_exist',title:"Does not exist"},
]

const string_comparators = [
  {value:'eq',title:"Equal to"},
  {value:'ne',title:"Not equal to"},
  {value:'in',title:"Contains"},
  {value:'ni',title:"Does not contain"},
  {value:'exist',title:"Exists (any value)"},
  {value:'not_exist',title:"Does not exist"},
]

// Comparators that take no value: the query is sent as NAME=<comparator>:
const noValueComparators = ['exist', 'not_exist']

const isLoading = ref<boolean>(true)
const items = ref<{ value: string, text: string }[]>([])
const itemsFor = ref<{ [key: string]: string[] }>({})
const wildSearch = ref<SearchEntry[]>([])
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
    not_exist:'Does not have this metadata key',
  }
  return help[item]
}

const quantitiesName = function (item: string) {
  const name: { [key: string]: string } = {
    'alias/uuid': 'Simulation Alias/UUID',
    'uuid': 'Simulation UUID',
    'code name': 'code.name',
    'description': 'description',
    'power_additional': 'heating_current_drive.power_additional',
    'ip': 'global_quantities.ip',
    'b0': 'global_quantities.b0',
  }
  return name[item]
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
  if (!value && !noValueComparators.includes(comp)) {
    return;
  }
  let found = false;
  for (let i = 0; i < searchFields.value.length; i++) {
    if ((searchFields.value[i].name === name && !searchFields.value[i].value) || name === 'uuid') {
      searchFields.value[i].comparator = comp;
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
    searchFields.value[i].comparator = 'eq'
  }
  for (let i = 0; i < wildSearch.value.length; i++) {
    wildSearch.value[i].value = null
    wildSearch.value[i].comparator = 'eq'
  }
}

function setItems() {
  status.value.show = false
  const url = config.rootAPI(decodeURIComponent(selectedServer.value))
  for (let i = 0; i < searchFields.value.length; i++) {
    let name = searchFields.value[i].name
    if (name === 'description' || name === 'heating_current_drive.power_additional.value' || name === 'global_quantities.ip.value' || name === 'global_quantities.b0.value') {
      itemsFor.value[name] = []
    }
    else{

      if (name == 'alias'){
        itemsFor.value[name] = []
      }
      else{
        fetchJson(url + '/metadata/' + name)
        .then((data) => {
          itemsFor.value[name] = data
        })
        .catch(function (error) {
          status.value.show = true
          status.value.text = error.message
          status.value.type = 'error'
        })
    }
  }
  }
  fetchJson(url + '/metadata')
    .then((data) => {
      items.value = data.map((el: any) => {
        return { value: el.name, text: el.name }
      })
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
    if (noValueComparators.includes(searchFields.value[i].comparator)) {
      args.push(name + '=' + comp)
      continue
    }
    if (value !== null) {
      if (value.toString().indexOf(':') >= 0){
        displayError('Invalid search character ":" in ' + value)
        return ''
      }

      if(name === 'alias'){
        if (isValidUUID(value.toString())){
          args.push('uuid' + '=' + comp + value)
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
    if (name && noValueComparators.includes(wildSearch.value[i].comparator)) {
      args.push(name + '=' + comp)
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

function changed() {
  for (let i = 0; i < wildSearch.value.length; i++) {
    let name = wildSearch.value[i].name
    if (!name) {
      wildSearch.value[i].items = []
      continue
    }
    if (name in itemsFor.value) {
      wildSearch.value[i].items = itemsFor.value[name]
      continue
    }
    const url = config.rootAPI(decodeURIComponent(selectedServer.value))
    fetch(url + '/metadata/' + name)
      .then((response: any) => {
        wildSearch.value[i].items = response.data
        itemsFor.value[name] = response.data
      })
      .catch(function (error) {
        status.value.show = true
        status.value.text = error
        status.value.type = 'error'
      })
  }
}

// "exist" / "not_exist" take no value: clear the value box
function onComparator(item: SearchEntry) {
  if (noValueComparators.includes(item.comparator)) item.value = null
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
          <span>{{ quantitiesName(item.display) }}</span>
        </v-tooltip>
      </v-col>
      <v-col cols="2" class="p-0" style="padding-right: 0">
        <v-select
          dense
          filled
          hide-details
          :items="item.display === 'alias/uuid' || item.display === 'code name' ? string_comparators : comparators"
          v-model="item.comparator"
          @update:model-value="onComparator(item)"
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
          :disabled="noValueComparators.includes(item.comparator)"
          :loading="!itemsFor[item.name] && !noValueComparators.includes(item.comparator)"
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
          @change="changed"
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
          :items="comparators"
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
          :items="item.items"
          dense
          filled
          hide-details
          :disabled="noValueComparators.includes(item.comparator)"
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
