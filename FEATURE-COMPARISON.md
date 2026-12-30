# FormSaver feature comparison

This comparison covers [Vanilla 0.1.0](./vanilla/README.md), [React 0.4.0](./react/README.md) and [jQuery 3.0.0](./jquery/README.md). For proposed changes, see the [post-release plan](./TODO-sync-functionality.md).

Choose `useFormSaver` for controlled React state. For a direct comparison with `jQuery(form).initFormSaver()`, use `useFormSaverDom` or its wrapper `FormSaverScope`. Both operate on named controls in a form or a smaller DOM subtree. All implementations support field names such as `constructor`, `toString` and `__proto__`, including checkbox groups. In the upcoming release, Vanilla, React DOM and jQuery also support controls named `querySelectorAll` and `dispatchEvent`. Vanilla and React DOM protect delegated listeners from fields named `addEventListener` and `removeEventListener`.

## Vanilla Full and Lite

[Both Vanilla builds](./vanilla/README.md) share one npm archive. Import `form-saver-vanilla` for Full or `form-saver-vanilla/lite` for Lite. Both run without a framework. Vanilla, both React hooks and jQuery share the same debounce and focused autosave timers. `useFormSaverDom` and `FormSaverScope` also use the Vanilla DOM controller. Controlled forms keep their React state lifecycle. The jQuery adapter shares input filtering, storage access and URL helpers with Vanilla. Direct jQuery handlers preserve synthetic edits and custom value hooks. The tables below compare the React and jQuery adapters.

| Behavior | Vanilla | Comparison |
| --- | --- | --- |
| Initialization | `initFormSaver(root, options)` or `FormSaver.init()` | Native delegated events, including dynamically inserted controls like React DOM |
| Storage | Local or session, explicit key, merge unknown keys by default | Reads and writes React drafts. jQuery uses the same envelope but encodes lists and checkboxes differently |
| Timing | Change, 99 ms debounce, 30 s focused autosave, unload flush | Same default delays as React and jQuery |
| Clearing (unreleased) | Full and Lite expose `clearValues()` and keep `resetValues()` for defaults | Successful actions save immediately and skip excluded controls |
| Selection and reset | Named controls, scoped reset, ignores `.no-save` controls and containers | Uses the React DOM value model. Reset skips excluded controls |
| URL | Full opts in with `urlHash`. Lite never touches the URL | Full uses the React options and the shared React/jQuery wire format |
| Link-only mode | Full supports `storage: false` with `urlHash` enabled | Same as React and jQuery |
| Partial links | Full merges by default, supports replacement, string `keyField` and map prefixes. [Explicit links](./vanilla/README.md#partial-links-and-explicit-values) can include clears omitted from the automatic hash | Like React DOM, initial links patch drafts and navigation patches live fields |
| Link generation | Full exports `createFormUrl` and preserves `history.state` with `push` or `replace` | Same helper and history modes as React |
| Shared drafts | Full writes eligible fields from the current container to the URL | Other saved keys can remain in storage without appearing in the link |
| Framework features | None | React controlled inputs and jQuery Typeahead stay in their adapters |

On form roots, Vanilla, React DOM and jQuery dispatch one bubbling, cancelable `reset` event for each call. Read `detail.action` on the DOM event (`nativeEvent` in React or `originalEvent` in jQuery). Its value is `clear` for `clearValues()` and `reset` for `resetValues()`. Calling `preventDefault()` cancels the operation and its save. Non-form scopes emit no form event.

In the upcoming release, Vanilla, React DOM and jQuery reset single selects to the last explicit `selected` option. Without one, a dropdown selects the first enabled option outside disabled groups, while a list with `size > 1` has no selection.

Vanilla and React DOM preserve selected disabled options in multiple selects. The jQuery 3.1.0 preview does the same, including options inside disabled groups.

**[Mixed radio groups](./README.md#excluding-radio-groups).** Vanilla, React DOM and jQuery skip excluded radios. When a managed radio is checked during reset or restore, the browser unchecks any other selected option in the group, including an excluded one. Apply `.no-save` to the entire group. Controlled React bindings filter the shared field name as a unit.

## Option names across adapters

These names describe the current branch. React DOM includes `useFormSaverDom` and `FormSaverScope`. Controlled React uses `useFormSaver`. The two React APIs share options unless specified.

| Purpose | jQuery | React | Difference |
| --- | --- | --- | --- |
| Draft key | `storageKey` | `storageKey` | Required in both adapters unless storage is disabled. Both React hooks [reset managed values when switching keys](./react/README.md#switching-records) before applying the new draft or link. |
| Destination | `storage` | `storage` | `'local'` by default, `'session'` for one tab, `false` for no storage. |
| URL sync | `urlHash` | `urlHash` | Off by default. Enable with true or an options object. |
| Map prefix | `urlHash.keepPrefix` | `urlHash.keepPrefix` | Same behavior, both off by default. |
| Link validation | `urlHash.keyField` | `urlHash.keyField` | Both accept only an explicit parameter name. |
| URL format and restore | `urlHash.writeEmpty`, `urlHash.resetMissing` | Same | Both default to false. |
| Save timing | `saveEvent`, `debounceMs`, `autosaveMs` | Same names | Same defaults. jQuery also accepts numeric strings for delays. |
| Password controls | `includePasswords` | `includePasswords` (DOM) | Off by default. Avoid exposing passwords in links. |
| Initial restore | `restoreOnInit` | `restoreOnInit` | Defaults to true. Disabling it leaves later navigation enabled when URL sync is on. |
| Transform loaded values | `onLoadStorage` | `mapAfterLoad` | Different stages. jQuery transforms the storage draft. React transforms the selected restore data, including links. |
| URL behavior | No direct options | `urlHash.restore`, `urlHash.historyMode` | React can ignore incoming links or push history entries. |
| Persistence and callbacks | No direct options | `enabled`, `mergeUnknownKeys`, `mapBeforeSave`, `onRestore`, `onSave`, `onError` | React supports pausing, draft merging, transforms and callbacks. Both hooks reuse the transformed values for the URL if the storage write fails. |
| DOM selection | Fixed selectors and classes | `controlSelector`, `ignoreSelector` (DOM) | React DOM can customize control discovery and exclusions. |
| Controlled state | No direct options | `initialValues`, `saveOnMount`, `restoreUnknownKeys` (controlled) | These options govern React state and its initial save. |

## When a change is saved

| Behavior | React | jQuery |
| --- | --- | --- |
| Default text input | `saveEvent: 'change'`. Controlled `bind.text` and `bind.textarea` update state while typing and save dirty values immediately on blur. DOM mode schedules a save on native `change`. | Default `saveEvent: 'change'`, usually when leaving an edited text field. |
| Save delay | `debounceMs: 99` for scheduled saves. Set to `0` to skip the delay. Controlled text blur calls `saveForm()` directly. | `debounceMs: 99` per form. Both `debounceMs` and `autosaveMs` accept numeric strings. Set `0` to save immediately. URL-only `change` stays immediate when the delay is omitted. |
| Save while typing | Opt in with `saveEvent: 'input'`. Calling `setValue` from your own `onChange` also schedules saves. | Opt in with [`saveEvent: 'input'`](./jquery/README.md#saving-while-typing). Try `debounceMs: 300`. Checkboxes, radios and selects keep `change`. |
| Long edits without blur | `autosaveMs: 30000`. The first dirty edit starts a timer, including for `range` and `color`. Further edits do not postpone it. Set `0` to disable. | [`autosaveMs`](./jquery/README.md#saving-long-edits) also defaults to 30000 ms. Set `0` to disable. Ordinary saves cancel the timer. |
| Reload during editing | Flushes pending edits on `beforeunload`. If storage is blocked or full, tries the hash only when enabled. | Same, with immediate hash updates in URL-only mode. |
| Clearing (unreleased) | `useFormSaverDom().clearValues()` and `FormSaverScope` via `actionsRef`. Controlled forms pass typed values to `resetValues(next)`. | Chainable `$form.clearValues()` and `$form.resetValues()` respect `.no-reset`, update Typeahead, notify via `change` and save once immediately. |
| Manual operations | `saveForm()`, `resetValues()`, `clearStoredValues()` and DOM `loadForm()`. DOM forms support `onReset` even with a field named `reset`. | `$form.saveForm()`, `window.saveForm()` and `window.loadForm()`. Manual storage saves use the configured delay. |
| Lifecycle controls | `enabled` gates automatic restore and save. Both modes offer `restoreOnInit`. Controlled mode also offers `saveOnMount`. | `restoreOnInit: false` skips initial restore. No equivalent runtime switch. |

A save captures the form as a whole. For example, changing a checkbox may save the current text too. Neither implementation guarantees recovery if the browser terminates without an unload event.

## Storage and links

| Behavior | React | jQuery |
| --- | --- | --- |
| Storage | Requires `storageKey` unless `storage: false`. Defaults to `localStorage`. Choose `storage: 'session'` for one tab. | Same. Pass an options object to the plugin and global helpers. |
| URL by default | Off. Enable `urlHash: true`. | Off. Enable `urlHash: true`. |
| URL only, no storage | `storage: false, urlHash: true`. No key or reload marker. With both destinations off, values stay in memory. The exported `getStorage(false)` also skips browser storage. | `storage: false, urlHash: true` skips storage. Blocked storage and quota errors leave enabled URL sync working. |
| Shared link | Only supplied fields change by default. Set `urlHash.resetMissing` to reset fields omitted from a recognized link. | Same behavior with `urlHash.resetMissing`. |
| Cleared single select | React DOM and Vanilla store `""` when no option is selected. With `writeEmpty`, Full and React DOM emit `color=`. | Same storage and URL behavior. |
| Explicit clears | `urlHash.writeEmpty` includes empty fields, empty lists and default checkbox states. | Same behavior with `urlHash.writeEmpty`. |
| Build a link | `createFormUrl()` for selected values or `serializeFormValuesToUrlHash()` for a compact fragment. | `window.saveForm(form, { storage: false })` returns the form fragment without the map prefix or any writes. |
| Incomplete link | [`urlHash: { keyField: 'country' }`](./react/README.md#required-link-parameter) requires a nonempty parameter. Otherwise use the draft or defaults. Only explicit names are supported. `urlHash: { restore: false }` ignores incoming hash values while retaining URL writes. | `urlHash: { keyField: 'country' }` requires a nonempty country to accept the link. Otherwise use storage or leave the form unchanged in URL-only mode. |
| Reload versus new navigation | With storage, a matching pending edit can override a stale hash on reload. URL-only mode can only recover the hash the browser reloads. | Same, including recovery with `keyField`. |
| Map prefix | `urlHash: { keepPrefix: true }` | `urlHash: { keepPrefix: true }` |
| Browser history | `replace` by default, optional `historyMode: 'push'` inside `urlHash`. Both preserve `history.state`. | `replaceState` only, preserving `history.state`. |
| Arrays in a link | Write comma-separated items. Read compact, repeated and mixed parameters. Literal commas use `%2C`. | Same as React and Vanilla Full. |
| Literal plus and space | Raw `+` means space. Use `%2B` for plus. | Same. Both also accept `%20` for a space. |
| Stored data | `{ values, meta }` with `meta.savedAt` only. Older versioned drafts remain readable. | `{ values, meta }` with `meta.savedAt` and optional `meta.disabled`. Cleared text defaults persist as `""`. Lists use JSON strings. |
| Fields missing from a newer form | `mergeUnknownKeys: true` preserves other stored keys on save. Controlled restore uses known fields by default (`restoreUnknownKeys: false`). | A normal save replaces the stored object with the current form's values. |
| Cleanup | Remove stored forms, individual values, or keys by prefix. Separate helpers clear or rebuild the hash. | Remove individual JSON keys or clear storage keys by prefix. Specify `'session'` for session storage. |

**Example.** The saved draft has `country=Germany` and `city=Berlin`. Open `#country=France` with URL sync enabled and both fields defined as text. Both packages restore France and keep Berlin. With `resetMissing: true` they clear the city. An explicit `city=` clears the city with either setting. With `country` required as the key field, opening `#city=Paris` restores Germany and Berlin from the draft instead. A map prefix alone does not count as a form link.

Both packages can [share a hash with map-track-pos](./README.md#sharing-the-hash-with-map-track-pos). A form that writes first reserves the map slot with `#&category=cafes`. Keep separate storage keys across implementations. Test old links before switching implementations, especially arrays and plus signs.

## Controls and integration

| Capability | React | jQuery |
| --- | --- | --- |
| Common fields | Text, textarea, checkbox, radio, select and multi-select. | Same native control types. |
| Single checkbox in a link | Write `1` or `0`. Only the exact value `1` turns it on. Other explicit values, including `0`, `true`, `false` and an empty value, turn it off. | Same as React and Vanilla Full. |
| Cleared radio in a draft | React DOM and Vanilla store JSON `null`. | Same. An omitted key leaves the current selection alone. |
| Radio in a link | `#status=` clears the selection even with a `value=""` option. `#status=null` selects the literal `null` option if present. Omitted groups keep their selection unless `resetMissing` is enabled. | Same as React and Vanilla Full. |
| Same-name checkboxes | DOM mode collects selected values into an array. | Same array format in the URL. Storage uses a JSON string for the group. |
| Dynamic controls | DOM mode listens on the root and collects matching controls at save time. | Change listeners attach to controls present at initialization. A later full save can still discover new fields. |
| Exclusions | Storage-backed URL sync includes only eligible fields from active URL forms sharing a key and storage area. `.no-save` on controls or ancestors in DOM mode and with controlled bind refs. DOM also supports `controlSelector`, `ignoreSelector` and `[data-form-saver-ignore]`. | `.no-save` on individual controls or ancestors. |
| Passwords | DOM mode excludes them unless `includePasswords` is set. Controlled mode persists the values supplied by the app. | Excluded by default. `includePasswords: true` enables change and input saves, focused autosave and recovery on reload. |
| Transformations and notifications | `mapBeforeSave`, `mapAfterLoad`, `onRestore`, `onSave`, `onError`. | `onLoadStorage`, per-field `.data('load', fn)` and the `restore` event. |
| Disabled state | Derive it from React state. No automatic attribute persistence. | `.save-disabled-state` writes `d-city=1` for disabled fields and, with `writeEmpty: true`, `d-city=0` for enabled fields. Both flags restore regardless of `writeEmpty`. Partial navigation preserves omitted flags by default. |
| Group actions | Use React state or a separate DOM scope. | `.reset-fields` supports full resets even with a control named `reset`. [Partial resets](./jquery/README.md#partial-resets-and-exclusions) skip controls marked `.no-reset` even when `.no-save` is absent. `.no-save` alone allows a partial reset. Use `.check-all` for checkboxes. |
| Runtime | React 18+, ES2020 modules, TypeScript declarations, SSR-safe initial render and client-side restore. | ES5 browser scripts after global jQuery 1.7–3.x. Includes TypeScript declarations for the global helpers and plugins. Requires `URLSearchParams` or a polyfill. Optional Typeahead integration. No external reset plugin required. JSON parsing is independent of utilmind commons. |

Keep sensitive data out of browser storage and links. The DOM password defaults cannot protect arbitrary values supplied by application code.
