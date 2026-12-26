import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import console from 'node:console'
import { mkdirSync } from 'node:fs'
import process from 'node:process'

const destination = '../_packs'
mkdirSync(destination, { recursive: true })

// Invoke npm through Node so the same command works with npm.cmd on Windows.
const output = execFileSync(
    process.execPath,
    [
        process.env.npm_execpath,
        'pack',
        './dist',
        '--workspaces=false',
        '--json',
        '--pack-destination',
        destination
    ],
    { encoding: 'utf8' }
)

const [archive] = JSON.parse(output)
assert.deepEqual(archive.files.map((file) => file.path).sort(), [
    'CHANGELOG.md',
    'LICENSE.txt',
    'README.md',
    'form-saver.js',
    'form-saver.src.js',
    'package.json'
])

console.log(destination + '/' + archive.filename)
console.log(archive.integrity)
