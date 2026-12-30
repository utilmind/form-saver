## Engineering priorities

Apply these priorities in order when evaluating changes to FormSaver.

1. Preserve correctness and URL compatibility across all implementations, including existing shared links.
2. Prefer runtime performance over smaller bundles. Measure representative forms before optimizing hot paths.
3. Keep shipped JavaScript compact and minimal. Compare minified, gzip and Brotli sizes without peer dependencies.
4. Reuse code where it helps maintainability. Avoid abstractions that compromise the priorities above.

Run `npm run benchmark` for the browser baseline before and after changes to the persistence or DOM hot paths. Compare on the same machine and browser. See [BENCHMARKS.md](BENCHMARKS.md) for the workload and reference measurements.

## Git workflow

- Start each change on a separate branch from the latest `origin/master`. Never commit or push directly to `master`.
- Merge into `master` only through a GitHub pull request using **Squash and merge**. Each PR must produce one commit on `master`. Never use a merge commit, rebase merge or direct fast-forward to integrate a branch.
- After the PR is merged, update local `master` from `origin/master`. Verify that the source branch has no unmerged changes, then delete it locally and on GitHub.

## Code Style and Readability

- Use four spaces and single quotes in TypeScript and JavaScript. Write one statement per line. Wrap long expressions for readability. Keep required separators in `for` headers and avoid ambiguous line breaks that could join statements.
- Use explicit semicolons in ES5 and classic JavaScript. Omit trailing semicolons in modern TypeScript, TSX and Node.js `.mjs` tools and tests.
- Prefer prefix updates such as `++i`. Use commas in single-line type literals and no delimiters between members on separate lines.
- Leave one blank line between adjacent functions and methods, and between a function and a neighboring type, interface or other top-level declaration. Keep documentation comments attached to the declaration they describe.
- Match the style and readability of the surrounding code. Do not compress code to minimize line count.
- Always use braces for `if`, `else`, `for`, `for...of`, `while`, and `do`, including single-statement bodies.
- Prefer explicit, readable control flow over dense one-line expressions and conditional object spreads.
- Separate distinct logical phases with blank lines.
- Write concise English comments for non-obvious decisions, especially form restoration, hash ownership, URL and storage precedence, and event cleanup.
- Prefer direct optional properties over conditional object-spread plumbing unless property presence itself has semantic meaning.
- When the same non-trivial condition or derived value is needed more than once, compute it once in a clearly named constant and reuse it instead of repeating the expression.
- Reuse shared helpers and types when the same transformation appears more than once.
- Before finishing a non-trivial code change, review the final diff for readability, scope creep, duplicated logic, stale diagnostics, and temporary implementation artifacts.

## Project structure and compatibility

- Use Node.js 24 and npm workspaces. Run `npm ci` from the repository root. Keep one root lockfile and independent package versions. Keep workspace manifests private.
- Build Vanilla and framework adapters on the shared TypeScript core. Keep each published API and storage format compatible. Bundle the required core modules without adding runtime dependencies between packages. Keep Typeahead, custom value hooks and jQuery events. Use the object-based jQuery API without legacy positional flags, option aliases or implicit storage keys.
- Review `FEATURE-COMPARISON.md` after every enhancement or fix to any package. Verify the affected rows against the implementations and tests, including Vanilla Lite, Vanilla Full and both React modes. Update the comparison in the same commit whenever a feature, default, limitation, example or version changes. Check the links from the root README.
- Keep proposals in `TODO-sync-functionality.md` separate from shipped behavior. When implementing an item, update its status and the comparison together. Do not treat an idea awaiting approval as a requirement.
- Edit the jQuery adapter in `jquery/src/index.ts` and its classic-script declarations in `jquery/src/form-saver.d.ts`. Preserve its ES5 classic script interface, global jQuery integration, public helpers and class names. Test synthetic events, valHooks, Typeahead and the shared draft envelope with jQuery field values. Keep changes local and avoid reformatting unrelated code. The plugin must work with or without utilmind commons.
- Keep framework-independent persistence, DOM helpers and value types in `core/`. Use relative imports and keep React and jQuery out of this directory. Run `npm run typecheck:core` in isolation and `npm run pack:react` when changing module layout.
- Keep Vanilla Lite independent of URL code. Use `core/domController.ts` for DOM events, debounce, focused autosave and teardown in Lite, Full and React DOM. Use the same edit timers for jQuery with its direct event bindings. Keep React hooks and shared-key subscriptions in the React adapter. Keep both builds free of external runtime dependencies. Run `npm run build:vanilla` to inspect minified, gzip and Brotli sizes and test both ESM and the standalone browser script.
- Edit React code in `react/src/`. Preserve strict TypeScript, NodeNext-compatible relative imports with `.js` extensions and the typed public exports. Keep browser storage and DOM access safe during SSR and hydration.
- Test URL and storage precedence, reloads and compatibility with existing saved data when modifying persistence. With `urlHash.keepPrefix` enabled, preserve an existing map prefix. When filters are saved before the map loads, reserve an empty first segment (`#&field=value`). Cover both initialization orders and clearing the last filter.
- Keep the React demo in `demo/react/` on the public package API. Its Vite alias points to local source. Test the compiled entry separately.
- Keep package READMEs, root examples and `CHANGELOG.md` in sync with user-visible changes. Document breaking changes and migration steps.

## Local checks and packaging

- On Windows, run installs and builds in the shared checkout as the project owner. If running under a separate sandbox account, use a temporary checkout so generated files remain replaceable from the user's terminal.
- Run `npm run check` from the root after code changes. It checks formatting, lints with zero warnings, runs tests for all implementations, checks React types and builds the libraries and React demo.
- Run `npm run build` to rebuild all libraries. Never edit, format or commit generated files in `dist/`, dependency folders or release archives.
- Run `npm run site:build` after public demo changes. For changes to script loading or the site build, also test `npm run site:build:cdn` with jsDelivr available and blocked. Verify `/`, `/vanilla/`, `/vanilla/lite/`, `/jquery/`, `/react/` and `/react/about/` in `npm run site:preview`. Only `demo/dist/` contains deployable site files.
- Run `npm run size` after changing the jQuery plugin or minification. Compare minified, gzip and Brotli sizes against the previous build and investigate unexpected growth.
- Run `npm run pack:release` for the jQuery release archive in `_packs/`. Package only `jquery/dist/`. Preserve `package/form-saver.js` and `package/form-saver.src.js` at the archive root. Include `form-saver.d.ts`. Test both files as ES5 scripts after jQuery. For adapter changes use `npm run test:jquery:matrix` and `npm run benchmark` with `JQUERY_DIR` as described in BENCHMARKS.md.
- For React, run `npm run build:react` and `npm run test:package` before packing the React workspace. Keep React packaging independent of the jQuery release.
