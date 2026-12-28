import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import console from 'node:console'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build } from 'vite'

// Include every public export, but leave the consumer's React installation out.
const { output } = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
        write: false,
        minify: true,
        target: 'es2019',
        rolldownOptions: {
            input: 'react/dist/index.js',
            preserveEntrySignatures: 'strict',
            external: ['react', 'react/jsx-runtime']
        }
    }
})

assert.equal(output.length, 1)
const [entry] = output
assert.ok(entry.isEntry && entry.exports.includes('useFormSaver'))
const script = Buffer.from(entry.code)
const gzip = gzipSync(script, { level: 9 })
console.log('Minified', script.length, 'bytes')
console.log('Gzip (9)', gzip.length, 'bytes', '(' + (gzip.length / 1024).toFixed(2) + ' KiB)')
console.log('Brotli', brotliCompressSync(script).length, 'bytes')
