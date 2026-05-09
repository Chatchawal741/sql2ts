# SQLType — SQL ↔ TypeScript Converter

A fast, zero-dependency browser tool for converting between SQL `CREATE TABLE` statements and TypeScript interfaces.

**Live demo:** https://YOUR_USERNAME.github.io/sql-ts-converter/

## Features
- ⚡ Instant live conversion (no LLM, pure regex/parse)
- 🔄 Bidirectional: SQL → TS and TS → SQL
- 🐍 snake_case ↔ camelCase automatic mapping
- 🎯 Full type map: INT, VARCHAR, BOOLEAN, TIMESTAMP, JSONB, UUID, and more
- 🔒 100% client-side, no data sent anywhere

## Type Mappings

| SQL | TypeScript |
|-----|-----------|
| INT / INTEGER / BIGINT | `number` |
| VARCHAR / TEXT / CHAR | `string` |
| BOOLEAN / BOOL / BIT | `boolean` |
| TIMESTAMP / DATETIME / DATE | `Date` |
| JSONB / JSON | `Record<string, unknown>` |
| UUID | `string` |
| BYTEA / BINARY | `Uint8Array` |
| Nullable (no NOT NULL) | `T \| null` → optional `?` |

## Tech Stack
- Vue 3 (Composition API)
- Vite
- Tailwind CSS v3
- JetBrains Mono + DM Sans

## Local dev

```bash
npm install
npm run dev
```

## Deploy
Push to `main` branch — GitHub Actions builds and deploys automatically via GitHub Pages.
