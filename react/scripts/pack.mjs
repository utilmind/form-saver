import assert from 'node:assert/strict'
import {
    copyFileSync,
    globSync,
    mkdirSync,
    mkdtempDisposableSync,
    readFileSync,
    writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix } from 'node:path'

import { pack, workspace } from '../../scripts/pack.mjs'

// Preserve dist/ and src/ as siblings so both kinds of source maps resolve.
const stage = mkdtempDisposableSync(join(tmpdir(), 'form-saver-react-'))
try {
    const manifest = { ...workspace }
    delete manifest.private
    delete manifest.devDependencies
    delete manifest.scripts
    assert.equal(manifest.type, 'module')
    assert.deepEqual(manifest.exports['.'], { types: manifest.types, import: manifest.main })

    const files = []
    for (const file of globSync('src/**/*.{ts,tsx}')) {
        const source = file.replaceAll('\\', '/')
        const base = source.replace(/^src\//, 'dist/').replace(/\.tsx?$/, '')
        files.push(source)
        for (const suffix of ['.js', '.d.ts']) {
            const output = base + suffix
            const map = JSON.parse(readFileSync(output + '.map', 'utf8'))
            assert.deepEqual(map.sources, [posix.relative(posix.dirname(output), source)])
            files.push(output, output + '.map')
        }
    }

    // Copy only current modules, even when dist still contains obsolete build output.
    for (const file of ['LICENSE.txt', 'README.md', ...files]) {
        const target = join(stage.path, file)
        mkdirSync(dirname(target), { recursive: true })
        copyFileSync(file, target)
    }
    writeFileSync(join(stage.path, 'package.json'), JSON.stringify(manifest, null, 4) + '\n')
    pack(stage.path, files, { main: 'dist/index.js', types: 'dist/index.d.ts' })
} finally {
    stage.remove()
}
