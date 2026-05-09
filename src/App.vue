<script setup>
import { ref, computed, watch } from 'vue'
import { sqlToTs, tsToSql, selectToTs } from './utils/converter.js'

// ── State
const direction = ref('sql-to-ts') // 'sql-to-ts' | 'ts-to-sql' | 'select-to-ts'
const input = ref('')
const output = ref('')
const copied = ref(false)
const autoConvert = ref(true)

// ── Labels
const fromLabel = computed(() => direction.value === 'ts-to-sql' ? 'TypeScript' : 'SQL')
const toLabel   = computed(() => direction.value === 'ts-to-sql' ? 'SQL' : 'TypeScript')

const fromPlaceholder = computed(() => {
  if (direction.value === 'ts-to-sql')
    return `export interface User {\n  id: number;\n  email: string;\n  name?: string | null;\n  createdAt: Date;\n}`
  if (direction.value === 'select-to-ts')
    return `SELECT\n  u.id,\n  u.email,\n  u.created_at,\n  COUNT(o.id) AS order_count,\n  SUM(o.total_amount) AS total_spent\nFROM users u\nJOIN orders o ON o.user_id = u.id\nGROUP BY u.id;`
  return `CREATE TABLE users (\n  id INT NOT NULL,\n  email VARCHAR(255) NOT NULL,\n  name VARCHAR(100),\n  created_at TIMESTAMP NOT NULL\n);`
})

// ── Conversion
function convert() {
  if (!input.value.trim()) { output.value = ''; return }
  try {
    if (direction.value === 'sql-to-ts')     output.value = sqlToTs(input.value)
    else if (direction.value === 'ts-to-sql') output.value = tsToSql(input.value)
    else                                      output.value = selectToTs(input.value)
  } catch (e) {
    output.value = `// Error: ${e.message}`
  }
}

watch([input, direction], () => { if (autoConvert.value) convert() }, { immediate: true })

// ── Swap (only meaningful between sql-to-ts and ts-to-sql)
function swap() {
  const prevOutput = output.value
  if (direction.value === 'select-to-ts') return
  direction.value = direction.value === 'sql-to-ts' ? 'ts-to-sql' : 'sql-to-ts'
  if (prevOutput && !prevOutput.startsWith('//') && !prevOutput.startsWith('--')) {
    input.value = prevOutput
  }
}

// ── Clipboard
async function copyOutput() {
  if (!output.value) return
  await navigator.clipboard.writeText(output.value)
  copied.value = true
  setTimeout(() => (copied.value = false), 1800)
}

function clearAll() { input.value = ''; output.value = '' }

// ── Samples
const SAMPLES = {
  'sql-to-ts': `CREATE TABLE users (
  id INT NOT NULL,
  email VARCHAR(255) NOT NULL,
  username VARCHAR(100) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  is_active BOOLEAN,
  created_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP,
  profile_json JSONB
);

CREATE TABLE orders (
  id INT NOT NULL,
  user_id INT NOT NULL,
  total_amount DECIMAL(10,2) NOT NULL,
  status VARCHAR(50) NOT NULL,
  placed_at DATETIME NOT NULL
);`,
  'ts-to-sql': `export interface User {
  id: number;
  email: string;
  username: string;
  passwordHash: string;
  isActive?: boolean | null;
  createdAt: Date;
  updatedAt?: Date | null;
  profileJson?: Record<string, unknown> | null;
}

export interface Order {
  id: number;
  userId: number;
  totalAmount: number;
  status: string;
  placedAt: Date;
}`,
  'select-to-ts': `SELECT
  u.id,
  u.email,
  u.username,
  u.created_at,
  COUNT(o.id) AS order_count,
  SUM(o.total_amount) AS total_spent,
  MAX(o.placed_at) AS last_order_at,
  CASE WHEN u.is_active THEN 'active' ELSE 'inactive' END AS account_status
FROM users u
LEFT JOIN orders o ON o.user_id = u.id
GROUP BY u.id, u.email, u.username, u.created_at;`,
}

function loadSample() { input.value = SAMPLES[direction.value] }

const MODES = [
  { id: 'sql-to-ts',    label: 'CREATE TABLE → TS', color: 'amber' },
  { id: 'select-to-ts', label: 'SELECT → TS',        color: 'violet' },
  { id: 'ts-to-sql',    label: 'TS → CREATE TABLE',  color: 'sky' },
]

const activeColor = computed(() => MODES.find(m => m.id === direction.value)?.color ?? 'amber')

const chips = computed(() => {
  if (direction.value === 'select-to-ts')
    return ['COUNT → number', 'SUM → number', 'MAX → Date', 'CAST → typed', '_at → Date', 'AS alias → camelCase', 'CASE WHEN → unknown']
  if (direction.value === 'ts-to-sql')
    return ['number → INTEGER', 'string → VARCHAR(255)', 'boolean → BOOLEAN', 'Date → TIMESTAMP', 'optional? → nullable', 'camelCase → snake_case']
  return ['INT → number', 'VARCHAR → string', 'BOOLEAN → boolean', 'TIMESTAMP → Date', 'JSONB → Record', 'NULL → optional ?', 'snake_case → camelCase']
})
</script>

<template>
  <div class="min-h-screen flex flex-col">
    <!-- Header -->
    <header class="border-b border-slate-800 bg-slate-900/60 backdrop-blur-sm sticky top-0 z-20">
      <div class="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between">
        <div class="flex items-center gap-3">
          <div class="w-7 h-7 rounded-lg bg-emerald-500 flex items-center justify-center">
            <svg class="w-4 h-4 text-slate-950" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M7 16V4m0 0L3 8m4-4l4 4M17 8v12m0 0l4-4m-4 4l-4-4"/>
            </svg>
          </div>
          <span class="font-semibold text-slate-100 tracking-tight">SQLType</span>
          <span class="text-xs text-slate-500 font-mono ml-1">converter</span>
        </div>
        <div class="flex items-center gap-3">
          <label class="flex items-center gap-2 text-xs text-slate-400 cursor-pointer select-none">
            <div class="relative rounded-full transition-colors duration-200 cursor-pointer"
              :class="autoConvert ? 'bg-emerald-500' : 'bg-slate-700'"
              style="height:18px;width:32px;"
              @click="autoConvert = !autoConvert">
              <span class="absolute top-0.5 left-0.5 bg-white rounded-full shadow transition-transform duration-200"
                :style="autoConvert ? 'transform:translateX(14px)' : ''"
                style="height:14px;width:14px;display:block;" />
            </div>
            Auto-convert
          </label>
        </div>
      </div>
    </header>

    <!-- Main -->
    <main class="flex-1 max-w-7xl mx-auto w-full px-4 py-6 flex flex-col gap-4">

      <!-- Mode tabs -->
      <div class="flex items-center justify-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-2xl w-fit mx-auto">
        <button v-for="mode in MODES" :key="mode.id"
          @click="direction = mode.id; clearAll()"
          class="px-4 py-2 rounded-xl text-sm font-medium transition-all duration-150 whitespace-nowrap"
          :class="direction === mode.id
            ? 'bg-slate-700 text-slate-100 shadow-inner'
            : 'text-slate-500 hover:text-slate-300'">
          {{ mode.label }}
        </button>
      </div>

      <!-- Panels -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4" style="height:calc(100vh - 240px);min-height:400px;">

        <!-- Input panel -->
        <div class="panel">
          <div class="panel-header">
            <div class="flex items-center gap-2">
              <span class="lang-badge"
                :class="{
                  'bg-amber-900/50 text-amber-300': activeColor === 'amber',
                  'bg-violet-900/50 text-violet-300': activeColor === 'violet',
                  'bg-sky-900/50 text-sky-300': activeColor === 'sky',
                }">
                {{ direction === 'ts-to-sql' ? 'TypeScript' : 'SQL' }}
              </span>
              <span class="text-xs text-slate-500">input</span>
            </div>
            <div class="flex items-center gap-1">
              <button class="action-btn" @click="loadSample">
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/><polyline points="14 2 14 8 20 8"/></svg>
                Sample
              </button>
              <button class="action-btn" @click="clearAll">
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg>
                Clear
              </button>
              <!-- Swap only for CREATE TABLE ↔ TS -->
              <button v-if="direction !== 'select-to-ts'" class="action-btn" @click="swap" title="Swap">
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M7 16V4m0 0L3 8m4-4l4 4M17 8v12m0 0l4-4m-4 4l-4-4"/>
                </svg>
                Swap
              </button>
            </div>
          </div>
          <div class="flex-1 p-4 overflow-auto">
            <textarea v-model="input" class="code-area" :placeholder="fromPlaceholder"
              spellcheck="false" autocomplete="off" />
          </div>
          <div class="px-4 py-2 border-t border-slate-800 flex items-center justify-between">
            <span class="text-xs text-slate-600 font-mono">{{ input.length }} chars</span>
            <button v-if="!autoConvert" @click="convert" class="convert-btn text-xs px-3 py-1.5">
              Convert
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </button>
            <span v-else class="text-xs text-emerald-600 font-mono flex items-center gap-1">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" />
              live
            </span>
          </div>
        </div>

        <!-- Output panel -->
        <div class="panel">
          <div class="panel-header">
            <div class="flex items-center gap-2">
              <span class="lang-badge"
                :class="{
                  'bg-sky-900/50 text-sky-300': direction !== 'ts-to-sql',
                  'bg-amber-900/50 text-amber-300': direction === 'ts-to-sql',
                }">
                {{ direction === 'ts-to-sql' ? 'SQL' : 'TypeScript' }}
              </span>
              <span class="text-xs text-slate-500">output</span>
            </div>
            <button class="action-btn" @click="copyOutput" :class="copied ? 'text-emerald-400' : ''">
              <svg v-if="!copied" class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
              <svg v-else class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
              {{ copied ? 'Copied!' : 'Copy' }}
            </button>
          </div>
          <div class="flex-1 p-4 overflow-auto">
            <pre v-if="output" class="code-area whitespace-pre-wrap break-all text-sm leading-relaxed font-mono text-slate-200"
              style="font-family:'JetBrains Mono','Fira Code',monospace;">{{ output }}</pre>
            <div v-else class="h-full flex items-center justify-center">
              <div class="text-center text-slate-600">
                <svg class="w-10 h-10 mx-auto mb-3 opacity-40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                  <path d="M7 16V4m0 0L3 8m4-4l4 4M17 8v12m0 0l4-4m-4 4l-4-4"/>
                </svg>
                <p class="text-sm">Output will appear here</p>
                <p class="text-xs mt-1 opacity-60">Paste {{ direction === 'ts-to-sql' ? 'TypeScript' : 'SQL' }} on the left to begin</p>
              </div>
            </div>
          </div>
          <div class="px-4 py-2 border-t border-slate-800">
            <span class="text-xs text-slate-600 font-mono">{{ output.length }} chars</span>
          </div>
        </div>
      </div>

      <!-- Hint chips -->
      <div class="flex flex-wrap gap-2 justify-center">
        <span v-for="chip in chips" :key="chip"
          class="text-xs px-2.5 py-1 rounded-full bg-slate-800/80 text-slate-500 border border-slate-700/50 font-mono">
          {{ chip }}
        </span>
      </div>
    </main>

    <footer class="border-t border-slate-800 py-3 px-4 text-center text-xs text-slate-600">
      Zero dependencies · No data sent · Runs entirely in your browser
    </footer>
  </div>
</template>
