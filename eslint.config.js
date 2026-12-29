// ESLint flat config for the React + TypeScript module.
// Formatting is handled by Prettier; ESLint focuses on correctness and code quality.

import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import js from '@eslint/js'
import prettierConfig from 'eslint-config-prettier'
import reactHooks from 'eslint-plugin-react-hooks'
import simpleImportSort from 'eslint-plugin-simple-import-sort'
import tseslint from 'typescript-eslint'

const tsconfigRootDir = dirname(fileURLToPath(import.meta.url))

const TS_FILES = [
    'core/**/*.ts',
    'jquery/src/**/*.ts',
    'vanilla/src/**/*.ts',
    'react/src/**/*.{ts,tsx}',
    'react/test/**/*.{ts,tsx}',
    'demo/react/src/**/*.{ts,tsx}',
    'demo/react/vite.config.ts',
    'react/vitest.config.ts'
]

export default [
    {
        ignores: [
            'vanilla/dist/**',
            'react/dist/**',
            'react/coverage/**',
            'node_modules/**',
            'demo/react/dist/**',
            'demo/react/node_modules/**'
        ]
    },

    js.configs.recommended,

    ...tseslint.configs.recommendedTypeChecked.map(function (config) {
        return {
            ...config,
            files: TS_FILES
        }
    }),

    {
        files: TS_FILES,
        languageOptions: {
            parserOptions: {
                project: ['./react/tsconfig.eslint.json', './jquery/tsconfig.json'],
                tsconfigRootDir
            }
        },
        plugins: {
            'react-hooks': reactHooks,
            'simple-import-sort': simpleImportSort
        },
        rules: {
            // TypeScript already checks undefined variables better than ESLint for TS files.
            'no-undef': 'off',

            // Keep the existing hook checks independent of React Compiler presets.
            'react-hooks/rules-of-hooks': 'error',
            'react-hooks/exhaustive-deps': 'warn',

            // Practical TypeScript hygiene.
            '@typescript-eslint/consistent-type-imports': [
                'warn',
                {
                    prefer: 'type-imports',
                    fixStyle: 'separate-type-imports'
                }
            ],
            '@typescript-eslint/no-non-null-assertion': 'warn',
            '@typescript-eslint/no-unnecessary-condition': 'warn',
            '@typescript-eslint/switch-exhaustiveness-check': 'error',

            // Import ordering and duplicate protection.
            'no-duplicate-imports': 'error',
            'simple-import-sort/imports': 'warn',
            'simple-import-sort/exports': 'warn',

            // Sensible baseline.
            eqeqeq: ['error', 'smart'],
            'no-console': 'off',
            'no-debugger': 'error',
            'prefer-const': 'error'
        }
    },

    {
        files: ['core/**/*.ts'],
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            regex: '^(?![.]/|[.][.]/)',
                            message: 'Keep the shared core independent of frameworks and packages.'
                        }
                    ]
                }
            ]
        }
    },

    // Keep this last so ESLint never fights Prettier formatting.
    prettierConfig
]
