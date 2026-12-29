import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import console from 'node:console'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'

export const workspace = JSON.parse(readFileSync('package.json', 'utf8'))

export function pack(directory, files, entries) {
    const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))
    assert.equal(workspace.private, true)
    assert.equal(manifest.private, undefined)
    assert.equal(manifest.scripts, undefined)
    assert.equal(manifest.devDependencies, undefined)
    assert.equal(manifest.name, workspace.name)
    assert.equal(manifest.version, workspace.version)
    assert.deepEqual(manifest.peerDependencies, workspace.peerDependencies)

    // Use npm's own CLI on Windows and Unix. Never run package lifecycle scripts here.
    const destination = resolve('../_packs')
    mkdirSync(destination, { recursive: true })
    const output = execFileSync(
        process.execPath,
        [
            process.env.npm_execpath,
            'pack',
            directory,
            '--workspaces=false',
            '--ignore-scripts',
            '--json',
            '--pack-destination',
            destination
        ],
        { encoding: 'utf8' }
    )

    const [archive] = JSON.parse(output)
    const paths = archive.files.map((file) => file.path)
    assert.deepEqual(paths.sort(), ['LICENSE.txt', 'README.md', 'package.json', ...files].sort())
    for (const file of archive.files) {
        assert.ok(file.size > 0, 'Empty package file: ' + file.path)
    }
    for (const [key, expected] of Object.entries(entries)) {
        assert.equal(manifest[key], './' + expected)
        assert.ok(paths.includes(expected), 'Missing entry: ' + expected)
    }

    const path = join(destination, archive.filename)
    console.log(path)
    console.log(archive.integrity)
    return path
}
