import console from 'node:console'
import { readFileSync } from 'node:fs'
import { brotliCompressSync, gzipSync } from 'node:zlib'

const script = readFileSync('dist/form-saver.js')

function report(label, buffer) {
    console.log(
        label.padEnd(12),
        buffer.length,
        'bytes',
        '(' + (buffer.length / 1024).toFixed(2) + ' KiB)'
    )
}

report('Minified', script)
report('Gzip (9)', gzipSync(script, { level: 9 }))
report('Brotli', brotliCompressSync(script))
