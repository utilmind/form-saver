import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import console from 'node:console'
import {
    copyFileSync,
    mkdtempDisposableSync,
    readFileSync,
    realpathSync,
    writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import process from 'node:process'
import { JSDOM } from 'jsdom'

const require = createRequire(import.meta.url)

function checkScript(directory, lite) {
    const file = lite ? 'form-saver.lite.min.js' : 'form-saver.min.js'
    const script = readFileSync(join(directory, 'dist', file), 'utf8')
    const { window } = new JSDOM('<form><input name="city"></form>', {
        url: 'https://example.org/',
        runScripts: 'outside-only'
    })
    try {
        window.eval(script)
        const saver = window.FormSaver.init('form', { storageKey: 'draft', urlHash: !lite })
        const input = window.document.querySelector('input')
        input.value = 'Paris'
        saver.saveForm()
        assert.equal(JSON.parse(window.localStorage.getItem('draft')).values.city, 'Paris')
        assert.equal(window.location.hash, lite ? '' : '#city=Paris')
        assert.equal(typeof window.FormSaver.createFormUrl, lite ? 'undefined' : 'function')
        input.value = ''
        saver.loadForm()
        assert.equal(input.value, 'Paris')
        saver.destroy()
    } finally {
        window.close()
    }
}

export function verifyArchive(archive) {
    const consumer = mkdtempDisposableSync(join(tmpdir(), 'form-saver-consumer-'))
    try {
        const cwd = realpathSync(consumer.path)
        const run = (args) => execFileSync(process.execPath, args, { cwd, encoding: 'utf8' })
        writeFileSync(join(cwd, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
        run([
            process.env.npm_execpath,
            'install',
            archive,
            '--offline',
            '--ignore-scripts',
            '--no-audit',
            '--no-fund',
            '--no-package-lock',
            '--workspaces=false'
        ])
        const directory = join(cwd, 'node_modules', 'form-saver-vanilla')
        assert.equal(realpathSync(directory), directory)
        copyFileSync('test/consumer.ts', join(cwd, 'consumer.ts'))
        writeFileSync(
            join(cwd, 'tsconfig.json'),
            JSON.stringify({
                compilerOptions: {
                    module: 'NodeNext',
                    target: 'ES2019',
                    strict: true,
                    types: [],
                    skipLibCheck: false
                },
                files: ['consumer.ts']
            })
        )

        // Only the compiler's standard libraries may resolve outside the consumer.
        const compiler = require.resolve('typescript/bin/tsc')
        const lib = realpathSync(dirname(require.resolve('typescript'))) + sep
        const files = run([compiler, '--listFiles', '--pretty', 'false']).trim().split(/\r?\n/)
        for (const file of files) {
            const path = realpathSync(file)
            assert.ok(
                path.startsWith(lib) || path.startsWith(cwd + sep),
                'Unexpected type source: ' + path
            )
        }
        run(['consumer.js'])
        checkScript(directory, false)
        checkScript(directory, true)
        console.log(
            'Installed Vanilla archive passed ESM, TypeScript and browser checks for Full and Lite.'
        )
    } finally {
        consumer.remove()
    }
}
