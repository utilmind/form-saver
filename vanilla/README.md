# FormSaver Vanilla Lite

Lite saves named browser controls to localStorage or sessionStorage. It runs without React, jQuery or other runtime dependencies. It never reads or updates the URL.

This workspace is private and unreleased. From the repository root, run `npm ci` with Node.js 24 and then `npm run build:vanilla`.

## Browser script

Serve the generated browser file and initialize after the form exists. The paths below assume the checkout is the server root.

```html
<form id="settings">
    <input name="city" value="Paris">
    <label><input type="checkbox" name="rotate"> Rotate</label>
</form>

<script src="/vanilla/dist/form-saver.lite.min.js"></script>
<script>
    const settings = FormSaver.init('#settings', {
        storageKey: 'map-settings'
    })
</script>
```

## ES modules and TypeScript

Within this workspace, the Lite entry includes TypeScript declarations. For native browser modules, import directly from the built `/vanilla/dist/form-saver.lite.js` file.

```js
import { initFormSaver } from 'form-saver-vanilla/lite'

const saver = initFormSaver('#settings', {
    storageKey: 'map-settings',
    storage: 'sessionStorage',
    saveEvent: 'input',
    debounceMs: 300
})
```

Pass a container element or a selector for the first matching element. An unmatched selector throws. Repeated initialization returns the existing instance and keeps its original options. Call `destroy()` before removing a container or changing its configuration.

## Options

| Option | Default | Behavior |
| --- | --- | --- |
| `storageKey` | Required | Give each independent draft its own nonempty key |
| `storage` | `'localStorage'` | Use `'sessionStorage'` to keep drafts in one tab |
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
| `saveForm()` | Save immediately and return the draft, or `null` on failure |
| `loadForm()` | Restore the current draft and return it, or `null` if unavailable |
| `resetValues()` | Reset eligible controls to markup defaults and save |
| `clearStoredValues()` | Cancel pending saves and remove the draft without changing the form |
| `destroy()` | Cancel outstanding work and detach listeners. Call `saveForm()` first to keep pending edits |

New controls participate in the next edit or save. Call `loadForm()` to restore fields inserted after initialization. Disabled controls can participate. Readonly text fields, hidden inputs (`type="hidden"`), file inputs and buttons are excluded. A single checkbox saves a boolean. Groups of checkboxes and multiple selects save arrays.

Lite and React can share a storage key when fields have matching names and value types. The jQuery plugin has its own storage format. Excluding a previously saved field does not erase its old value when merging unknown keys. Clear old drafts before changing which data may be retained.

Run `npm test --workspace form-saver-vanilla` for the built ESM and standalone script tests. The root `npm run check` also verifies interoperability with React.
