# FormSaver React

[![React 0.4.0](https://img.shields.io/badge/React-v0.4.0-blue)](https://www.npmjs.com/package/form-saver-react)
[![React gzip 8.47 KiB](https://img.shields.io/badge/gzip-8.47%20KiB-00765f)](https://github.com/utilmind/form-saver#bundle-size)

**Migration from 0.3.0.** Use `storage: 'local'` (the default) or `storage: 'session'`. Rename `urlHash.keepFirstHashPart` to `urlHash.keepPrefix` and `restoreOnMount` to `restoreOnInit`. Both hooks support `restoreOnInit`. Replace `urlHash.restoreMode` with `urlHash.resetMissing` and remove `arraySeparator`. See [URL encoding](#url-hash-synchronization) for the new serializer signature.

[Try the React playground](https://form-saver.utilmind.com/react/) · [All demos](https://form-saver.utilmind.com/)

`form-saver-react` is a small React hook package for saving and restoring form/settings state from browser storage, with optional readable URL hash synchronization.

Choose an API for your form.

- `useFormSaver` for typed controlled React state.
- `useFormSaverDom` for jQuery-like auto-binding of uncontrolled native controls inside a DOM scope.
- `FormSaverScope` as a lightweight wrapper component over `useFormSaverDom`.

The React implementation saves values in a single JSON object and restores them after reload. It has no jQuery dependency.

## Installation

Use React 18 or later. The package ships ES2020 modules and TypeScript declarations. For older browsers, transpile the package in your application build. In a Next.js App Router project, put the hook in a Client Component.

```bash
npm install form-saver-react@0.4.0
```

To test a local checkout, [install the local archive](#using-it-from-another-local-project).

The example below saves settings in `localStorage` and mirrors them in the URL. Omit `urlHash` to keep the values out of shared links. Use a distinct `storageKey` for each independent form.

## Basic usage

```tsx
'use client'

import { useFormSaver } from 'form-saver-react'

type SettingsForm = {
    query: string
    enabled: boolean
    mode: 'basic' | 'advanced'
    category: string
    tags: string[]
    notes: string
}

const initialValues: SettingsForm = {
    query: '',
    enabled: false,
    mode: 'basic',
    category: '',
    tags: [],
    notes: ''
}

export function SettingsForm() {
    const form = useFormSaver<SettingsForm>({
        storageKey: 'settings-form',
        initialValues,
        debounceMs: 99,
        saveEvent: 'change',
        mergeUnknownKeys: true,
        urlHash: true
    })

    return (
        <form>
            <input {...form.bind.text('query')} />

            <label>
                <input type="checkbox" {...form.bind.checkbox('enabled')} />
                Enabled
            </label>

            <label>
                <input type="radio" {...form.bind.radio('mode', 'basic')} />
                Basic
            </label>

            <label>
                <input type="radio" {...form.bind.radio('mode', 'advanced')} />
                Advanced
            </label>

            <select {...form.bind.select('category')}>
                <option value="">Choose category</option>
                <option value="general">General</option>
                <option value="advanced">Advanced</option>
            </select>

            <select {...form.bind.multiSelect('tags')}>
                <option value="alpha">Alpha</option>
                <option value="beta">Beta</option>
                <option value="gamma">Gamma</option>
            </select>

            <textarea {...form.bind.textarea('notes')} />

            <button type="button" onClick={() => form.resetValues()}>
                Reset values
            </button>

            <button type="button" onClick={form.clearStoredValues}>
                Clear storage
            </button>
        </form>
    )
}
```

## URL hash synchronization

Set `urlHash: true` on `useFormSaver`, `useFormSaverDom`, or `FormSaverScope` to restore and mirror the form values after the `#` character. For a controlled form:

```tsx
const form = useFormSaver<SettingsForm>({
    storageKey: 'settings-form',
    initialValues,
    urlHash: true
})
```

A state such as:

```ts
{
    query: 'precision machining',
    enabled: true,
    mode: 'advanced',
    tags: ['lathe', 'mill']
}
```

is represented as readable hash parameters:

```text
#query=precision+machining&enabled=1&mode=advanced&tags=lathe,mill
```

Field names such as `constructor`, `toString` and `__proto__` work in both controlled and DOM forms. In a JavaScript object literal, use a computed key for `__proto__`, for example `{ ['__proto__']: '' }`. This creates an ordinary field.

Primitive values use one `name=value` pair and arrays use one comma-separated parameter. By default, empty strings, `null`, empty arrays, and empty array items are omitted from the hash. Boolean checkbox values use compact `1` / `0`; a checkbox is omitted when its current state matches its default. Controlled forms take that default from `initialValues` or the binder default, while DOM forms use the native `defaultChecked` state (the original `checked` attribute). Browser storage still keeps the complete values.

Repeated array parameters are accepted alongside comma-separated lists. For example, `#tags=a%2Cb&tags=C%2B%2B,New+York` restores `['a,b', 'C++', 'New York']` and saves as `#tags=a%2Cb,C%2B%2B,New+York`. Both `+` and `%20` represent spaces. Encode literal plus signs as `%2B` and commas inside items as `%2C`.

Match field names (including any `[]` suffix), choices, checkbox defaults and the map-prefix option across adapters. Initialize controlled lists as arrays.

**Migration.** Remove `arraySeparator` from URL options and regenerate links that used custom delimiters. Remove imports of `DEF_FORM_SAVER_HASH_ARRAY_SEPARATOR`. For direct calls, change `serializeFormValuesToUrlHash(values, defaults, ',', true)` to `serializeFormValuesToUrlHash(values, defaults, true)`. The third argument now controls whether to include empty values.

A single checkbox writes `1` or `0` when included in the URL. Only the exact value `1` turns it on. Other explicit values, including `0`, `true`, `false` and an empty value, turn it off. Same-name checkbox groups keep literal option values.

For radios, `#status=` clears the selection even when an option has `value=""`. Use nonempty values for shared links. `#status=null` selects the option with `value="null"` if present. With `bind.radio`, allow `null` in the field type (for example, `status: string | null`) to represent a cleared selection.

In DOM forms a single select with no selection saves an empty string. For example, `#color=` selects the empty option if present or clears the selection. Native reset restores the HTML default.

Both `urlHash.resetMissing` and `urlHash.writeEmpty` default to `false`. They work independently in controlled and DOM forms.

**Migrating from 0.3.0.** Remove `restoreMode: 'merge'` or replace `restoreMode: 'replace'` with `resetMissing: true` inside `urlHash`. The old option is ignored.

- On mount, recognized parameters override individual fields in the saved draft. Without a draft, omitted fields keep their initial values. A map position alone leaves the draft in charge.
- A same-page link that fires `hashchange` updates only the supplied fields, preserving even unsaved edits. A failed [key check](#required-link-parameter) leaves the open form alone.
- Set `urlHash: { resetMissing: true }` to reset omitted fields. A recognized link then clears missing strings and lists, restores nullable fields to null and uses checkbox defaults and numeric templates.
- [Reload recovery](#reload-while-a-field-is-focused) can still prefer a matching draft over a stale URL. Default saves omit empty fields.
- Set `urlHash: { writeEmpty: true }` to write empty text, null and empty arrays as `name=` and include default checkboxes as `1` or `0`. Undefined fields and empty list items are skipped. Nullable fields still accept the legacy `null` token unless a bound radio explicitly offers that string. An explicit `city=` clears a text field even with `resetMissing: false`. The standalone `restoreUrlHashFromStorage` helper accepts `writeEmpty` in its options.

### Build a link without changing the page

```ts
import { createFormUrl } from 'form-saver-react'

const paris = createFormUrl(
    'https://example.org/?tab=admin#48.86,2.35,12z&font=Arial',
    { city: 'Paris', country: 'France' },
    { keepPrefix: true }
)
// https://example.org/?tab=admin#48.86,2.35,12z&city=Paris&country=France
```

Pass an absolute URL (string or URL object) and just the values to share. This replaces the old parameter list, preserves the query and optionally keeps the map prefix. Pass `city: ''` to include `city=` explicitly. For a compact fragment alone, use `serializeFormValuesToUrlHash(values)`. Neither helper touches browser history or storage.

Use `urlHash: true` or the object form with its default restore behavior for links that should reopen the same form. For example, keep the map position while sharing the filters:

```tsx
const form = useFormSaver<SettingsForm>({
    storageKey: 'settings-form',
    initialValues,
    urlHash: {
        keepPrefix: true,
        historyMode: 'replace'
    }
})
```

- `restore` defaults to `true`. Set it to `false` only for one-way output. The form ignores incoming values and can replace them with the local draft or defaults. Opening a copied URL in another browser will not restore the form with this setting.
- [`keyField`](#required-link-parameter) is optional. Set it to a parameter name to use the saved draft when the link lacks a nonempty value for that parameter.
- `historyMode` defaults to `'replace'`, which avoids adding a browser-history entry for every saved change. Use `'push'` only when each synchronized state should become a separate history entry. Both modes preserve the current `history.state` when updating or clearing form parameters.
- `keepPrefix` defaults to `false`. Set it to `true` when another component owns the first hash segment before the first `&`. FormSaver then reads and writes only the remaining hash parameters while leaving that first segment intact. This works the same way in jQuery and Vanilla Full.
- `clearUrlHashValues()` removes only the synchronized FormSaver hash values. When `keepPrefix` is enabled, the preserved first segment remains unchanged.
- `restoreUrlHashFromStorage()` explicitly rebuilds the compact hash from eligible stored fields. Normally this is unnecessary because `urlHash: true` performs the same synchronization automatically when FormSaver initializes. It is useful when a router keeps the form component mounted while hiding and showing its route.

### Sharing the hash with map-track-pos

With `urlHash: { keepPrefix: true }`, FormSaver leaves the first segment untouched. [map-track-pos](https://github.com/utilmind/map-track-pos) can store the Leaflet or Mapbox GL JS viewport there and preserve the form fields after the first `&`:

```text
#39.4196,-84.2093x39.3216,-84.4026&employeesRanges=6-10&showInactive=1
```

If FormSaver needs to write values before the other hash owner has created its prefix, it temporarily uses an empty first slot such as `#&employeesRanges=6-10`. A later first-segment writer can then replace only that empty prefix while preserving FormSaver's `&...` tail.

```tsx
const filters = useFormSaver<FilterSettings>({
    storageKey: 'map-filters',
    initialValues,
    urlHash: {
        keepPrefix: true
    }
})
```

### Restoring the URL hash from storage

Use the standalone `restoreUrlHashFromStorage` helper to rebuild the hash from saved values. With no active URL-enabled forms for that storage key and storage area, pass `defaultValues` listing only fields safe to share. Without a template the helper returns `null` and leaves the URL unchanged. With active URL forms, explicit defaults can override checkbox defaults but cannot add excluded fields.

```ts
restoreUrlHashFromStorage<SettingsForm>('settings-form', {
    defaultValues: initialValues
})
```

Runtime type restoration for controlled forms uses `initialValues` and defaults registered by `bind.*`, because TypeScript types do not exist at runtime. DOM mode infers the runtime value template from the native controls currently present in its scope. Passing `initialValues` is recommended when controlled URL synchronization includes numbers, booleans, or arrays.

Text hash values preserve case. Empty values are intentionally absent from the hash; numeric and boolean values are parsed according to the runtime template, including compact checkbox `1` / `0` values.

### Required link parameter

Use `urlHash.keyField` to check whether a shared link contains the key data needed to restore the form. If the named parameter is missing or empty, FormSaver ignores the entire form hash and restores the draft from `localStorage` by default. If you selected `sessionStorage`, it uses that draft instead. The check only establishes that a value is present. It does not validate its contents or detect tampering.

Available for `useFormSaver`, `useFormSaverDom` and `FormSaverScope`.

```tsx
const filters = useFormSaver({
    storageKey: 'location',
    initialValues: { country: '', city: '' },
    urlHash: { keyField: 'country' }
})
```

Suppose the saved draft contains Germany and Berlin. Opening `#city=Paris` would normally restore Paris with Germany. With `keyField: 'country'`, the link is incomplete, so FormSaver restores Germany and Berlin together. It also rebuilds the hash from the restored values. Each example below starts with that same draft.

| Incoming hash | Country | City |
| --- | --- | --- |
| `#city=Paris` | Germany | Berlin |
| `#country=&city=Paris` | Germany | Berlin |
| `#country=France` | France | Berlin |
| `#country=0&city=Paris` | 0 | Paris |

The check uses the last occurrence of the named parameter. Only a missing or empty value fails. With `keepPrefix: true`, the reserved map segment cannot satisfy the check. If the link fails and no draft is available, including in URL-only mode, the form starts with its defaults. A valid link still follows the usual [reload rules](#reload-while-a-field-is-focused).

Use a field that will appear in every shareable link. This option only checks incoming links. It does not change serialization, so empty values and default checkbox states can still be omitted. Omit `keyField` to accept any recognized form parameter.

### URL-only mode

Use this mode for shareable filters that should leave no browser storage draft.

```tsx
const filters = useFormSaver({
    storage: false,
    urlHash: true,
    initialValues: { city: '', tags: [] as string[] }
})
```

Pass the same two options to `useFormSaverDom`, or use `<FormSaverScope storage={false} urlHash>…</FormSaverScope>`. For a map, use `urlHash: { keepPrefix: true }` to preserve the first segment, even when empty.

- Omit `storageKey`. Any supplied key is ignored. FormSaver never accesses local or session storage, even on reload. Existing drafts remain untouched.
- By default the automatic hash omits empty strings, empty lists and checkboxes at their defaults. With the default merge mode, omitted fields keep their initial or live values. To share explicit clears, use `createFormUrl(location.href, { city: '', tags: [] })` with matching receiving fields. A bare map prefix cannot clear the form, even with `resetMissing: true`.
- A recognized link restores the form. Otherwise the form starts with its defaults. With both storage and URL sync off, edits stay in memory and the URL is untouched.
- `clearUrlHashValues()` clears the form parameters and cancels pending saves without resetting the inputs. `clearStoredValues()` does nothing and the hook's `restoreUrlHashFromStorage()` returns `null`. A save updates `lastSavedAt` and fires `onSave` only when it changes the hash.
- Normal save timing still applies. On `beforeunload`, FormSaver tries to write pending edits to the hash. A browser can reload the previous URL, with no stored fallback. Call `saveForm()` before a programmatic reload or opt into `saveEvent: 'input', debounceMs: 0` to update the link as you type.

### Reload while a field is focused

Both React APIs install a `beforeunload` flush. This covers F5 or another immediate page unload that occurs before the normal debounce or DOM `change` event has saved the latest focused field.

With the default `saveEvent: 'change'`, typing into a text input or textarea does not write browser storage or the URL hash on every keypress. Controlled binders still update React state immediately, but persist on blur. DOM mode follows the native browser `change` event, which also commonly fires on blur for text controls. Both APIs still mark the form dirty while typing and perform a synchronous save during `beforeunload`.

With browser storage enabled, some browsers can persist the storage write but reload the previous address-bar hash. FormSaver therefore does not rewrite the hash inside `beforeunload`: it synchronously saves the latest value to browser storage and records a small per-`storageKey` marker in `sessionStorage` containing the focused field name and exact save timestamp. If the browser reports a new navigation, a shared link wins even when only the focused field differs. A confirmed reload compares the other explicit form parameters and ignores defaults inferred for omitted fields. Without navigation timing, recovery still requires that only the focused field differs. This avoids a visible new-hash → stale-hash → restored-hash sequence. The behavior is automatic when `urlHash` is enabled; applications do not need their own unload handler.

When multiple FormSaver instances intentionally share the same `storageKey`, they are coordinated through one page-unload dispatcher. Every pending scope is flushed first, and only then is the marker written with the timestamp of the final merged storage record. A later saver therefore cannot invalidate the marker created for the focused field.

### Navigation between pages

Query parameters and hash fragments are not global browser state; they are parts of the current URL. A normal destination such as `/about/` contains neither, so a regular link or `history.pushState(null, '', '/about/')` removes both without a special FormSaver cleanup call.

```tsx
<Link to="/about/">About</Link>
```

Be careful when constructing SPA destinations by cloning `window.location.href`: changing only `pathname` preserves the old `search` and `hash`. Either navigate with the router's clean destination string or explicitly clear the inherited URL parts. When the user returns to the form route without a hash, a newly initialized FormSaver with `urlHash: true` restores storage and recreates the hash automatically.

## Controlled vs uncontrolled controls

React can render form controls in two different styles. FormSaver supports both styles, but they need different APIs.

A **controlled** control gets its current value from React state on every render:

```tsx
<input
    name="email"
    value={values.email}
    onChange={(event) => setValues({ ...values, email: event.target.value })}
/>
```

In this mode, React state is the source of truth. If any code writes directly to `input.value`, React may overwrite that DOM value on the next render. Use `useFormSaver` for this style, because it restores saved values into React state instead of writing directly to the DOM.

An **uncontrolled** control lets the browser DOM keep the current value after the initial render:

```tsx
<input name="email" defaultValue="" />
<textarea name="message" defaultValue="" />
<input type="checkbox" name="newsletter" defaultChecked={false} />
```

In this mode, React provides only the initial value through `defaultValue` / `defaultChecked`. After that, the current value lives in the DOM, so `useFormSaverDom` and `FormSaverScope` can restore and save it automatically by scanning named native controls inside a form or container.

Use this rule of thumb:

- Use `useFormSaver` when fields use `value`, `checked`, React state, live validation, conditional UI, or custom UI-library components.
- Use `useFormSaverDom` / `FormSaverScope` when fields are ordinary native `input`, `textarea`, or `select` elements with `name` attributes and no React-controlled `value` / `checked`.

## DOM auto-binding usage

Use `FormSaverScope` when your form mostly contains ordinary uncontrolled native controls and you do not want to spread bind helpers into every input. This is the most jQuery-like API.

```tsx
import { FormSaverScope } from 'form-saver-react'

export function SettingsForm() {
    return (
        <FormSaverScope asChild storageKey="settings-form">
            <form>
                <input name="query" defaultValue="" />

                <label>
                    <input type="checkbox" name="enabled" defaultChecked={false} />
                    Enabled
                </label>

                <label>
                    <input type="radio" name="mode" value="basic" defaultChecked />
                    Basic
                </label>

                <label>
                    <input type="radio" name="mode" value="advanced" />
                    Advanced
                </label>

                <select name="category" defaultValue="">
                    <option value="">Choose category</option>
                    <option value="general">General</option>
                    <option value="advanced">Advanced</option>
                </select>

                <select name="tags" multiple defaultValue={[]}>
                    <option value="alpha">Alpha</option>
                    <option value="beta">Beta</option>
                    <option value="gamma">Gamma</option>
                </select>

                <textarea name="notes" defaultValue="" />
            </form>
        </FormSaverScope>
    )
}
```

`asChild` means FormSaver does not render an extra DOM element. It clones the only child element and attaches its ref there. Without `asChild`, `FormSaverScope` renders a root element itself:

```tsx
<FormSaverScope as="form" storageKey="settings-form" className="settings-form">
    <input name="query" defaultValue="" />
    <textarea name="notes" defaultValue="" />
</FormSaverScope>
```

Use `useFormSaverDom` directly for the full set of imperative methods. **Unreleased:** `FormSaverScope` also accepts an optional `actionsRef` for clearing and resetting its controls. The child's DOM ref remains available with `asChild`.

```tsx
import { useRef } from 'react'
import { FormSaverScope, type UseFormSaverDomResult } from 'form-saver-react'

export function Filters() {
    const actions = useRef<Pick<UseFormSaverDomResult, 'clearValues' | 'resetValues'>>(null)

    return (
        <FormSaverScope storageKey="filters" actionsRef={actions}>
            <input name="city" defaultValue="Paris" />
            <button type="button" onClick={() => actions.current?.clearValues()}>Clear</button>
            <button type="button" onClick={() => actions.current?.resetValues()}>Reset</button>
        </FormSaverScope>
    )
}
```

```tsx
import { useFormSaverDom } from 'form-saver-react'

export function SettingsForm() {
    const formSaver = useFormSaverDom<HTMLFormElement>({
        storageKey: 'settings-form',
        debounceMs: 99,
        mergeUnknownKeys: true
    })

    return (
        <form ref={formSaver.ref}>
            <input name="query" defaultValue="" />

            <label>
                <input type="checkbox" name="enabled" defaultChecked={false} />
                Enabled
            </label>

            <label>
                <input type="radio" name="mode" value="basic" defaultChecked />
                Basic
            </label>

            <label>
                <input type="radio" name="mode" value="advanced" />
                Advanced
            </label>

            <select name="category" defaultValue="">
                <option value="">Choose category</option>
                <option value="general">General</option>
                <option value="advanced">Advanced</option>
            </select>

            <select name="tags" multiple defaultValue={[]}>
                <option value="alpha">Alpha</option>
                <option value="beta">Beta</option>
                <option value="gamma">Gamma</option>
            </select>

            <textarea name="notes" defaultValue="" />

            <button type="button" onClick={formSaver.resetValues}>
                Reset values
            </button>

            <button type="button" onClick={formSaver.clearStoredValues}>
                Clear storage
            </button>
        </form>
    )
}
```

By default, DOM mode saves on browser `change` events. For text inputs and textareas this usually means "after editing is committed", commonly when the field loses focus. Checkboxes, radio buttons, and selects fire `change` immediately. Native `input` events still mark the form dirty, so if the user leaves or reloads before blur, FormSaver synchronously flushes the current DOM values on `beforeunload`. When URL hash synchronization is enabled, the focused-field reload recovery described above prevents an older hash from undoing that save.

Set `saveEvent: 'input'` if you explicitly want save-while-typing behavior. In that mode, `debounceMs` controls the delay before writing to storage. The default is `saveEvent: 'change'` for both controlled binders and DOM scopes.

Both hooks cancel pending debounce and autosave timers when disabled or unmounted. To persist pending edits before disabling a hook, call `saveForm()` first.

Both APIs use `autosaveMs: 30000` (30 seconds) by default. Set `autosaveMs: 500` for half a second. The first unsaved edit in a focused input or textarea starts one timer. This includes range sliders and color pickers. For controlled fields, use `<input type="range" {...form.bind.text('level')} />` or `<input type="color" {...form.bind.text('tint')} />` with string values. Checkboxes, radio buttons and selects use `change` without a focused autosave timer. Further edits do not restart the timer. If the control is still focused and its value is still dirty when the interval expires, FormSaver saves the current values and updates the hash. A successful normal save cancels the timer; a later edit starts a new interval. Set `autosaveMs: 0` to disable this periodic focused-control autosave.

**Migrating from 0.2.0.** Rename `saveNow()` to `saveForm()` in both hooks. In `useFormSaverDom`, rename `restoreNow()` to `loadForm()`. Both methods still run immediately.

Replace `autosaveIntervalSeconds` with `autosaveMs` and multiply existing values by 1000. For example, `autosaveIntervalSeconds: 5` becomes `autosaveMs: 5000`. Zero still disables autosave. Replace imports of `DEF_FORM_SAVER_AUTOSAVE_INTERVAL_SECONDS` with `DEF_FORM_SAVER_AUTOSAVE_MS`. The new constant already contains milliseconds.

The defaults are exported as `DEF_FORM_SAVER_DEBOUNCE_MS`, `DEF_FORM_SAVER_SAVE_EVENT` and `DEF_FORM_SAVER_AUTOSAVE_MS`.

`useFormSaverDom` scans this selector inside the scoped root:

```css
input[name], textarea[name], select[name]
```

Supported native controls:

- text-like inputs, including `number`, saved as strings;
- `textarea`;
- single `checkbox`, saved as boolean;
- checkbox groups with the same `name`, saved as `string[]`;
- radio groups, saved as the selected string value;
- single `select`;
- `select multiple`, saved as `string[]`.

The DOM API is intended for **uncontrolled** native controls. Use `defaultValue` and `defaultChecked`, not React-controlled `value` / `checked`, unless you know exactly how your component reconciles DOM values.

By default, the DOM API skips password fields, hidden inputs, file/image/button/reset/submit inputs, readonly inputs, and readonly textareas.

For custom React controls or UI-library widgets that do not render native named controls, prefer the typed `useFormSaver` API and its `bind.*` helpers. Use the DOM API only for standard named `input`, `textarea`, and `select` controls.

Dynamically added controls are not watched by a `MutationObserver` in the MVP. If a section appears after the initial restore, call `loadForm()` after that section is mounted. This keeps the DOM mode lightweight and avoids a permanent observer for forms that do not need dynamic field discovery.

### Custom React controls with `bind`

Use `useFormSaver` when a value lives in React state, a UI-library component, or any component that is not a standard DOM control discovered by `useFormSaverDom`.

If your custom component accepts native input props, pass the matching `bind.*` result through it:

```tsx
import type { InputHTMLAttributes } from 'react'
import { useFormSaver } from 'form-saver-react'

type ProfileForm = {
    displayName: string
    newsletter: boolean
}

const initialValues: ProfileForm = {
    displayName: '',
    newsletter: false
}

function TextField(props: InputHTMLAttributes<HTMLInputElement>) {
    return <input {...props} />
}

export function ProfileForm() {
    const form = useFormSaver<ProfileForm>({
        storageKey: 'profile-form',
        initialValues
    })

    return (
        <form>
            <TextField {...form.bind.text('displayName')} />

            <label>
                <input type="checkbox" {...form.bind.checkbox('newsletter')} />
                Send newsletter
            </label>
        </form>
    )
}
```

If a UI component has a custom callback shape instead of a native `onChange` event, keep using `useFormSaver` and call `setValue` directly:

```tsx
<ToggleSwitch
    checked={form.values.newsletter}
    onCheckedChange={(checked) => form.setValue('newsletter', checked)}
/>
```

## API

### `useFormSaver(options)`

```ts
useFormSaver<TValues>({
    storageKey,
    initialValues, // optional
    storage: 'local',
    enabled: true,
    debounceMs: 99,
    saveEvent: 'change',
    autosaveMs: 30000,
    saveOnMount: false,
    mergeUnknownKeys: true,
    restoreUnknownKeys: false,
    urlHash: false,
    mapBeforeSave,
    mapAfterLoad,
    onRestore,
    onSave,
    onError
})
```

### Options

| Option               | Default          | Description                                                                                                                                                                                                 |
| -------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storageKey` | required unless `storage: false` | Key used in browser storage. |
| `initialValues`      | `{}`             | Optional initial controlled state for the form. Recommended when you read `values` directly or need non-empty defaults. Bind helpers can infer simple defaults when it is omitted.                          |
| `storage`            | `'local'` | Use `'local'`, `'session'` or `false`. Enable `urlHash` separately.                                                                                                                                                                 |
| `enabled`            | `true`           | Disable restore/save behavior when set to `false`.                                                                                                                                                          |
| `debounceMs`         | `99`            | Delay after save-triggering changes such as `saveEvent: 'input'` or non-text control changes. Use `0` to save immediately.                                                                                   |
| `saveEvent`          | `'change'`       | Controlled text and textarea binders save on blur by default. Set to `'input'` to persist while typing. Checkbox, radio, select, and explicit setter operations remain save-triggering changes.             |
| `autosaveMs`         | `30000`          | Interval in milliseconds. Save a dirty focused input or textarea, including range and color inputs. Further edits do not restart the timer. Set `0` to disable.                                                       |
| `restoreOnInit` | `true` | Set to `false` to skip initial restoration and URL mirroring. Later navigation still works. Keep `saveOnMount` off to avoid explicitly saving the initial state. |
| `saveOnMount`        | `false`          | When `false`, the hook does not write `initialValues` to storage immediately after the first restore cycle. Set to `true` if you want storage to be created on mount even before the user changes anything. |
| `mergeUnknownKeys`   | `true`           | Preserve stored fields that are not present in the current form state.                                                                                                                                      |
| `restoreUnknownKeys` | `false`          | Include unknown stored fields in React state. Usually keep this `false`.                                                                                                                                    |
| `urlHash`            | `false`          | Set to `true` to restore from and mirror a compact controlled state into readable URL hash parameters. By default, empty values and default checkbox states are omitted. The object form supports `resetMissing`, `writeEmpty`, [`keyField`](#required-link-parameter), `restore`, `historyMode` and `keepPrefix`. |
| `mapBeforeSave`      | `undefined`      | Transform values once per save for storage and the URL.                                                                                                                                                     |
| `mapAfterLoad`       | `undefined`      | Transform or reject values restored from storage or a link.                                                                                                                                                 |
| `onRestore`          | `undefined`      | Called when values were restored.                                                                                                                                                                           |
| `onSave`             | `undefined`      | Called after values were saved.                                                                                                                                                                             |
| `onError`            | `undefined`      | Called when restore/save transforms or callbacks throw. Storage access failures are ignored by the storage helpers.                                                                                         |

When `initialValues` is omitted, `useFormSaver` learns field names from bind helpers during render and uses simple defaults: `''` for text-like fields, `false` for checkboxes, `[]` for multi-selects, and no selected radio value. This is convenient for simple bind-only forms.

Important: TypeScript generic types do not exist at runtime, so FormSaver cannot know your field list before you either pass `initialValues` or render bind helpers. If you read `form.values` directly in component logic, a property may be `undefined` until it is restored or changed. Either provide `initialValues` for fully typed first-render values, or use the safe access helpers:

```tsx
const form = useFormSaver<ContactFormValues>({
    storageKey: 'contact-form'
})

const messagePreview = useMemo(() => {
    const name = form.getString('name').trim()
    const message = form.getString('message').trim()

    return name ? `Name: ${name}\n${message}` : message
}, [form])
```

Use `getString(name)` for text-like fields, `getBoolean(name)` for checkbox-like values, `getArray(name)` for multi-select-like values, and `getValue(name, fallback)` when you want to provide a field-specific fallback.

### Return value

```ts
{
  values,
  setValue,
  setValues,
  replaceValues,
  resetValues,
  clearStoredValues,
  clearUrlHashValues,
  restoreUrlHashFromStorage,
  saveForm,
  getValue,
  getString,
  getBoolean,
  getArray,
  hasRestored,
  restoredAt,
  lastSavedAt,
  bind,
}
```

### Safe value helpers

These helpers are useful when `initialValues` is omitted but your component still needs to read a value for preview, validation, submit payload preparation, or conditional UI. They avoid errors such as `Cannot read properties of undefined` on first render.

```tsx
const name = form.getString('name') // '' when missing
const enabled = form.getBoolean('enabled') // false when missing
const tags = form.getArray('tags') // [] when missing
const subject = form.getValue('subject', 'General')
```

They do not replace `initialValues` for complex forms; they are a lightweight alternative for fields where simple empty defaults are enough.

### Bind helpers

The hook includes convenience binders for common controlled fields:

- `bind.text(name)`
- `bind.textarea(name)`
- `bind.checkbox(name)`
- `bind.radio(name, optionValue)`
- `bind.select(name)`
- `bind.multiSelect(name)`

You can ignore these helpers and wire controls manually with `values`, `setValue`, and `setValues`. The `saveEvent` blur/input distinction applies to `bind.text()` and `bind.textarea()`, because those helpers own the corresponding DOM events. Explicit `setValue`, `setValues`, and `replaceValues` calls are treated as committed programmatic changes and schedule persistence.

### `useFormSaverDom(options)`

```ts
useFormSaverDom({
    storageKey,
    storage: 'local',
    enabled: true,
    debounceMs: 99,
    saveEvent: 'change',
    autosaveMs: 30000,
    restoreOnInit: true,
    urlHash: false,
    mergeUnknownKeys: true,
    includePasswords: false,
    controlSelector,
    ignoreSelector,
    mapBeforeSave,
    mapAfterLoad,
    onRestore,
    onSave,
    onError
})
```

`useFormSaverDom` returns:

```ts
const result = {
    ref,
    getValues,
    saveForm,
    loadForm,
    clearValues, // unreleased
    resetValues,
    clearStoredValues,
    clearUrlHashValues,
    restoreUrlHashFromStorage,
    hasRestored,
    restoredAt,
    lastSavedAt
}
```

`clearValues()` empties managed controls and saves immediately without dispatching change events. It skips ignored controls and preserves HTML defaults. It unchecks checkboxes and radios, clears multiple selections and sets a single select to its empty option or no selection. Use `urlHash: { writeEmpty: true }` to preserve explicit clears in shared links. Controlled `useFormSaver` keeps its existing typed `resetValues(nextValues)` method.

On a form, each method dispatches a bubbling, cancelable DOM `reset` event even with a control named `reset`. React `onReset` and DOM listeners can call `preventDefault()` to skip both the reset and its save. The method then returns `null` and leaves earlier edits scheduled. Otherwise it updates and saves only managed controls.

Read `event.nativeEvent.detail.action` in React. FormSaver sets `clear` for `clearValues()` and `reset` for `resetValues()`. A browser reset has no FormSaver action.

```tsx
function onReset(event: React.FormEvent<HTMLFormElement>) {
    const source = event.nativeEvent as Event & { detail?: { action: 'clear' | 'reset' } }
    if (source.detail?.action === 'clear' && !confirm('Clear all fields?')) {
        event.preventDefault()
    }
}
```

**Migration from 0.4.0.** The event is script-generated (`isTrusted === false`). Ignored fields now keep their values. Use a native reset button if you need browser-wide form reset behavior. To persist current values after canceling a reset, explicitly call `saveForm()`.

Non-form containers reset without dispatching a form event. Without an explicit `selected` option, a dropdown picks the first enabled choice and a list with `size > 1` stays unselected.

`urlHash` has the same `true` and object forms as the controlled hook. With `urlHash: true`, DOM controls restore from a recognized hash first, otherwise from browser storage, and the compact hash is recreated automatically after mount. By default, native `defaultChecked` determines whether a standalone checkbox can be omitted; a non-default checked state is written as `1`, and a non-default unchecked state as `0`.

Use `.no-save` on a field or an enclosing block to skip saving and restoring it. For controlled fields, spread the complete binding, including its `ref`, e.g. `<input className="no-save" {...form.bind.text('note')} />`. A state value without a bound element has no CSS context. The DOM-only attribute `data-form-saver-ignore` lets a separate controlled hook manage that field.

By default, password fields, hidden inputs, file/image/button/reset/submit inputs, readonly inputs, and readonly textareas are not saved. Controls matching `[data-form-saver-ignore]` or `.no-save`, or inside an element matching those selectors, are skipped.

In DOM mode, fields named `querySelectorAll`, `addEventListener`, `removeEventListener` or `contains` work with delegated edits and saving before reload.

**Radio groups.** In DOM mode, place `<fieldset className="no-save">` around every option with the same name in the form. If you exclude just one radio, `clearValues()` leaves it checked when selected, but the browser unchecks it when FormSaver restores or resets another option in that group. With controlled `bind.radio`, the options share one state key. A bound option marked `.no-save` excludes that key from persistence for the whole group.

### `FormSaverScope`

`FormSaverScope` is a lightweight wrapper around `useFormSaverDom`.

```tsx
<FormSaverScope asChild storageKey="settings" urlHash>
    <form>
        <input name="query" defaultValue="" />
    </form>
</FormSaverScope>
```

Important details:

- `asChild` requires exactly one child element that can receive a React ref.
- Without `asChild`, the component renders the element passed through `as`, or `div` by default.
- The wrapper is intentionally simple. Use `useFormSaverDom` directly when you need returned helper methods.

## TypeScript form types

You can use ordinary TypeScript `type` aliases or `interface`s for form values.
No index signature is required.

```ts
interface SettingsFormValues {
    query: string
    enabled: boolean
    mode: 'basic' | 'advanced'
    tags: string[]
    notes: string
}
```

Each field value must still be storage-friendly: `string`, `number`, `boolean`, `null`, or an array of those primitive values.

## Switching records

When a mounted React form changes `storageKey`, both hooks cancel pending edits for the previous key. Call `saveForm()` before switching if you want to keep those edits. Controlled forms start from the new `initialValues`. DOM forms reset only managed controls to their HTML defaults, without firing a form reset event. A missing or partial draft cannot carry over the previous record's fields. With `restoreOnInit: false`, the reset still happens but the draft is not loaded.

With URL sync enabled, the previous record's unchanged form parameters are ignored on a key switch, even if only the map prefix changes. A different incoming link still patches the new record. Within the same record, partial links continue to patch live edits.

## Storage format

The React version stores a JSON envelope:

```json
{
    "values": {
        "query": "example",
        "enabled": true
    },
    "meta": {
        "savedAt": 1710000000000
    }
}
```

**Migrating from 0.2.0.** Version 0.3.0 removes the `version` option from the hooks, `FormSaverScope` and `writeStoredForm`. Remove the option and any references to `meta.version` in callbacks. Older drafts still load. Only `savedAt` is exposed in metadata and written on the next save. If your migration depended on a version number, migrate the old data before upgrading or inspect the field names and values in `mapAfterLoad`.

### Blocked or full storage

If the browser denies access to storage or rejects a write, the form remains editable. FormSaver never switches storage areas or enables URL sharing on its own. With `urlHash` enabled it can still read and update the link. Without another destination, edits can be lost on reload.

The exported `getStorage()` helper defaults to local storage. Pass `'session'` for the current tab. Passing `false` returns `null` without accessing either browser storage property.

When restoring a link, both hooks reuse the result of `mapBeforeSave` for the URL if the browser blocks the storage write. A failed storage write does not trigger `onSave` or advance `lastSavedAt`, even if the URL changed. Storage helpers catch browser errors internally. The DOM hook's `saveForm()` returns `null` on a failed write. If a pending write fails during `beforeunload`, FormSaver tries to update the enabled hash. Browsers may reload the old address or skip the event, so this cannot guarantee recovery.

Vanilla uses the same draft format as React DOM. jQuery shares the draft envelope but encodes checkbox and list values differently. Give jQuery forms their own storage keys when running on the same origin.

## Multiple related forms

If two forms share one `storageKey`, `mergeUnknownKeys: true` preserves values that are not present in the current form.

Example:

- Form A has fields `common`, `onlyA`.
- Form B has fields `common`, `onlyB`.
- Both forms use `storageKey: 'shared-settings'`.

Saving Form A updates `common` and `onlyA`, but does not delete `onlyB` from storage.
Saving Form B updates `common` and `onlyB`, but does not delete `onlyA` from storage.

When both forms enable `urlHash` and use the same storage area, either can update the URL with fields from both. Only mounted, enabled URL forms contribute field names. DOM forms use their current eligible controls. Controlled forms use `initialValues` and `bind.*` defaults, excluding bound `.no-save` fields. Neither `mergeUnknownKeys` nor `restoreUnknownKeys` makes additional stored fields shareable. Use separate storage keys if a field name is private in one form and public in another.

## Next.js notes

The hook starts with `initialValues` during SSR and the first client render. If `initialValues` is omitted, it starts with an empty object and bind helpers expose safe control defaults such as empty strings, `false`, or empty arrays. Saved values are restored after client-side mount.

This avoids reading `localStorage` or `sessionStorage` while rendering on the server.

## Bundle size and tree-shaking

The package is marked as side-effect-free in `package.json`:

```json
{
    "sideEffects": false
}
```

This helps production bundlers such as Next.js/Webpack, Vite/Rollup, and similar tools remove unused exports. For example, if an application imports only `useFormSaverDom`, the `FormSaverScope` wrapper should not add meaningful production bundle weight.

Development builds may still include more code for HMR and debugging. Check production builds when comparing bundle size.

## Building from source

Use Node.js 24 and npm. Start in the repository root and install all workspaces together. Build output is written to `dist/`, which is the package entry point used by consuming applications.

```bash
npm ci
cd react
npm run format:check
npm run lint
npm run test:run
npm run typecheck
npm run build
npm run test:package
```

### Native Node.js ESM compatibility

The library build uses `module: NodeNext` and `moduleResolution: NodeNext`. Relative imports and re-exports in `src/` must use the emitted `.js` extension, even when the source file is `.ts` or `.tsx`. TypeScript resolves those specifiers to the source files and preserves them in the emitted JavaScript and declarations. Do not use extensionless relative imports in library source: bundlers may accept them, but native Node.js ESM does not.

The Vite demo and source-based Vitest/ESLint configuration retain bundler resolution. Run `npm run test:package` **after** building to check the actual package export and its complete module graph in native Node.js, without Vite or an alias to `src/`. The Windows script `_build-and-pack.bat` runs this check before release. FormSaver remains an ESM package; on Node versions supporting `require(esm)`, an ESM consumer bridge can also be loaded from CommonJS. There is no separate CommonJS build.

The test scripts use a small Node wrapper. On Node versions that expose built-in Web Storage, the wrapper launches Vitest with that Node-only implementation disabled so jsdom can provide browser-compatible `localStorage` and `sessionStorage`. This keeps the same commands working on supported older Node versions and on Node 25+.

## Using it from another local project

The demo imports from `src/` through a Vite alias. To test the package as an application sees it, run these commands from the FormSaver repository root.

```bash
npm ci
npm run pack:react
```

Install the archive in a separate React or Next.js project. Adjust the path to match your checkout.

```bash
npm install ../form-saver/_packs/form-saver-react-0.4.0.tgz
```

The archive contains compiled ESM, declarations and TypeScript sources for both JavaScript and declaration maps.

For active local development, a path dependency is also possible:

```json
{
    "dependencies": {
        "form-saver-react": "file:../form-saver/react"
    }
}
```

With this mode, rebuild the package before testing package-output changes in the consuming app, because the package entry point points at `dist/`. Do not copy the demo alias into a real application unless you intentionally want the app bundler to compile this package from TypeScript source.

## Code quality

The React hook package uses:

- Prettier for formatting;
- ESLint for TypeScript/React correctness checks;
- Vitest for unit tests.

Run all local checks from the `react/` directory:

```bash
npm run format:check
npm run lint
npm run test:run
npm run typecheck
npm run build
```

Use `npm run lint:fix` for auto-fixable lint issues and `npm run format` for formatting.

## Tests

The React hook package uses [Vitest](https://vitest.dev/).
The test suite covers the storage helper, JSON envelope validation, `localStorage` / `sessionStorage`, merge behavior, SSR-safe behavior when browser storage is unavailable, value-key removal, prefix-based cleanup, native DOM control collection/restoration helpers, `useFormSaver`, `useFormSaverDom`, bind helpers, reset/clear helpers, and server-side string rendering safety.

Pure storage tests use a small in-memory `Storage` implementation instead of `jsdom`, so they stay fast and focused. React hook tests use `jsdom` only where a real DOM is useful.

Run tests from the `react/` directory:

```bash
npm run test:run
```

For watch mode while developing:

```bash
npm run test
```

## Demo app

The Vite demo lives in `demo/react/`. After running `npm ci` at the repository root, use these commands from the root or from `react/`:

```bash
npm run demo:dev
npm run demo:build
npm run demo:preview
```

The demo is organized into three tabs: controlled bind helpers, direct `useFormSaverDom`, and `FormSaverScope asChild`. The active tab is reflected in the `demo` URL query parameter, while the hash always mirrors the values for the selected tab:

- `http://localhost:5173/?demo=controlled-bind`
- `http://localhost:5173/?demo=dom-hook`
- `http://localhost:5173/?demo=scope-component`

Switching tabs first flushes pending changes from the current form and navigates to a clean URL for the selected tab. The newly mounted FormSaver instance then restores that tab from storage and rebuilds its hash through `urlHash: true`; the demo application does not serialize or restore form hashes itself.

The footer demonstrates navigation between the demo and About. The public site uses `/react/` and `/react/about/`. The standalone Vite app uses `/` and `/about/`. The About destination naturally removes the demo query and hash because they are absent from its URL. Returning to `/` mounts the selected form again, and FormSaver automatically restores both its values and hash. All three tabs enable the same library-level URL synchronization: controlled bind helpers, direct `useFormSaverDom`, and `FormSaverScope asChild`.

## License

MIT. See [LICENSE.txt](https://github.com/utilmind/form-saver/blob/master/LICENSE.txt).
