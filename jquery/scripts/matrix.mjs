import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import process from 'node:process'

const dir = process.env.JQUERY_DIR
if (!dir) {
    throw new Error(
        'Set JQUERY_DIR to a local directory containing the scripts listed in BENCHMARKS.md'
    )
}

for (const version of ['1.7', '1.12.4', '2.2.4', '3.7.1']) {
    process.stdout.write('jQuery ' + version + '\n')
    execFileSync(
        process.execPath,
        ['--test', 'jquery/test/plugin.test.mjs', 'scripts/hash-interop.test.mjs'],
        {
            stdio: 'inherit',
            env: {
                ...process.env,
                JQUERY_VERSION: version,
                JQUERY_FILE: resolve(dir, version + '.js')
            }
        }
    )
}
