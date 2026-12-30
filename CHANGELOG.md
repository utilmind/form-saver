# Changelog

Vanilla, React and jQuery have independent version numbers. Each entry lists its own release status.

## Unreleased

- The demo adds an optional jsDelivr build with local fallback for Vanilla Full, Lite and jQuery. The default build still uses local scripts.

## form-saver-vanilla 0.2.0 — 2026-12-29

- Full and Lite add `clearValues()` to empty managed controls and save immediately. Use `resetValues()` to restore HTML defaults or `clearStoredValues()` to delete a draft without changing the form.
- On forms, both clear and reset now dispatch a bubbling, cancelable `reset` event before changing values. Read `event.detail.action` for `clear` or `reset`. Calling `preventDefault()` cancels the action and its save. Earlier pending edits keep their timers.
- Single selects honor the last explicit `selected` option. Without one, dropdowns skip disabled choices and disabled groups. Lists with `size > 1` stay unselected.
- Fields named after DOM methods such as `querySelectorAll` and `addEventListener` no longer interrupt scanning or edit tracking. Full also handles a field named `contains` during focused reload recovery.

## form-saver-react 0.5.0 — 2026-12-29

- `useFormSaverDom` adds `clearValues()`. Pass `actionsRef` to `FormSaverScope` to call `clearValues()` and `resetValues()` from a parent. Controlled `useFormSaver` keeps its typed `resetValues(nextValues)` API.
- **Upgrading from 0.4.0.** DOM resets now skip excluded fields and dispatch a script-generated `reset` on form roots. In `onReset`, read `event.nativeEvent.detail.action` to distinguish clearing from resetting. Calling `preventDefault()` also cancels the save. Use a native reset button to reset the entire form, including ignored controls.
- DOM scopes now follow HTML defaults for single selects, including disabled options and list boxes. Exclude [entire radio groups](./README.md#excluding-radio-groups) to preserve the current selection.
- Controls named after DOM methods no longer interfere with scanning, delegated edits, cleanup or saving the focused field before reload.

## form-saver-jquery 3.1.0 — 2026-12-29

- Chainable `$form.clearValues()` and `$form.resetValues()` update managed controls and Twitter Typeahead, trigger `change` and save once immediately. Both skip `.no-reset` fields.
- **Upgrading from 3.0.0.** Full `.reset-fields` buttons now use the built-in reset. FormSaver no longer calls an external `$.fn.resetForm` plugin. [Partial resets](https://github.com/utilmind/form-saver/blob/master/jquery/README.md#partial-resets-and-exclusions) still support `data-def` and can change `.no-save` fields. Put `.no-reset` on each control to protect it.
- Form actions and partial resets dispatch a bubbling, cancelable `reset` before making changes. Read `event.originalEvent.detail.action` in jQuery. Calling `preventDefault()` skips the action and its save.
- Single selects follow HTML defaults. Multiple selects preserve selected disabled options, including those inside disabled groups, in drafts and links.
- Fields named after DOM methods such as `querySelectorAll` or `getAttribute` no longer block saving, restoration or reset buttons.

## form-saver-vanilla 0.1.0 — 2026-12-29

- First release for native HTML forms. [Full and Lite](./vanilla/README.md) ship in one package with ES modules, standalone browser scripts and TypeScript declarations. Neither build needs a runtime dependency.
- Import `form-saver-vanilla/lite` for local or session drafts. The DOM controller handles dynamically added fields, debounced changes, focused autosave and pending edits on unload. The default delays are 99 ms and 30 seconds.
- Import `form-saver-vanilla` for Full. Enable `urlHash` for partial links, map prefixes, URL-only forms and recovery of focused edits on reload. Use `createFormUrl()` to generate a link without changing the address.
- Both builds share the React DOM draft format. Scoped resets leave excluded fields alone. Run `npm run pack:vanilla` to verify the installed archive or `npm run pack:all` to prepare all three packages.

## form-saver-react 0.4.0 — 2026-12-29

### Upgrading from 0.3.0

- Use `storage: 'local'` (default), `'session'` or `false`. Rename `urlHash.keepFirstHashPart` to `urlHash.keepPrefix` and `restoreOnMount` to `restoreOnInit`. Both hooks support skipping the initial restore and URL sync. `getStorage(false)` avoids browser storage entirely.
- Replace `urlHash.restoreMode: 'replace'` with `urlHash.resetMissing: true`. Omit the option for partial updates. Remove `arraySeparator` and imports of `DEF_FORM_SAVER_HASH_ARRAY_SEPARATOR`. The third argument of `serializeFormValuesToUrlHash(values, defaults, includeEmpty)` now controls empty values.
- Standalone `restoreUrlHashFromStorage` requires `defaultValues` when no active URL form supplies a field list. This keeps excluded and stale fields out of links while preserving drafts shared by multiple forms.
- The package targets ES2020. See the [React guide](./react/README.md) for browser requirements and examples.

### Changes and fixes

- Both hooks share persistence and edit timers. `useFormSaverDom` and `FormSaverScope` use the Vanilla DOM controller. Single-field edits compare only the edited value. Disabling a controlled form cancels pending timers.
- Changing `storageKey` isolates pending edits and URL parameters from the previous record. Save before switching if you need to retain pending changes.
- Fixed duplicate `mapBeforeSave` calls when a storage write fails during DOM link restoration. Fixed native reset with a control named `reset`.
- React and Vanilla preserve special field names such as `constructor`, `toString` and `__proto__`. Their link helpers serialize explicit nulls as empty values and still read legacy nullable links.

## form-saver-jquery 3.0.0 — 2026-12-29

### Upgrading from 2.0.0

- **URL sync is off by default.** Enable `urlHash: true` or pass an options object. Move `keyField` under `urlHash` and use an explicit name instead of `true`. Replace `keep1stHash` with `urlHash.keepPrefix`. All supported jQuery versions now process controls in DOM order.
- Pass one options object to initialization and global save/load helpers. String shorthand, positional flags and implicit keys were removed. Supply a nonempty `storageKey` unless `storage: false`. Replace `noUseStorage` with `storage` using `'local'`, `'session'` or `false`. Update URL-only callers before upgrading to avoid unintended local writes. Cleanup helpers also select storage by name.
- Rename `storePasswords` to `includePasswords` and `load` to `restoreOnInit`. Remove the startup `reset` option and `arraySeparator`. Replace `restoreMode: 'replace'` with `urlHash: { resetMissing: true }`.
- **Migrate drafts or choose a new key.** Drafts now use `{ values, meta: { savedAt } }` with an optional `meta.disabled` list. Move `_fs_ts` and `_fs_disabled` into metadata. `onLoadStorage` receives field values only. Older flat drafts are ignored and overwritten on the next save. Legacy side keys are left untouched. See the [migration guide](./jquery/README.md#url-encoding-and-older-links).

### Changes and fixes

- The TypeScript adapter shares DOM filters, edit timers, storage and URL helpers with Vanilla. Both classic ES5 scripts retain their npm paths. Declarations cover plugins and global helpers. From a checkout, run `npm run build:jquery` and load `jquery/dist/form-saver.src.js`.
- Cleared text and textarea defaults persist as `""`. A cleared radio group persists as JSON `null`. Native reset still restores the HTML defaults.
- Fixed whole-form `.reset-fields` with the optional `resetForm()` plugin and controls named `reset`. Passwords stay excluded by default. Opting in enables password-only edits, focused autosave and reload recovery.
- `.save-disabled-state` restores both states, including flag-only links. With `writeEmpty: true` an enabled field writes `d-city=0`. Disabled flags no longer mask focused edits on reload.

## Shared behavior in Vanilla Full 0.1.0, React 0.4.0 and jQuery 3.0.0

- `urlHash.resetMissing` and `urlHash.writeEmpty` default to `false`. The first resets omitted fields on recognized links. The second writes empty fields, empty lists and default checkbox states. Explicit empty parameters clear their fields independently of either option.
- Arrays use comma-separated items. Readers accept repeated names and mixed lists. Regenerate links using custom separators. Hash changes preserve `history.state`.
- Only `1` checks a single checkbox. Groups keep literal values. `#status=` clears a radio group even with an empty option. `#status=null` selects the literal `null` option when present.
- A cleared single select stores `""` even if the first option is nonempty. Vanilla Lite shares this draft behavior.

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
