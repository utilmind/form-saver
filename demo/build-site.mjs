import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { URL } from 'node:url'

const require = createRequire(new URL('../jquery/package.json', import.meta.url))
const { version: vanillaVersion } = require('../vanilla/package.json')
const { version } = require('../jquery/package.json')
const jqueryDir = dirname(require.resolve('jquery'))
const typeaheadDir = dirname(require.resolve('typeahead.js'))
const revisions = new Map()
const out = 'demo/dist'
const header = await readFile('demo/site/header.html', 'utf8')

for (const dir of ['assets', 'vanilla/lite', 'jquery', 'react/about']) {
    await mkdir(join(out, dir), { recursive: true })
}

for (const [source, target] of [
    ['demo/site/mark.svg', 'mark.svg'],
    ['demo/site/site.css', 'assets/site.css'],
    ['demo/react/src/styles.css', 'assets/forms.css'],
    ['demo/site/draft.js', 'assets/draft.js'],
    ['demo/vanilla/playground.js', 'assets/vanilla.js'],
    ['vanilla/dist/form-saver.min.js', 'assets/form-saver.min.js'],
    ['vanilla/dist/form-saver.lite.min.js', 'assets/form-saver.lite.min.js'],
    ['demo/jquery/playground.js', 'assets/playground.js'],
    [join(jqueryDir, 'jquery.min.js'), 'assets/jquery.min.js'],
    [join(typeaheadDir, 'typeahead.jquery.min.js'), 'assets/typeahead.jquery.min.js'],
    [join(typeaheadDir, '..', 'LICENSE'), 'assets/typeahead.LICENSE.txt'],
    ['jquery/dist/form-saver.js', 'assets/form-saver.js'],
    ['jquery/dist/form-saver.src.js', 'assets/form-saver.src.js'],
    ['LICENSE.txt', 'LICENSE.txt']
]) {
    await copyFile(source, join(out, target))
    // Demo builds may use new methods before a package version changes.
    if (target.startsWith('assets/')) {
        revisions.set(
            target,
            createHash('sha256')
                .update(await readFile(source))
                .digest('hex')
                .slice(0, 12)
        )
    }
}

// The React build includes the form styles. Load the shared site theme after them.
for (const [source, target, active, build] of [
    ['demo/site/index.html', 'index.html', '/', 'lite'],
    ['demo/vanilla/index.html', 'vanilla/index.html', '/vanilla/', 'full'],
    ['demo/vanilla/index.html', 'vanilla/lite/index.html', '/vanilla/', 'lite'],
    ['demo/jquery/index.html', 'jquery/index.html', '/jquery/'],
    ['demo/dist/react/index.html', 'react/index.html', '/react/']
]) {
    const page = await readFile(source, 'utf8')
    const nav = header.replace('href="' + active + '"', 'aria-current="page" href="' + active + '"')
    const links = ['<link rel="icon" href="/mark.svg" type="image/svg+xml">']
    if (active !== '/react/') {
        links.push('<link rel="stylesheet" href="/assets/forms.css">')
    }
    links.push('<link rel="stylesheet" href="/assets/site.css">')

    const html = page
        .replace('{{build}}', build)
        .replace(
            '{{vanillaScript}}',
            build === 'full' ? 'form-saver.min.js' : 'form-saver.lite.min.js'
        )
        .replaceAll('{{vanillaVersion}}', vanillaVersion)
        .replace('src="/assets/form-saver.js"', `src="/assets/form-saver.js?v=${version}"`)
        .replace('</head>', links.join('\n') + '\n</head>')
        .replace(/<body[^>]*>/, '$&\n' + nav)
        .replace(/"\/(assets\/[\w.-]+)(\?v=[^"]+)?"/g, (match, file, versionQuery) => {
            const revision = revisions.get(file)
            const separator = versionQuery ? '&amp;' : '?'
            return revision ? match.slice(0, -1) + separator + 'h=' + revision + '"' : match
        })
    await writeFile(join(out, target), html)
}

// Serve the nested route directly on static hosts without a global SPA fallback.
await copyFile(join(out, 'react/index.html'), join(out, 'react/about/index.html'))
