import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { minify } from 'terser'

const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const source = await readFile(pkg.main, 'utf8')
const banner = '/*! FormSaver ' + pkg.version + ' | MIT | https://github.com/utilmind/form-saver */'

const result = await minify(source, {
    ecma: 5,
    format: { preamble: banner, comments: false }
})

// Publish dist as the package root so CDN URLs stay independent of the repository layout.
const manifest = {
    name: pkg.name,
    version: pkg.version,
    description: pkg.description,
    keywords: pkg.keywords,
    author: pkg.author,
    license: pkg.license,
    repository: pkg.repository,
    homepage: pkg.homepage,
    bugs: pkg.bugs,
    peerDependencies: pkg.peerDependencies,
    main: './form-saver.src.js',
    unpkg: './form-saver.js',
    jsdelivr: './form-saver.js',
    files: ['form-saver.src.js', 'form-saver.js', 'CHANGELOG.md']
}

await mkdir('dist', { recursive: true })
await writeFile('dist/form-saver.src.js', source)
await writeFile('dist/form-saver.js', result.code + '\n')
await copyFile('README.md', 'dist/README.md')
await copyFile('LICENSE.txt', 'dist/LICENSE.txt')
await copyFile('../CHANGELOG.md', 'dist/CHANGELOG.md')
await writeFile('dist/package.json', JSON.stringify(manifest, null, 4) + '\n')
