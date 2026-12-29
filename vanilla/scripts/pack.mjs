import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { pack, workspace } from '../../scripts/pack.mjs'
import { verifyArchive } from './verify-archive.mjs'

const stage = mkdtempDisposableSync(join(tmpdir(), 'form-saver-vanilla-'))
try {
    const manifest = { ...workspace }
    delete manifest.private
    delete manifest.devDependencies
    delete manifest.scripts
    assert.equal(manifest.type, 'module')
    assert.equal(manifest.dependencies, undefined)
    assert.equal(manifest.peerDependencies, undefined)
    assert.deepEqual(manifest.exports['.'], { types: manifest.types, import: manifest.main })
    assert.deepEqual(manifest.exports['./lite'], {
        types: './dist/vanilla/src/lite.d.ts',
        import: './dist/form-saver.lite.js'
    })

    // Copy only the public bundles and their declaration graph, never the entire build tree.
    for (const file of manifest.files) {
        const target = join(stage.path, file)
        mkdirSync(dirname(target), { recursive: true })
        copyFileSync(file, target)
    }
    writeFileSync(join(stage.path, 'package.json'), JSON.stringify(manifest, null, 4) + '\n')
    const archive = pack(
        stage.path,
        manifest.files.filter((file) => file.startsWith('dist/')),
        {
            main: 'dist/form-saver.js',
            types: 'dist/vanilla/src/index.d.ts',
            unpkg: 'dist/form-saver.min.js',
            jsdelivr: 'dist/form-saver.min.js'
        }
    )
    verifyArchive(archive)
} finally {
    stage.remove()
}
