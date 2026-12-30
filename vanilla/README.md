# FormSaver Vanilla

[![Vanilla 0.2.0](https://img.shields.io/badge/Vanilla-v0.2.0-blue)](https://www.npmjs.com/package/form-saver-vanilla)
[![Vanilla Full gzip 5.36 KiB](https://img.shields.io/badge/Full%20gzip-5.36%20KiB-00765f)](https://github.com/utilmind/form-saver#bundle-size)
[![Vanilla Lite gzip 2.96 KiB](https://img.shields.io/badge/Lite%20gzip-2.96%20KiB-00765f)](https://github.com/utilmind/form-saver#bundle-size)

[Try Full](https://form-saver.utilmind.com/vanilla/) · [Try Lite](https://form-saver.utilmind.com/vanilla/lite/)

Full and Lite save named browser controls without runtime dependencies. Both use the same DOM controller, timers and React-compatible storage format. Full also supports URL synchronization. Choose one build per page.

Field names such as `constructor`, `toString` and `__proto__` work like ordinary names. Use `Object.keys(values)` to list saved fields, since a form can also contain a field named `hasOwnProperty`.

| Build | ESM import | Standalone browser file | Native ES module |
| --- | --- | --- | --- |
| Full | `form-saver-vanilla` | `dist/form-saver.min.js` | `dist/form-saver.js` |
| Lite | `form-saver-vanilla/lite` | `dist/form-saver.lite.min.js` | `dist/form-saver.lite.js` |

## Installation

```sh
npm install form-saver-vanilla@0.2.0
```

Import `initFormSaver` from `form-saver-vanilla` for Full or `form-saver-vanilla/lite` for Lite. For a classic browser script, choose one of the [standalone files](#browser-script-full). To test a local checkout, install the archive below.

### Local archive

Full and Lite ship together in one package. From the repository root with Node.js 24, run `npm ci` and then `npm run pack:vanilla`. This builds both variants, runs their tests and installs the archive in a temporary project to verify the entry points, types and browser scripts. The workspace stays private.

To try the archive in another project, replace the path below with the path to your checkout.

```sh
npm install /path/to/form-saver/_packs/form-saver-vanilla-0.2.0.tgz
```

For a local build without packing, run `npm run build:vanilla` in the repository root.

## Browser script (Full)

Initialize after the form exists. Both scripts expose `FormSaver.init`. This example uses the versioned Full build from jsDelivr. To self-host it, copy `dist/form-saver.min.js` from the package and update the script URL. For storage only, use `dist/form-saver.lite.min.js` and omit `urlHash`.

```html
<form id="settings">
    <input name="city" value="Paris">
    <label><input type="checkbox" name="rotate"> Rotate</label>
</form>

<script src="https://cdn.jsdelivr.net/npm/form-saver-vanilla@0.2.0/dist/form-saver.min.js"></script>
<script>
    const settings = FormSaver.init('#settings', {
        storageKey: 'map-settings',
        urlHash: { keepPrefix: true }
    })
</script>
```

## ES modules and TypeScript

Both package entries include TypeScript declarations. For native browser modules, use the built ES files directly. Lite works well for settings that should stay local.

```js
import { initFormSaver } from 'form-saver-vanilla/lite'

const saver = initFormSaver('#settings', {
    storageKey: 'map-settings',
    storage: 'session',
    saveEvent: 'input',
    debounceMs: 300
})
```

Pass a container element or a selector for the first matching element. An unmatched selector throws. Repeated initialization returns the existing instance and keeps its original options. Call `destroy()` before removing a container or changing its configuration.

## URL synchronization (Full)

Enable `urlHash: true` alongside a storage key to sync eligible fields to the address bar. Use the object form to customize it. The default is `false`. Share only values suitable for a public link. Exclude private fields with `.no-save`.

```js
import { initFormSaver, createFormUrl } from 'form-saver-vanilla'

const urlHash = { keepPrefix: true, keyField: 'city' }
const saver = initFormSaver('#settings', {
    storageKey: 'poster',
    urlHash
})

const paris = createFormUrl(
    'https://example.org/?tab=admin#48.86,2.35,12z&font=Arial',
    { city: 'Paris', country: 'France' },
    urlHash
)
// https://example.org/?tab=admin#48.86,2.35,12z&city=Paris&country=France
```

The browser equivalent is `FormSaver.createFormUrl(baseUrl, values, options)`. It uses an absolute URL, includes only the fields supplied (including explicit empty values) and leaves the page and storage untouched. To share all current fields, pass `saver.getValues()`.

| Option inside `urlHash` | Default | Behavior |
| --- | --- | --- |
| `keepPrefix` | `false` | Reserve the first segment for a map or router, including the empty slot in `#&city=Paris` |
| `keyField` | Unset | Require a nonempty parameter before accepting a link. An invalid link falls back to the draft on startup and leaves live edits alone on navigation |
| `resetMissing` | `false` | Reset omitted text and lists and restore checkbox defaults when a recognized link passes validation. Otherwise, preserve omitted fields. |
| `writeEmpty` | `false` | Write empty text, cleared single selects, unselected radio groups and empty lists as `name=`. Include single checkboxes as `1` or `0` even at their default. |
| `historyMode` | `'replace'` | Use `'push'` for a new history entry on each changed hash. Both modes preserve `history.state`. |
| `restore` | `true` | Set to `false` to keep writing the URL while ignoring incoming links |

Full writes comma-separated arrays and reads repeated names too. For example, `#tags=a%2Cb&tags=c,d` restores `["a,b", "c", "d"]` and saves as `#tags=a%2Cb,c,d`. Encode commas inside an item as `%2C`.

To use the URL alone, omit the storage key and disable storage explicitly.

```js
const filters = FormSaver.init('#filters', {
    storage: false,
    urlHash: true,
    saveEvent: 'input',
    debounceMs: 0
})
```

This mode never touches localStorage or sessionStorage. A browser can reload the old address before a pending change reaches history. Immediate input saves, as above, put edits in the URL before F5. With storage enabled, a session marker lets a reload prefer a newer focused draft when the other parameters match. A blocked storage write still allows URL synchronization.

### Partial links and explicit values

Disabling storage changes where edits are saved. By default, the automatic hash omits empty text, empty lists and checkboxes at their default state. In the default merge mode a missing parameter leaves that field alone. On initial load, omitted fields keep their saved values if a draft is available, or their HTML defaults otherwise. Navigation within the page keeps live edits.

A single checkbox writes `1` or `0` when included in the URL. Only the exact value `1` turns it on. Other explicit values, including `0`, `true`, `false` and an empty value, turn it off. Same-name checkbox groups keep literal option values. For radios, `#status=` clears the selection and `#status=null` selects the option with `value="null"` if present.

Full and Lite store an empty string for a single select with no selected option. An empty URL value such as `#color=` selects the option with `value=""` if present, otherwise it clears the selection. Native reset restores the HTML default.

Suppose the form starts with Paris selected and tag A checked. Clear the city, deselect all tags and set the country to France. The compact address can end in `#map&country=France`. Opening it without a saved draft brings back Paris and tag A. To preserve those clear actions, set `urlHash: { keepPrefix: true, writeEmpty: true }`. The address will include `city=&tags=`. Empty items inside a list are still skipped.

```js
const options = { keepPrefix: true }
const preset = createFormUrl(location.href, { city: 'Paris', country: 'France' }, options)
const snapshot = createFormUrl(location.href, saver.getValues(), options)
```

A null value such as an unselected radio group is written as an empty parameter. The preset changes just two fields. The snapshot includes eligible fields, even empty strings, empty lists and explicit checkbox states. Both calls leave the address bar untouched. Use matching controls on the receiving form and include a nonempty key if it requires `keyField`.

For a radio group, `#status=` clears the selection even when an option has `value=""`. Use nonempty option values for shared links. A draft can distinguish a selected empty option (`""`) from no selection (`null`).

`resetMissing: true` changes how a recognized link is read. It does not change how fields are written. A map prefix alone contains no form parameters, so it cannot reset the form.

## Common options

| Option | Default | Behavior |
| --- | --- | --- |
| `storageKey` | Required with storage | Give each independent draft its own nonempty key |
| `storage` | `'local'` | Use `'session'` to keep drafts in one tab |
| `restoreOnInit` | `true` | Restore matching controls during initialization |
| `mergeUnknownKeys` | `true` | Preserve saved keys currently missing from the form. Set to `false` to replace the entire draft |
| `saveEvent` | `'change'` | Use `'input'` for live edits. Checkboxes, radios and selects always use change |
| `debounceMs` | `99` | Delay after the last edit. Zero saves immediately |
| `autosaveMs` | `30000` | Deadline from the first unsaved input while the field remains focused. Zero disables the deadline |
| `controlSelector` | Named inputs, selects and textareas | Restrict which native controls participate |
| `ignoreSelector` | `[data-form-saver-ignore], .no-save` | Exclude a field or a whole subtree. A custom selector replaces this default |
| `includePasswords` | `false` | Keep this off for passwords and other secrets |
| `onSave`, `onRestore` | Optional | Receive draft values and metadata including `savedAt` |
| `onError` | Optional | Receives an Error on a failed write. Missing, unreadable or corrupt drafts are ignored |

A normal save cancels both timers. There is no idle interval. Pending edits are flushed synchronously on `beforeunload` when the browser delivers it. JavaScript assignments do not emit input events. Call `saveForm()` after programmatic changes.

## Instance methods

| Method | Result |
| --- | --- |
| `getValues()` | Read eligible fields without writing |
| `saveForm()` | Save immediately. Return the draft or `null` when nothing was saved, including an unchanged URL-only hash |
| `loadForm()` | Restore the current draft and return it, or `null` if unavailable |
| `clearValues()` | Empty eligible controls and save immediately, returning the same result as `saveForm()` |
| `resetValues()` | Reset eligible controls to markup defaults and save |
| `clearStoredValues()` | Cancel pending saves and remove the draft without changing the form |
| `clearUrlHashValues()` | Full only. Remove form parameters, keeping the reserved first segment |
| `restoreUrlHashFromStorage()` | Full only. Rebuild the URL from eligible stored fields without changing the form |
| `destroy()` | Cancel outstanding work and detach listeners. Call `saveForm()` first to keep pending edits |

Both builds support fields named after form methods such as `querySelectorAll`, `addEventListener` and `removeEventListener`.

Both builds skip excluded controls and preserve HTML defaults. `clearValues()` empties text, unchecks checkboxes and radios, deselects multiple options and sets single selects to an empty option or no selection. Native inputs such as range and color normalize empty values. Neither method emits `change`. To preserve explicit clears in a Full link, use `urlHash: { writeEmpty: true }`. Compact links can omit emptied fields.

On a form, both methods dispatch a bubbling, cancelable `reset` event before changing fields. The FormSaver `CustomEvent` carries `detail.action` with `clear` or `reset`. Native reset buttons retain their browser behavior and have no FormSaver action. Non-form containers emit no form event.

```js
form.addEventListener('reset', (event) => {
    if (event.detail?.action === 'clear' && !confirm('Clear all fields?')) {
        event.preventDefault()
    }
})
```

Canceling makes the method return `null` without changing fields or saving. Earlier pending edits remain scheduled.

On reset, a single select restores the last explicit `selected` option, even if disabled. Without one, a dropdown selects the first enabled option outside disabled groups. A list with `size > 1` or no enabled choices stays unselected.

New controls participate in the next edit or save. Call `loadForm()` to restore fields inserted after initialization. Disabled controls can participate. Readonly text fields, hidden inputs (`type="hidden"`), file inputs and buttons are excluded. A single checkbox saves a boolean. Groups of checkboxes and multiple selects save arrays.

**Radio groups.** Put `.no-save` on a shared `<fieldset>` or on every radio with the same name in the form. If only one option is excluded, `clearValues()` leaves that option checked when selected. Restoring or resetting a managed option in the same group can still uncheck it because the browser allows only one selection. If you override `ignoreSelector`, make sure it matches the group or all its options.

Vanilla and React can share a storage key when fields have matching names and value types. jQuery uses the same draft envelope but encodes checkbox and list values differently. Give it a separate key. Excluding a previously saved field does not erase its old value when merging unknown keys. Clear old drafts before changing which data may be retained.

Run `npm test --workspace form-saver-vanilla` for the built ESM and standalone script tests. The root `npm run check` also verifies draft and URL interoperability with React and URL interoperability with jQuery.
