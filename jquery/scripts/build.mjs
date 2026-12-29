import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { minify } from 'terser'
import ts from 'typescript'
import { build } from 'vite'

const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const { output } = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
        write: false,
        minify: false,
        target: 'esnext',
        rolldownOptions: {
            input: 'src/index.ts',
            output: { format: 'iife' }
        }
    }
})
if (output.length !== 1 || output[0].imports.length) {
    throw new Error('Expected a standalone classic script')
}

// Downlevel the tree-shaken bundle only. Keep helpers private to this script.
const source =
    '(function () {\n' +
    ts.transpileModule(output[0].code, {
        compilerOptions: {
            target: ts.ScriptTarget.ES5,
            module: ts.ModuleKind.None,
            removeComments: false
        }
    }).outputText +
    '})();\n'
const banner = '/*! FormSaver ' + pkg.version + ' | MIT | https://github.com/utilmind/form-saver */'

const result = await minify(source, {
    ecma: 5,
    // Hoist declarations and limit inlining to keep the ES5 bundle compact after gzip.
    compress: { passes: 3, hoist_funs: true, inline: 2 },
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
    types: './form-saver.d.ts',
    files: ['form-saver.d.ts', 'form-saver.src.js', 'form-saver.js', 'CHANGELOG.md']
}

await mkdir('dist', { recursive: true })
await writeFile('dist/form-saver.src.js', banner + '\n' + source)
await writeFile('dist/form-saver.js', result.code + '\n')
await copyFile('src/form-saver.d.ts', 'dist/form-saver.d.ts')
await copyFile('README.md', 'dist/README.md')
await copyFile('LICENSE.txt', 'dist/LICENSE.txt')
await copyFile('../CHANGELOG.md', 'dist/CHANGELOG.md')
await writeFile('dist/package.json', JSON.stringify(manifest, null, 4) + '\n')
