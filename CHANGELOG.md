# Changelog

Vanilla, React and jQuery have independent version numbers. Each package lists its own release status.

## Unreleased

- jQuery now writes `d-city=0` for an enabled `.save-disabled-state` field named `city` when `urlHash.writeEmpty` is enabled. This lets a shared link override a disabled HTML default. Compact links and draft metadata keep their existing format.

- Fixed radio groups with an empty option and a checked default. Across Vanilla Full, React and jQuery, `#status=` clears the selection, as does omitting the group from a recognized link with `resetMissing: true`. Storage can still distinguish a selected empty option from no selection.

- Fixed jQuery `includePasswords: true` for password-only edits, focused autosave and reload recovery. Password fields remain excluded by default.

- Fixed jQuery `.reset-fields` when a control named `reset` hides the native form method, including pages with the optional `resetForm()` plugin.

- Fixed React DOM `resetValues()` and `resetDomFormValues()` when a control named `reset` shadows the native form method.

- jQuery now restores enabled and disabled states for `.save-disabled-state` controls, including flag-only links such as `#d-city=0`. Disabled flags no longer prevent recovery of a focused edit on reload.

- jQuery now stores a cleared radio group as JSON `null`. Reloading a draft preserves the cleared selection even when `writeEmpty` omits it from the URL. Native reset still restores the HTML default.

- React now isolates records when `storageKey` changes in either hook. Pending edits and unchanged URL parameters from the previous record no longer populate the new draft.

- React now uses the shared edit timers in both hooks. Disabling a controlled form cancels pending timers. Single-field edits compare only the edited value.

- React hooks now share draft and URL handling. Fixed a second call to `mapBeforeSave` in DOM forms when restoring a link and the storage write fails.

- Unified URL parsing for single checkboxes. Only the exact value `1` turns it on. Other explicit values, including `0`, `true`, `false` and an empty value, turn it off. Writes still use `1` and `0`.
- Fixed empty radio links and stored nulls selecting a radio with the literal value `"null"`. Explicit `#status=null` still selects that option.

- **Breaking URL API change.** Removed `arraySeparator` and the React export `DEF_FORM_SAVER_HASH_ARRAY_SEPARATOR`. Vanilla Full, React and jQuery write comma-separated lists and accept repeated names on read. Regenerate links with custom delimiters. Remove the separator argument from `serializeFormValuesToUrlHash(values, defaults, includeEmpty)` calls.

- Fixed cleared single selects in Vanilla, React DOM and jQuery. Drafts retain `""` after `#color=` or `selectedIndex = -1`. Native reset still restores the default option.

- **Breaking jQuery storage change.** Drafts now use `{ values, meta: { savedAt } }` with optional `meta.disabled`. [Migrate old drafts](./jquery/README.md#url-encoding-and-older-links) or change the storage key. `onLoadStorage` receives field values only.
- Fixed jQuery restoring HTML defaults after clearing inputs and textareas. Native reset still restores the defaults.

- Consolidated storage selection across all adapters. The React `getStorage(false)` helper returns `null` without touching browser storage.

- **Breaking jQuery API change.** Use a single options object for initialization and global save/load calls. Removed positional flags, string shorthand, legacy storage aliases, implicit draft keys and the unscoped reload marker. Supply a nonempty `storageKey` unless `storage: false`. Update URL-only and session callers before upgrading to avoid unintended local writes. Cleanup helpers now select storage by name. All jQuery versions restore in DOM order. Replace `keyField: true` with an explicit name in `urlHash.keyField`. See [migration examples](./jquery/README.md#url-encoding-and-older-links).

- **Breaking changes.** Use `storage: 'local'` (default), `'session'` or `false` in React, Vanilla Full and jQuery. Lite requires storage. Rename React and Vanilla `keepFirstHashPart` and jQuery `keep1stHash` to `urlHash.keepPrefix`. React replaces `restoreOnMount` with `restoreOnInit`, now available in controlled mode too. Disabling it skips initial URL synchronization.
- **jQuery migration.** URL sync is off by default. Enable `urlHash: true` or move hash options such as `keyField` under `urlHash`. Replace `noUseStorage`, `storePasswords` and `load` with `storage`, `includePasswords` and `restoreOnInit`. See the [migration guide](./jquery/README.md). Removed the startup `reset` option. Disabled states now use the same JSON draft as field values. Legacy side keys are neither read nor deleted.

- **Breaking change.** Removed `restoreMode` without an alias. Use `urlHash.resetMissing` in all URL-enabled packages. Omit it for the former `'merge'` behavior or set it to `true` for `'replace'`.
- Added independent `writeEmpty` in the same locations. Both flags default to `false`. Enable writing to include cleared fields, empty lists and unchanged checkbox states. Empty parameters clear matching fields even when missing parameters are preserved. React and Vanilla Full now encode explicit null values as empty parameters in `createFormUrl`. Nullable templates still accept the previous `null` spelling.

- Added `npm run pack:vanilla` and included Vanilla in `npm run pack:all`. The Vanilla archive contains Full and Lite ES modules, standalone scripts and declarations. Packaging checks the installed archive in an isolated project.
- Fixed Vanilla and React handling of field names such as `constructor`, `toString` and `__proto__` in partial drafts, checkbox groups and URL parameters. Returned value maps keep their normal object prototype.
- Preserved the current `history.state` when React, Vanilla Full or jQuery updates or clears form parameters in the URL.
- Fixed React hash synchronization and manual restoration exposing excluded or stale draft fields. Forms sharing a storage key retain their drafts. Outside active URL forms, standalone `restoreUrlHashFromStorage` now requires `defaultValues` to identify shareable fields.
- Migrated jQuery to a TypeScript adapter with shared edit timers, DOM filters, URL and storage helpers. Both classic ES5 scripts retain their package paths. TypeScript declarations now cover the plugins and global helpers. From a source checkout, run `npm run build:jquery` and load `jquery/dist/form-saver.src.js` instead of `jquery/src/form-saver.src.js`.
- Kept the legacy jQuery 1.7 restore order for `keyField: true` and events. New links can reorder parameters on mixed forms to match the DOM order used by React and Vanilla.
- Fixed whole-form `.reset-fields` buttons without a target block, including the optional `resetForm()` integration.
- Moved React DOM and FormSaverScope to the Vanilla DOM controller. Both React hooks reuse the storage read for change detection when merging a draft. The public API is unchanged.
- Added Vanilla Full with optional URL sync, URL-only mode, partial links, map prefixes, shared link generation and reload recovery. Full and Lite share one DOM controller.
- Added Vanilla Lite for native DOM controls with local or session drafts, debounced saves, focused autosave and pending edits on reload. ESM and standalone browser builds share the React storage format.
- Extracted the common TypeScript modules without changing the React public API.

## form-saver-jquery 2.0.0 — 2026-12-28

- **Browser requirements.** Load a `URLSearchParams` polyfill before FormSaver on browsers without this API, including IE11. Removed the built-in fallback.
- Removed support for `window.lStorage` and `window.sStorage`. Blocked browser storage and quota errors no longer interrupt enabled URL sync. URL-only reset leaves local drafts untouched.
- Draft restoration and key removal now use native `JSON.parse()` even when `window.parseJSON` is present. Custom parsers for non-JSON drafts are no longer called.
- Fixed `keyField` in URL-only mode with and without a storage key. A named field is checked regardless of form order. `true` checks the first eligible field.
- **Breaking URL change.** Adopted React form encoding for names and values. Spaces use `+` and literal plus signs use `%2B`. Regenerate old JSON-array links. Multi-selects and same-name checkbox groups use compact lists, with `arraySeparator: false` for repeated parameters. Multi-select storage remains JSON. Checkbox groups now store their selected values as a JSON string.
- Preserved the opaque map segment on read, including prefixes that look like field names.
- Partial links update just the supplied fields on load and on same-page hash changes. Set `restoreMode: 'replace'` for snapshots.
- Same-page patches skip load callbacks for omitted fields and emit `restore` when replacing existing text.
- Extended `.no-save` to exclude all controls inside a container.
- Both `debounceMs` and `autosaveMs` accept integer strings, including `'0'`.
- Added optional `saveEvent: 'input'` and per-form `debounceMs`. The default remains `'change'` with a 99 ms delay for storage and immediate URL-only changes. Set `debounceMs: 0` to save synchronously.
- Added `autosaveMs` (milliseconds) for focused fields, including range sliders and color pickers. Each form saves at the interval measured from its first unsaved edit, even during continuous typing. Defaults to 30000 ms. Set `0` to disable. Ordinary changes retain the 99 ms delay and URL-only changes remain immediate.

## form-saver-react 0.3.0 — 2026-12-28

- **Changed restore default.** Partial links override individual draft fields on mount and current fields on same-page hash changes. Set `urlHash: { restoreMode: 'replace' }` for the previous snapshot behavior.
- Added `createFormUrl()` for selected values and exported `serializeFormValuesToUrlHash()` for compact fragments.
- Controlled bind helpers now include a ref to honor `.no-save` on fields and ancestors, as in DOM mode. An excluded parameter alone cannot trigger snapshot replacement.
- Reduced the default `debounceMs` from 150 to 99 ms.
- **Breaking change.** Renamed `saveNow()` to `saveForm()` in both hooks and `restoreNow()` to `loadForm()` in `useFormSaverDom`.
- **Breaking change.** Removed `version` from hooks, `FormSaverScope`, `writeStoredForm` and `FormSaverMeta`. Older drafts remain readable. Move any version-dependent migrations out of callbacks before upgrading.
- Failed storage writes no longer return an older draft as a successful save. Pending edits can still update an enabled URL hash during unload when storage is blocked or full.
- Extended focused autosave to range sliders and color pickers in controlled and DOM forms. Checkboxes, radio buttons and selects still use `change`.
- **Breaking change:** Renamed `autosaveIntervalSeconds` to `autosaveMs` and `DEF_FORM_SAVER_AUTOSAVE_INTERVAL_SECONDS` to `DEF_FORM_SAVER_AUTOSAVE_MS`. Multiply existing option values by 1000. The default remains 30 seconds (`30000` ms), and `0` still disables autosave.
- Added `urlHash.keyField` to all three React APIs. A missing or empty parameter rejects the entire form hash. FormSaver restores the saved draft or starts with the form defaults when no draft is available.
- Added URL-only mode to `useFormSaver`, `useFormSaverDom` and `FormSaverScope`. Set `storage: false` and `urlHash: true` to skip browser storage, including reload markers. The storage key is optional in this mode.
- TypeScript: `UseFormSaverOptions` and `UseFormSaverDomOptions` now use union types to require a key only for storage-backed forms. Consumers extending these interfaces should use a type intersection instead.

## form-saver-react 0.2.0 — 2026-12-27

- Added an ESM package with TypeScript declarations, source maps and matching sources. React 18 or later is a peer dependency. Import `useFormSaver`, `useFormSaverDom` and `FormSaverScope` from `form-saver-react`.
- Restored focused edits on reload even when a partial URL hash omits default DOM values. When navigation timing is available, a new shared link keeps priority over a stale edit.
- Accepted equivalent encodings of array field names, including raw brackets and spaces written as `%20`. Compact lists and repeated parameters remain supported.
- Kept the stored JSON format and public API compatible with the 0.1.3 local archive.

## form-saver-jquery 1.2.1 — 2026-12-27

- Packaged the readable `form-saver.src.js` and minified `form-saver.js` at the archive root. Both are ES5 browser scripts. Load either after jQuery 1.7 through 3.x. The plugin now works without a global `parseJSON` helper.
- Reserved an empty first segment such as `#&category=cafes` when `keep1stHash` is enabled and the form writes before the map. Clearing the last filter preserves an existing map position or removes the empty hash. The default hash format is unchanged.
- Fixed `noUseHash` and `noUseStorage` when both `storageKey` and `keep1stHash` are omitted. The implicit storage key is unchanged. Session-only and hash-only forms leave old local drafts untouched.
- Gave each jQuery form its own 99 ms save timer so edits in one form no longer cancel pending saves in another.
- Escaped reserved characters in field names while retaining support for older literal names. Dollar signs, malformed percent escapes, and JSON multi-select values with quotes or backslashes now restore correctly. An explicit empty array clears the selection.
- Scoped focused-field recovery to the storage key, area and save timestamp. When navigation timing is available, a reload can recover the latest edit while a new shared link retains priority. Recovery rebuilds the hash with `keyField` and keeps session-only restores out of local storage.

## Workspace and demo changes — 2026-12-27

- Moved the React demo to `demo/react/` and the jQuery source to `jquery/src/form-saver.src.js`. Update paths if you load files directly from a checkout.
- Added npm workspaces with a single root lockfile. Run `npm ci` from the repository root, then `npm run pack:react`, `npm run pack:jquery` or `npm run pack:all` to build and verify local archives. Use `npm run size` for compressed jQuery sizes.
- Published the [FormSaver demo](https://form-saver.utilmind.com/) with a local draft, a three-mode jQuery playground and the React demo under `/react/`.

## [0.1.3] - 2026-12-07: Avoid redundant replacement-save reads

- When `mergeUnknownKeys: false`, `writeStoredForm` no longer reads and parses the previous storage envelope before replacing it. The persisted values, save transform, metadata, error handling and default merge mode are unchanged.
- Added native tests of the built storage module to verify exact read/write counts, replacement and merge semantics, and unavailable storage operations. The existing package test command runs them before packaging.

## [0.1.2] - 2026-12-07: Native Node.js ESM compatibility

- Fixed relative imports and re-exports in the React package source to use explicit `.js` extensions; enabled NodeNext module resolution for the library build.
- Added a native Node.js test of the built public package entry point, including ESM loading and loading the ESM entry from CommonJS on supported Node versions. CI and the Windows packing script run the test after building.
- The Windows packing script now derives the archive version from `react/package.json`.
- Supersedes the compatibility-only 0.1.1 tarball without changing FormSaver behavior, stored values, public API, peer dependencies or the legacy jQuery implementation.

## [2026-09-04]: Compact URL hash arrays

### Added

- Added `urlHash.arraySeparator` to `useFormSaver`, `useFormSaverDom`, and `FormSaverScope` so arrays can be serialized into one readable hash parameter such as `statuses=ERROR,WARNING`.
- Added `arraySeparator` to the standalone `restoreUrlHashFromStorage()` options.
- Added URL hash and hook tests covering separator-delimited arrays, encoded separators inside individual values, and coexistence with `keepFirstHashPart`.

### Changed

- Separator-delimited array items are encoded individually before joining, preserving literal separator characters that belong to an item while keeping the configured separator readable in the address bar.
- Comma-separated array parameters are now the default, including with `urlHash: true`. Set `arraySeparator` to another non-empty string to override the separator, or to `false` / `''` to use repeated parameters.

## [2026-09-04]: Shared first URL hash segment

### Added

- Added `urlHash.keepFirstHashPart` to `useFormSaver`, `useFormSaverDom`, and `FormSaverScope`, providing the React equivalent of the legacy jQuery `keep1stHash` option.
- Added `keepFirstHashPart` to the standalone `restoreUrlHashFromStorage()` options.
- Added tests for preserving a map-style first hash segment, clearing only FormSaver-owned values, and reserving an empty first slot until the external hash owner writes its prefix.

### Changed

- URL hash restore now ignores the opaque first segment when `keepFirstHashPart` is enabled, including when unknown-key restoration is enabled.
- URL hash writes and clears preserve the current first segment and synchronize FormSaver values only after the first `&`.

## [2026-07-15]: React URL hash synchronization

### Added

- Added shared `saveEvent: 'change' | 'input'` behavior to controlled binders and DOM scopes. Text inputs and textareas now save on blur/change by default instead of persisting every keypress.
- Added `autosaveIntervalSeconds`, defaulting to 30 seconds, to periodically save a dirty focused text control without resetting the timer on every keypress. Set it to `0` to disable periodic autosave.
- Added exported defaults for debounce, save event, and focused-control autosave interval.
- Added optional readable URL hash synchronization to the controlled `useFormSaver` API through `urlHash: true`.
- Added deterministic restore priority where a recognized URL hash overrides browser storage without mixing stale local values.
- Added readable repeated hash parameters for array values and runtime type restoration based on `initialValues` or binder defaults.
- Added `clearUrlHashValues()` and configurable `restore` / `historyMode` URL hash options.
- Added automatic `urlHash` support to `useFormSaverDom` and `FormSaverScope` with the same hash-first/storage-fallback behavior as controlled forms.
- Added `restoreUrlHashFromStorage()` as both a hook helper and a standalone utility for route setups that keep form components mounted.
- Enabled URL hash synchronization in all three `react/demo` form examples.
- Added URL hash unit and hook integration tests.
- Added synchronous `beforeunload` flushing for pending controlled-form changes.
- Added focused-field reload recovery for controlled, DOM-hook, and scope APIs, matching the legacy jQuery behavior without weakening shared-hash priority.

### Changed

- Changed React URL hashes to omit empty strings, `null`, empty arrays, and empty array items.
- Restored omitted string, `null`, and array hash fields as empty state while preserving checkbox defaults and numeric runtime templates.
- Encoded standalone boolean checkbox deviations as compact `1` / `0` values and omitted checkbox state when it matches the controlled initial value or native DOM `defaultChecked`.
- Coordinated checkbox defaults across FormSaver instances sharing one storage key so one scope cannot reintroduce another scope's default checkbox into the hash.
- Avoided duplicate browser-storage writes when the prepared values are identical to the values already stored.
- Updated the demo to use the lightweight default change/blur persistence mode instead of forcing DOM save-on-input.
- Reused one prepared value set for browser storage and URL hash persistence so `mapBeforeSave` runs only once per save.
- Changed the demo navigation to use clean destination URLs and rely on FormSaver initialization, rather than demo-specific localStorage-to-hash serialization.
- Preserved merged values from shared storage keys when multiple FormSaver scopes synchronize one hash.
- Updated the React and repository documentation with URL hash usage, page-navigation behavior, and restore semantics.
- Fixed URL hash parsing so string values preserve their original case and incoming explicit empty parameters remain empty strings.
- Fixed focused-field F5 recovery when multiple FormSaver instances share one `storageKey`; unload saves are now coordinated before the final reload marker is written.
- Stopped rewriting the URL hash during `beforeunload`; the latest value is saved to storage and the hash is rebuilt after initialization, avoiding a visible new-hash → stale-hash → restored-hash sequence on F5.
- Made Vitest startup compatible with Node 25+ by disabling Node's built-in Web Storage only for test workers, preventing it from shadowing jsdom `localStorage`/`sessionStorage`.

## [2026-05-11]: Migration from jQuery to React

### Added

- Added the React + TypeScript FormSaver implementation under `react/`.
- Added SSR-safe storage helpers for `localStorage` and `sessionStorage`.
- Added `useFormSaver` with typed state helpers and form control binders.
- Added the first DOM auto-binding phase with native control helpers and `useFormSaverDom` for uncontrolled forms/containers.
- Added a Vite demo application under `react/demo/`.
- Added three demo tabs covering controlled bind helpers, direct `useFormSaverDom`, and `FormSaverScope asChild`.
- Added URL query parameter synchronization for the active demo tab through `?demo=controlled-bind`, `?demo=dom-hook`, and `?demo=scope-component`.
- Added Vitest unit tests for storage helpers, JSON envelope validation, merge behavior, key removal, prefix cleanup, SSR-safe storage behavior, DOM control collection/restoration helpers, React hook behavior, bind helpers, and SSR render safety.
- Added ESLint and Prettier configuration for the React module.
- Added GitHub Actions CI for React module checks and Vite demo build.
- Added `FormSaverScope` and DOM auto-binding documentation for lightweight uncontrolled native control usage.
- Added jsdom-based React hook tests for `useFormSaver` and `useFormSaverDom`.
- Added clearer documentation for controlled vs uncontrolled React controls.
- Made `useFormSaver` `initialValues` optional for simple bind-only controlled forms.
- Added safe controlled-state value helpers: `getValue`, `getString`, `getBoolean`, and `getArray`.

### Changed

- Updated the repository README to describe both the new React module and the preserved legacy jQuery plugin.
- Documented that the React storage format is independent from the legacy jQuery storage format.
- Marked the React package as side-effect-free to improve production tree-shaking of unused exports.
- Decided that dynamic DOM controls should use explicit `restoreNow()` in the MVP instead of a built-in `MutationObserver`.
- Decided that the public brand is FormSaver, while the package keeps a lowercase npm-compatible name.

### Notes

- The React module is not published to npm yet.
- GitHub Actions CI is used only for automated checks. It does not deploy the project and does not publish anything to npm.
