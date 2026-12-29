import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import console from 'node:console'
import { resolve } from 'node:path'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build } from 'vite'

const imports = ['useFormSaver', 'useFormSaverDom', 'FormSaverScope']
const input = resolve('react/size-entry.js')

// Simulate a consumer importing from the public entry, with React supplied by the app.
async function measure(name) {
    const selection = name ? `{ ${name} }` : '*'
    const { output } = await build({
        configFile: false,
        logLevel: 'silent',
        plugins: [
            {
                name: 'size-entry',
                resolveId: (id) => (id === input ? input : null),
                load: (id) => (id === input ? `export ${selection} from 'form-saver-react'` : null)
            }
        ],
        build: {
            write: false,
            minify: true,
            target: 'es2020',
            rolldownOptions: {
                input,
                preserveEntrySignatures: 'strict',
                external: ['react', 'react/jsx-runtime']
            }
        }
    })

    assert.equal(output.length, 1)
    const [entry] = output
    assert.ok(entry.isEntry)
    if (name) {
        assert.deepEqual(entry.exports, [name])
    } else {
        assert.ok(imports.every((item) => entry.exports.includes(item)))
    }

    const script = Buffer.from(entry.code)
    const gzip = gzipSync(script, { level: 9 })
    console.log(name ?? 'All React exports')
    console.log('Minified', script.length, 'bytes')
    console.log('Gzip (9)', gzip.length, 'bytes', '(' + (gzip.length / 1024).toFixed(2) + ' KiB)')
    console.log('Brotli', brotliCompressSync(script).length, 'bytes')
}

await measure()
for (const name of imports) {
    await measure(name)
}
