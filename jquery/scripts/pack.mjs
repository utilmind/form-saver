import { pack } from '../../scripts/pack.mjs'

pack('./dist', ['CHANGELOG.md', 'form-saver.d.ts', 'form-saver.js', 'form-saver.src.js'], {
    types: 'form-saver.d.ts',
    main: 'form-saver.src.js',
    unpkg: 'form-saver.js',
    jsdelivr: 'form-saver.js'
})
