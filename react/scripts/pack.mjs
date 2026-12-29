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

// Mirror the repository layout under src/ so relative imports resolve inside the archive.
const stage = mkdtempDisposableSync(join(tmpdir(), 'form-saver-react-'))
try {
    const manifest = { ...workspace }
    delete manifest.private
    delete manifest.devDependencies
    delete manifest.scripts
    assert.equal(manifest.type, 'module')
    assert.deepEqual(manifest.exports['.'], { types: manifest.types, import: manifest.main })

    const files = ['dist/index.js', 'dist/index.d.ts']
    for (const file of ['LICENSE.txt', 'README.md', ...files]) {
        const target = join(stage.path, file)
        mkdirSync(dirname(target), { recursive: true })
        copyFileSync(file, target)
    }

    // Use the source list to exclude stale compiler output from previous builds.
    const sources = globSync(['core/**/*.ts', 'react/src/**/*.{ts,tsx}'], { cwd: '..' })
    for (const file of sources) {
        const source = file.replaceAll('\\', '/')
        const packaged = 'src/' + source
        const base = 'dist/' + source.replace(/\.tsx?$/, '')
        mkdirSync(dirname(join(stage.path, packaged)), { recursive: true })
        mkdirSync(dirname(join(stage.path, base)), { recursive: true })
        copyFileSync(join('..', source), join(stage.path, packaged))
        files.push(packaged)
        for (const suffix of ['.js', '.d.ts']) {
            const output = base + suffix
            const map = JSON.parse(readFileSync(output + '.map', 'utf8'))
            const dir = posix.dirname(output)
            assert.deepEqual(map.sources, [posix.relative(dir, '../' + source)])
            map.sources = [posix.relative(dir, packaged)]
            copyFileSync(output, join(stage.path, output))
            writeFileSync(join(stage.path, output + '.map'), JSON.stringify(map))
            files.push(output, output + '.map')
        }
    }

    writeFileSync(join(stage.path, 'package.json'), JSON.stringify(manifest, null, 4) + '\n')
    pack(stage.path, files, { main: 'dist/index.js', types: 'dist/index.d.ts' })
} finally {
    stage.remove()
}
