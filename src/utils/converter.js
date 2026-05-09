// ─── SQL → TypeScript ──────────────────────────────────────────────────────

const SQL_TO_TS_TYPE = {
  // Integers
  int: 'number', integer: 'number', tinyint: 'number', smallint: 'number',
  mediumint: 'number', bigint: 'number', int2: 'number', int4: 'number', int8: 'number',
  // Floats
  float: 'number', double: 'number', decimal: 'number', numeric: 'number',
  real: 'number', money: 'number', smallmoney: 'number',
  // Strings
  char: 'string', varchar: 'string', nvarchar: 'string', nchar: 'string',
  text: 'string', tinytext: 'string', mediumtext: 'string', longtext: 'string',
  clob: 'string', ntext: 'string', character: 'string',
  // Booleans
  boolean: 'boolean', bool: 'boolean', bit: 'boolean',
  // Date / Time
  date: 'Date', time: 'Date', datetime: 'Date', datetime2: 'Date',
  timestamp: 'Date', timestamptz: 'Date', smalldatetime: 'Date',
  year: 'number',
  // Binary / Other
  blob: 'Blob', bytea: 'Uint8Array', binary: 'Uint8Array', varbinary: 'Uint8Array',
  image: 'Uint8Array',
  // JSON
  json: 'Record<string, unknown>', jsonb: 'Record<string, unknown>',
  // UUID
  uuid: 'string',
  // XML
  xml: 'string',
}

function sqlTypeToTs(rawType) {
  const base = rawType.toLowerCase().replace(/\(.*\)/, '').trim()
  return SQL_TO_TS_TYPE[base] ?? 'unknown'
}

function toCamelCase(str) {
  return str
    .toLowerCase()
    .replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase())
}

function toPascalCase(str) {
  const c = toCamelCase(str)
  return c.charAt(0).toUpperCase() + c.slice(1)
}

function parseTableBlocks(sql) {
  // Remove line comments and block comments
  const clean = sql
    .replace(/--[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')

  const blocks = []
  const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:`([^`]+)`|"([^"]+)"|(\w+))\s*\(([^;]*)\)/gi
  let m
  while ((m = re.exec(clean)) !== null) {
    const tableName = m[1] ?? m[2] ?? m[3]
    const body = m[4]
    blocks.push({ tableName, body })
  }
  return blocks
}

function parseColumns(body) {
  // Split on commas not inside parentheses
  const cols = []
  let depth = 0
  let current = ''
  for (const ch of body) {
    if (ch === '(') depth++
    else if (ch === ')') depth--
    if (ch === ',' && depth === 0) {
      cols.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  if (current.trim()) cols.push(current.trim())
  return cols
}

function isConstraintLine(col) {
  return /^\s*(PRIMARY\s+KEY|FOREIGN\s+KEY|UNIQUE|CHECK|INDEX|KEY|CONSTRAINT)/i.test(col)
}

export function sqlToTs(sql) {
  const blocks = parseTableBlocks(sql)
  if (blocks.length === 0) return '// No valid CREATE TABLE statements found.\n'

  const outputs = []

  for (const { tableName, body } of blocks) {
    const interfaceName = toPascalCase(tableName)
    const rawCols = parseColumns(body)

    const fields = []
    for (const col of rawCols) {
      if (!col || isConstraintLine(col)) continue

      // Match column: name + type (+ optional constraints)
      const colMatch = col.match(
        /^(?:`([^`]+)`|"([^"]+)"|(\w+))\s+([^\s,(]+(?:\s*\([^)]*\))?)(.*)/i
      )
      if (!colMatch) continue

      const colName = colMatch[1] ?? colMatch[2] ?? colMatch[3]
      const rawType = colMatch[4]
      const rest = colMatch[5] ?? ''

      const tsType = sqlTypeToTs(rawType)
      const isNullable = /\bNOT\s+NULL\b/i.test(rest) ? false : true
      const camel = toCamelCase(colName)
      const opt = isNullable ? '?' : ''
      const nullSuffix = isNullable ? ' | null' : ''
      fields.push(`  ${camel}${opt}: ${tsType}${nullSuffix};`)
    }

    outputs.push(
      `export interface ${interfaceName} {\n${fields.join('\n')}\n}`
    )
  }

  return outputs.join('\n\n') + '\n'
}

// ─── SELECT → TypeScript ───────────────────────────────────────────────────

/**
 * Infer a TypeScript type from a SELECT column expression.
 * We look at: aliases, function names, casts, and column name heuristics.
 */
function inferSelectColType(expr) {
  const e = expr.trim().toUpperCase()

  // CAST(x AS type) or x::type (PostgreSQL)
  const castMatch = expr.match(/CAST\s*\([^)]+\s+AS\s+(\w+)/i) ||
                    expr.match(/::(\w+)/i)
  if (castMatch) return sqlTypeToTs(castMatch[1])

  // Aggregate functions
  if (/^\s*COUNT\s*\(/i.test(expr)) return 'number'
  if (/^\s*(SUM|AVG)\s*\(/i.test(expr)) return 'number'
  if (/^\s*(RANK|ROW_NUMBER|DENSE_RANK|NTILE|PERCENT_RANK|CUME_DIST)\s*\(/i.test(expr)) return 'number'
  // MIN/MAX: inherit type from argument column name heuristics
  if (/^\s*(MIN|MAX)\s*\(/i.test(expr)) {
    const inner = expr.replace(/^\s*(MIN|MAX)\s*\(/i, '').replace(/\)\s*$/, '').trim()
    const innerCol = inner.split('.').pop().replace(/[`"]/g, '').trim().toLowerCase()
    if (/(at$|_at$|_date$|_time$|_datetime$|_timestamp$|created$|updated$|deleted$|modified$|published$)/.test(innerCol)) return 'Date'
    return 'number'
  }

  // String functions
  if (/^\s*(CONCAT|COALESCE|NULLIF|LOWER|UPPER|TRIM|LTRIM|RTRIM|SUBSTRING|REPLACE|FORMAT|TO_CHAR|STRING_AGG|GROUP_CONCAT)\s*\(/i.test(expr))
    return 'string'

  // Date functions
  if (/^\s*(NOW|CURRENT_TIMESTAMP|GETDATE|SYSDATE|CURRENT_DATE|DATE_TRUNC|DATE_FORMAT|TO_DATE|DATEADD|DATEDIFF)\s*\(/i.test(expr))
    return 'Date'

  // Boolean-returning functions / operators
  if (/^\s*(EXISTS|NOT\s+EXISTS)\s*\(/i.test(expr)) return 'boolean'

  // CASE WHEN → unknown (too complex to infer statically)
  if (/^\s*CASE\b/i.test(expr)) return 'unknown'

  // Numeric literals / arithmetic
  if (/^[\d\s\+\-\*\/\.\(\)]+$/.test(expr.trim())) return 'number'

  // String literals
  if (/^'.*'$/.test(expr.trim())) return 'string'

  // Boolean literals
  if (/^(TRUE|FALSE)$/i.test(expr.trim())) return 'boolean'

  // NULL literal
  if (/^NULL$/i.test(expr.trim())) return 'null'

  // Column name heuristics (bare identifier or table.column)
  const colName = expr.split('.').pop().replace(/[`"]/g, '').trim().toLowerCase()
  if (/^(is_|has_|can_|was_|are_|should_)/.test(colName)) return 'boolean'
  if (/(^id$|_id$|_count$|_num$|_number$|_qty$|_quantity$|_amount$|_price$|_total$|_score$|_rank$|_age$|_year$|_month$|_day$|_hour$|_minute$|_second$|_size$|_length$|_width$|_height$|_lat$|_lng$|_longitude$|_latitude$)/.test(colName)) return 'number'
  if (/(at$|_at$|_date$|_time$|_datetime$|_timestamp$|created$|updated$|deleted$|modified$|published$)/.test(colName)) return 'Date'
  if (/(^uuid$|_uuid$|^guid$|_guid$|^slug$|^email$|^url$|^uri$|^path$|^description$|^notes?$|^content$|^body$|^title$|^name$|^label$|^code$|^type$|^status$|^currency$|^locale$|^lang$|^country$|^city$|^address$|^phone$|^token$|^hash$|^key$)/.test(colName)) return 'string'

  return 'string' // safe default for unrecognised columns
}

/**
 * Parse column list from a SELECT ... FROM block, handling:
 * - bare columns: col, tbl.col
 * - aliases: expr AS alias, expr alias
 * - functions: COUNT(*), COALESCE(a, b)
 * - wildcard: * (emitted as-is)
 * - nested parens in functions
 */
function parseSelectColumns(colSection) {
  // Split on commas not inside parentheses
  const parts = []
  let depth = 0
  let current = ''
  for (const ch of colSection) {
    if (ch === '(') depth++
    else if (ch === ')') depth--
    if (ch === ',' && depth === 0) {
      parts.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

function parseSelectStatements(sql) {
  const clean = sql
    .replace(/--[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')

  const results = []

  // Walk character-by-character to split SELECT...FROM correctly,
  // handling nested parens (subqueries, CASE WHEN, functions).
  const selectRe = /\bSELECT\b/gi
  let sm
  while ((sm = selectRe.exec(clean)) !== null) {
    const afterSelect = clean.slice(sm.index + sm[0].length)

    let depth = 0
    let fromIdx = -1
    let endIdx2 = afterSelect.length

    for (let i = 0; i < afterSelect.length; i++) {
      const ch = afterSelect[i]
      if (ch === '(') { depth++; continue }
      if (ch === ')') { depth--; continue }
      if (ch === ';' && depth === 0) { endIdx2 = i; break }
      if (depth === 0) {
        const ahead = afterSelect.slice(i)
        if (/^\bFROM\b/i.test(ahead) && (i === 0 || /\s/.test(afterSelect[i - 1]))) {
          fromIdx = i
          break
        }
      }
    }

    const colSection = (fromIdx >= 0
      ? afterSelect.slice(0, fromIdx)
      : afterSelect.slice(0, endIdx2)
    ).trim()
    if (!colSection) continue

    let fromTable = null
    if (fromIdx >= 0) {
      const afterFrom = afterSelect.slice(fromIdx + 4).trim()
      const tblMatch = afterFrom.match(/^([\w]+(?:\.[\w]+)?)/)
      if (tblMatch) fromTable = tblMatch[1].split('.').pop()
    }

    results.push({ colSection, fromTable })
  }
  return results
}

export function selectToTs(sql) {
  const stmts = parseSelectStatements(sql)
  if (stmts.length === 0) return '// No valid SELECT statements found.\n'

  const outputs = []

  stmts.forEach(({ colSection, fromTable }, idx) => {
    // Wildcard — can't infer types without schema
    if (colSection.trim() === '*') {
      const name = fromTable ? toPascalCase(fromTable) + 'Row' : `QueryResult${idx + 1}`
      outputs.push(`// SELECT * — column types depend on the table schema\nexport interface ${name} {\n  // add fields from your table definition\n  [key: string]: unknown;\n}`)
      return
    }

    const cols = parseSelectColumns(colSection)
    const interfaceName = fromTable
      ? toPascalCase(fromTable) + (stmts.length > 1 ? `Row${idx + 1}` : 'Row')
      : `QueryResult${idx + 1}`

    const fields = []
    for (const col of cols) {
      if (!col) continue

      // Wildcard in multi-select: users.*, orders.*
      if (/\.\s*\*$/.test(col)) {
        const tbl = col.split('.')[0].replace(/[`"]/g, '')
        fields.push(`  // ...${toCamelCase(tbl)} fields (wildcard)`)
        continue
      }

      // Determine alias and expression
      // Handles: expr AS alias, expr "alias", expr `alias`, bare_col
      let alias = null
      let expr = col

      // Normalise: collapse multi-line expressions onto one line for alias detection
      const colOneLine = col.replace(/\s*\n\s*/g, ' ').trim()

      const asMatch = colOneLine.match(/^([\s\S]+?)\s+AS\s+(?:`([^`]+)`|"([^"]+)"|(\w+))\s*$/i)
      if (asMatch) {
        expr = asMatch[1].trim()
        alias = asMatch[2] ?? asMatch[3] ?? asMatch[4]
      } else {
        // Implicit alias: only on single-line expressions (e.g. "expr alias", NOT CASE...END alias)
        // Use colOneLine so multi-line CASE WHEN isn't accidentally parsed
        const implicitMatch = colOneLine.match(/^(.+?)\s+(\w+)\s*$/)
        const RESERVED = /^(FROM|WHERE|ON|AND|OR|NOT|IN|IS|NULL|TRUE|FALSE|CASE|WHEN|THEN|ELSE|END|LEFT|RIGHT|INNER|OUTER|JOIN|GROUP|ORDER|HAVING|LIMIT|OFFSET)$/i
        if (implicitMatch && !RESERVED.test(implicitMatch[2]) && !/[,(]/.test(implicitMatch[2])) {
          // Only treat as alias if LHS looks like a complex expression (has dot, paren, or space)
          if (/[.(]/.test(implicitMatch[1]) || /\s/.test(implicitMatch[1].trim())) {
            expr = implicitMatch[1].trim()
            alias = implicitMatch[2]
          }
        }
      }

      if (!alias) {
        // No alias: use last identifier segment (tbl.col → col, func(x) → func)
        const bare = expr.replace(/\(.*\)/gs, '').trim()
        const segments = bare.split(/[.\s]+/)
        alias = segments[segments.length - 1].replace(/[`"[\]]/g, '') || `col${fields.length + 1}`
      }

      const camel = toCamelCase(alias)
      const tsType = inferSelectColType(expr)

      // Aggregates / expressions are never null by default; bare columns could be
      const maybeNull = /^\s*\w+(\.\w+)?\s*$/.test(expr) // bare col reference
      const opt = maybeNull ? '?' : ''
      const nullSuffix = maybeNull ? ' | null' : ''

      fields.push(`  ${camel}${opt}: ${tsType}${nullSuffix};`)
    }

    outputs.push(`export interface ${interfaceName} {\n${fields.join('\n')}\n}`)
  })

  return outputs.join('\n\n') + '\n'
}

// ─── TypeScript → SQL ──────────────────────────────────────────────────────

const TS_TO_SQL_TYPE = {
  number: 'INTEGER',
  string: 'VARCHAR(255)',
  boolean: 'BOOLEAN',
  Date: 'TIMESTAMP',
  Blob: 'BLOB',
  Uint8Array: 'BYTEA',
  'Record<string, unknown>': 'JSONB',
  unknown: 'TEXT',
}

function tsTypeToSql(tsType) {
  const clean = tsType.replace(/\s*\|\s*null/g, '').trim()
  return TS_TO_SQL_TYPE[clean] ?? 'TEXT'
}

function toSnakeCase(str) {
  return str
    .replace(/([A-Z])/g, '_$1')
    .toLowerCase()
    .replace(/^_/, '')
}

function parseInterfaces(ts) {
  const blocks = []
  const re = /(?:export\s+)?interface\s+(\w+)\s*\{([^}]*)\}/g
  let m
  while ((m = re.exec(ts)) !== null) {
    blocks.push({ name: m[1], body: m[2] })
  }
  return blocks
}

function parseProperties(body) {
  const props = []
  const lines = body.split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*')) continue
    const match = trimmed.match(/^(\w+)(\?)?\s*:\s*([^;]+);?/)
    if (match) {
      props.push({
        name: match[1],
        optional: !!match[2],
        type: match[3].trim(),
      })
    }
  }
  return props
}

export function tsToSql(ts) {
  const blocks = parseInterfaces(ts)
  if (blocks.length === 0) return '-- No valid interface declarations found.\n'

  const outputs = []

  for (const { name, body } of blocks) {
    const tableName = toSnakeCase(name).toUpperCase()
    const props = parseProperties(body)
    if (props.length === 0) continue

    const cols = []
    // Heuristic: first property named 'id' or ending in 'Id' on top → PRIMARY KEY
    for (const prop of props) {
      const colName = toSnakeCase(prop.name)
      const sqlType = tsTypeToSql(prop.type)
      const notNull = !prop.optional ? ' NOT NULL' : ''
      const isPk = prop.name === 'id'
      cols.push(`  ${colName} ${sqlType}${notNull}${isPk ? ' PRIMARY KEY' : ''}`)
    }

    outputs.push(
      `CREATE TABLE ${tableName} (\n${cols.join(',\n')}\n);`
    )
  }

  return outputs.join('\n\n') + '\n'
}
