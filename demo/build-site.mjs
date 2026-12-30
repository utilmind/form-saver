import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { URL } from 'node:url'

const require = createRequire(new URL('../jquery/package.json', import.meta.url))
const { version: vanillaVersion } = require('../vanilla/package.json')
const { version: jqueryVersion } = require('../jquery/package.json')
const reactPages = createRequire(import.meta.url)('./react/src/pages.json')
const origin = 'https://form-saver.utilmind.com'
const pages = {
    '/': {
        title: 'FormSaver · Form persistence for Vanilla JS, React and jQuery',
        description:
            'Try FormSaver in your browser. Save drafts and filter settings in localStorage, sessionStorage or the URL with Vanilla JS, React and jQuery.'
    },
    '/vanilla/': {
        title: 'FormSaver Full — Save HTML forms to localStorage and the URL',
        description:
            'Try FormSaver Full with native HTML controls. Restore a draft, share search filters in the URL hash and see which values are saved.'
    },
    '/vanilla/lite/': {
        title: 'FormSaver Lite — Autosave HTML forms with Vanilla JS',
        description:
            'Try lightweight, dependency-free form autosave. FormSaver Lite restores native HTML fields from browser storage without changing the URL.'
    },
    '/jquery/': {
        title: 'FormSaver jQuery — Autosave, restore and reset HTML forms',
        description:
            'Try the FormSaver jQuery plugin with Twitter Typeahead. Save drafts in localStorage or sessionStorage, share a URL and compare clearing with resetting.'
    },
    [reactPages.demo.path]: reactPages.demo,
    [reactPages.about.path]: reactPages.about
}

function metadata(path) {
    const { title, description } = pages[path]
    const url = origin + path
    const preview = origin + '/preview.png'
    const software = {
        '@context': 'https://schema.org',
        '@type': 'SoftwareSourceCode',
        name: 'FormSaver',
        description,
        codeRepository: 'https://github.com/utilmind/form-saver',
        programmingLanguage: 'TypeScript',
        url,
        image: preview
    }
    return `<title>${title}</title>
    <meta name="description" content="${description}">
    <link rel="canonical" href="${url}">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="FormSaver">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:url" content="${url}">
    <meta property="og:image" content="${preview}">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="FormSaver showing a restored draft with Vanilla JS, React and jQuery demos">
    <meta name="twitter:card" content="summary_large_image">
    ${path === '/' ? '<script type="application/ld+json">' + JSON.stringify(software) + '</script>' : ''}`
}

const jqueryDir = dirname(require.resolve('jquery'))
const typeaheadDir = dirname(require.resolve('typeahead.js'))
const cdn = process.argv.includes('--cdn')
const revisions = new Map()
const out = 'demo/dist'
const header = await readFile('demo/site/header.html', 'utf8')

for (const dir of ['assets', 'vanilla/lite', 'jquery', 'react/about']) {
    await mkdir(join(out, dir), { recursive: true })
}

for (const [source, target] of [
    ['demo/site/preview.png', 'preview.png'],
    ['demo/site/mark.svg', 'mark.svg'],
    ['demo/site/site.css', 'assets/site.css'],
    ['demo/react/src/styles.css', 'assets/forms.css'],
    ['demo/site/start.js', 'assets/start.js'],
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

function demoScripts(build, entry) {
    const file = build === 'full' ? 'form-saver.min.js' : 'form-saver.lite.min.js'
    const local = build ? file + '?v=' + vanillaVersion : 'form-saver.js?v=' + jqueryVersion
    const demo = '/assets/' + entry
    if (!cdn) {
        return `<script defer src="/assets/${local}"></script>
    <script defer src="${demo}"></script>`
    }

    const packagePath = build
        ? `form-saver-vanilla@${vanillaVersion}/dist/${file}`
        : `form-saver-jquery@${jqueryVersion}/form-saver.js`
    return `<script defer src="https://cdn.jsdelivr.net/npm/${packagePath}"></script>
    <script defer src="/assets/start.js" data-fallback="/assets/${local}" data-demo="${demo}"></script>`
}

// Both React routes use the same Vite entry, with distinct metadata on direct requests.
const reactEntry = await readFile(join(out, 'react/index.html'), 'utf8')

// The React build includes the form styles. Load the shared site theme after them.
for (const [source, target, active, build, entry] of [
    ['demo/site/index.html', 'index.html', '/', 'lite', 'draft.js?v=' + vanillaVersion],
    ['demo/vanilla/index.html', 'vanilla/index.html', '/vanilla/', 'full', 'vanilla.js'],
    ['demo/vanilla/index.html', 'vanilla/lite/index.html', '/vanilla/', 'lite', 'vanilla.js'],
    ['demo/jquery/index.html', 'jquery/index.html', '/jquery/', null, 'playground.js'],
    [null, 'react/index.html', '/react/'],
    [null, 'react/about/index.html', '/react/']
]) {
    const path = '/' + target.replace(/index\.html$/, '')
    const page = source
        ? await readFile(source, 'utf8')
        : reactEntry
              .replace('<title>FormSaver React Demo</title>', '{{metadata}}')
              .replace(
                  '<div id="root"></div>',
                  `<div id="root"><main class="app-shell"><h1>${pages[path].title}</h1><p>${pages[path].description}</p></main></div>`
              )
    const nav = header.replace('href="' + active + '"', 'aria-current="page" href="' + active + '"')
    const links = ['<link rel="icon" href="/mark.svg" type="image/svg+xml">']
    if (active !== '/react/') {
        links.push('<link rel="stylesheet" href="/assets/forms.css">')
    }
    links.push('<link rel="stylesheet" href="/assets/site.css">')

    const html = page
        .replace('{{metadata}}', () => metadata(path))
        .replace('{{build}}', build)
        .replace('{{formSaverScripts}}', () => demoScripts(build, entry))
        .replace('</head>', links.join('\n') + '\n</head>')
        .replace(/<body[^>]*>/, '$&\n' + nav)
        .replace(/"\/(assets\/[\w.-]+)(\?v=[^"]+)?"/g, (match, file, versionQuery) => {
            const revision = revisions.get(file)
            const separator = versionQuery ? '&amp;' : '?'
            return revision ? match.slice(0, -1) + separator + 'h=' + revision + '"' : match
        })
    await writeFile(join(out, target), html)
}

// About demonstrates navigation. List only the landing page and the four playgrounds.
const locations = Object.keys(pages)
    .filter((path) => path !== reactPages.about.path)
    .map((path) => `    <url><loc>${origin}${path}</loc></url>`)
await writeFile(
    join(out, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${locations.join('\n')}
</urlset>
`
)
await writeFile(
    join(out, 'robots.txt'),
    `User-agent: *
Allow: /

Sitemap: ${origin}/sitemap.xml
`
)
