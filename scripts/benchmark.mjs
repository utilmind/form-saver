import assert from 'node:assert/strict'
import console from 'node:console'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { cpus } from 'node:os'
import process from 'node:process'
import { chromium } from 'playwright-core'
import { build } from 'vite'

// Optional local fixtures let us compare the same plugin on older jQuery builds.
const jqueryDir = process.env.JQUERY_DIR
const versions = ['1.7', '1.12.4', '2.2.4', '3.7.1']
const require = createRequire(import.meta.url)
const { output } = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
        write: false,
        rolldownOptions: { input: 'scripts/benchmark-page.mjs' }
    }
})
assert.equal(output.length, 1)
const scripts = [
    readFileSync(require.resolve('jquery'), 'utf8'),
    readFileSync('jquery/dist/form-saver.js', 'utf8'),
    output[0].code
]
const fixtures = new Map()
if (jqueryDir) {
    for (const version of versions) {
        fixtures.set(version, readFileSync(jqueryDir + '/' + version + '.js', 'utf8'))
    }
}
const lite = readFileSync('vanilla/dist/form-saver.lite.min.js', 'utf8')
const full = readFileSync('vanilla/dist/form-saver.min.js', 'utf8')
const browser = await chromium.launch({ channel: process.env.BENCH_CHANNEL || 'chrome' })

function median(numbers) {
    return numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)].toFixed(3)
}

try {
    console.log(
        cpus()[0].model,
        process.version,
        browser.version(),
        'jQuery',
        jqueryDir ? versions.join(', ') : require('jquery/package.json').version,
        'React',
        require('react/package.json').version
    )
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    // Give storage a real origin without a server or a user's browser profile.
    await page.route('**/*', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<!doctype html><body>' })
    )
    for (const urlHash of [false, true]) {
        const modes = jqueryDir ? [...versions] : ['jquery', 'dom', 'controlled', 'full']
        if (!jqueryDir && !urlHash) {
            modes.push('lite')
        }
        console.log(urlHash ? 'storage + hash' : 'storage')
        for (const count of [10, 100, 500]) {
            const results = Object.fromEntries(modes.map((mode) => [mode, []]))
            for (let round = 0; round < 15; ++round) {
                for (const mode of modes) {
                    await page.goto('http://localhost/')
                    if (jqueryDir) {
                        scripts[0] = fixtures.get(mode)
                    }
                    for (const content of scripts) {
                        await page.addScriptTag({ content })
                    }
                    if (jqueryDir && round === 0) {
                        assert.equal(await page.evaluate(() => globalThis.jQuery.fn.jquery), mode)
                    }
                    if (mode === 'lite' || mode === 'full') {
                        await page.addScriptTag({ content: mode === 'lite' ? lite : full })
                    }
                    const sample = await page.evaluate(
                        ({ mode, count, urlHash }) => {
                            return Promise.race([
                                globalThis.benchmark({ mode, count, urlHash }),
                                new Promise((_, reject) =>
                                    globalThis.setTimeout(
                                        () => reject(new Error('Restore timed out: ' + mode)),
                                        5000
                                    )
                                )
                            ])
                        },
                        { mode: jqueryDir ? 'jquery' : mode, count, urlHash }
                    )
                    results[mode].push(sample)
                }
                modes.push(modes.shift())
            }
            for (const mode of modes) {
                const samples = results[mode]
                console.log(
                    count,
                    mode,
                    'mount ms',
                    median(samples.map((s) => s.mount)),
                    'edit ms',
                    median(samples.map((s) => s.save))
                )
            }
        }
    }
} finally {
    await browser.close()
}
