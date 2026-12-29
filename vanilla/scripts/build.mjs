import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import console from 'node:console'
import { writeFileSync } from 'node:fs'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build } from 'vite'

for (const lite of [true, false]) {
    const name = lite ? 'FormSaver Lite' : 'FormSaver Full'
    const file = lite ? 'dist/form-saver.lite' : 'dist/form-saver'
    const esmEntry = lite ? 'src/lite.ts' : 'src/index.ts'
    const browserEntry = lite ? 'src/browser-lite.ts' : 'src/browser-full.ts'
    for (const format of ['es', 'iife']) {
        const browser = format === 'iife'
        const { output } = await build({
            configFile: false,
            logLevel: 'silent',
            build: {
                target: 'es2019',
                write: false,
                minify: browser,
                rolldownOptions: {
                    input: browser ? browserEntry : esmEntry,
                    preserveEntrySignatures: 'strict',
                    output: { format, name: 'FormSaver' }
                }
            }
        })

        assert.equal(output.length, 1)
        const [entry] = output
        assert.ok(entry.isEntry)
        assert.deepEqual(entry.imports, [])
        if (lite) {
            for (const id of Object.keys(entry.modules)) {
                assert.doesNotMatch(id, /[\\/](urlHash|pageUnload)\.ts$/)
            }
        }
        const script = Buffer.from(
            '/*! ' + name + ' | MIT | https://github.com/utilmind/form-saver */\n' + entry.code
        )
        writeFileSync(file + (browser ? '.min.js' : '.js'), script)
        if (browser) {
            console.log(name + ', bytes')
            console.log('Minified', script.length)
            console.log('Gzip (9)', gzipSync(script, { level: 9 }).length)
            console.log('Brotli', brotliCompressSync(script).length)
        }
    }
}
