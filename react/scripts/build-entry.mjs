import { writeFileSync } from 'node:fs'

// TypeScript mirrors the shared source tree under dist. Keep the published entry paths stable.
const entry = "export * from './react/src/index.js'\n"
writeFileSync('dist/index.js', entry)
writeFileSync('dist/index.d.ts', entry)
