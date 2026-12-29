import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import console from 'node:console'
import { writeFileSync } from 'node:fs'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build } from 'vite'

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
                input: browser ? 'src/browser.ts' : 'src/lite.ts',
                preserveEntrySignatures: 'strict',
                output: { format, name: 'FormSaver' }
            }
        }
    })

    assert.equal(output.length, 1)
    const [entry] = output
    assert.ok(entry.isEntry)
    assert.deepEqual(entry.imports, [])
    const script = Buffer.from(
        '/*! FormSaver Lite | MIT | https://github.com/utilmind/form-saver */\n' + entry.code
    )
    writeFileSync(browser ? 'dist/form-saver.lite.min.js' : 'dist/form-saver.lite.js', script)
    if (browser) {
        console.log('Vanilla Lite, bytes')
        console.log('Minified', script.length)
        console.log('Gzip (9)', gzipSync(script, { level: 9 }).length)
        console.log('Brotli', brotliCompressSync(script).length)
    }
}
