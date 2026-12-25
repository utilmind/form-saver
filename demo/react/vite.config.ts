/**
 * Vite configuration for the local demo app.
 *
 * The demo imports the package through the public name "form-saver-react", but
 * the alias below points that name at ../../react/src/index.ts so development always uses
 * the current local source rather than a built npm package.
 */

import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const currentDir = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
    plugins: [react()],
    resolve: {
        alias: {
            'form-saver-react': resolve(currentDir, '../../react/src/index.ts')
        }
    }
})
