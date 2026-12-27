import { pack } from '../../scripts/pack.mjs'

pack('./dist', ['CHANGELOG.md', 'form-saver.js', 'form-saver.src.js'], {
    main: 'form-saver.src.js',
    unpkg: 'form-saver.js',
    jsdelivr: 'form-saver.js'
})
