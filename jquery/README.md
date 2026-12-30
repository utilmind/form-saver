# FormSaver for jQuery

[![jQuery 3.1.0](https://img.shields.io/badge/jQuery-v3.1.0-blue)](https://www.npmjs.com/package/form-saver-jquery)
[![jQuery gzip 4.60 KiB](https://img.shields.io/badge/gzip-4.60%20KiB-00765f)](https://github.com/utilmind/form-saver#bundle-size)

[Try the jQuery playground](https://form-saver.utilmind.com/jquery/) · [All demos](https://form-saver.utilmind.com/)

`form-saver-jquery` saves form drafts in `localStorage`, `sessionStorage` or the URL hash and restores them when the page opens. It works with existing HTML forms, including WordPress sites. [Install the plugin](#installation) and call `initFormSaver` after jQuery loads.

## Features

-   Defaults to `change` with a separate 99 ms delay for each storage-backed form. [Save while typing](#saving-while-typing) with an optional per-form delay. A pending edit is saved immediately on `beforeunload`.
-   Restores form content on page load, including:
    -   text inputs, textareas, selects (including `<select multiple>`)
    -   checkboxes and radio groups, with smart handling of default
        states
-   Optional mirroring of all saved values into the URL hash for deep
    links / sharable states.
-   Custom logic for choosing between **hash vs storage** on restore
    (including page-refresh detection).
-   Per-field value transformation via `data('load', fn)` handlers.
-   Supports [Twitter Typeahead](https://github.com/twitter/typeahead.js/) inputs (via `.typeahead('val', ...)`) out
    of the box.
-   Extra jQuery utilities for:
    -   **partial form reset** (reset only a block instead of entire
        form)
    -   **"check all / uncheck all"** checkbox handling
-   Global helper functions for managing stored data across the site.

------------------------------------------------------------------------

## Installation

**Upgrading from 3.0.0?** Use the [built-in clear and reset methods](#clear-and-reset-values-310) for initialized forms. FormSaver no longer calls an external `$.fn.resetForm` plugin.

**Upgrading from 2.0.0?** Version 3.0.0 makes URL sync opt-in, requires an options object and changes the stored draft format. [Migrate drafts and options](#url-encoding-and-older-links) before switching. Use a new storage key if you do not need older drafts.

Use jQuery 1.7 through 3.x. FormSaver is a classic ES5 browser script. It registers `jQuery.fn.initFormSaver` on the global jQuery instance, including in WordPress no-conflict mode. Load jQuery once, followed by one FormSaver script.

Use a browser with `URLSearchParams`. Manual saves can still build a link when URL updates are disabled. The TypeScript adapter skips link generation for automatic storage-only edits. For older browsers such as IE11, load a compatible polyfill before FormSaver.

### npm

```bash
npm install form-saver-jquery@3.1.0
```

To test a local checkout, [install the local archive](#local-npm-package).

Copy `node_modules/form-saver-jquery/form-saver.js` to your site's script directory. The readable version is `form-saver.src.js`. If the site already loads jQuery, omit the first script tag.

```html
<script src="/js/jquery.min.js"></script>
<script src="/js/form-saver.js"></script>
```

### CDN paths

Load one of the following versioned scripts after jQuery.

**jsDelivr**

```html
<script src="https://cdn.jsdelivr.net/npm/form-saver-jquery@3.1.0/form-saver.js"></script>
```

**unpkg**

```html
<script src="https://unpkg.com/form-saver-jquery@3.1.0/form-saver.js"></script>
```

Replace `form-saver.js` with `form-saver.src.js` for the readable script.

## Basic usage

```html
<form id="contact-form">
    <label>Subject <input name="subject"></label>
</form>
<script>
    jQuery('#contact-form').initFormSaver({
        storageKey: 'contact-form'
    });
</script>
```

Only fields with a `name` are saved. Edit the subject and reload the page to restore it. This example disables URL synchronization. For shareable filters, set `urlHash: true` and use sample values that can safely appear in a link.

To handle the initial restore, register the listener before calling `initFormSaver`.

```js
jQuery('#filters')
    .on('restore', function (event, storedTimestamp) {
        if (storedTimestamp && window.alertify) {
            window.alertify.success('Saved filters restored.');
        }
    })
    .initFormSaver({ storageKey: 'filters' });
```

The notification uses [AlertifyJS](https://alertifyjs.com/) when available. FormSaver also works without utilmind commons. It reads drafts with native `JSON.parse()` and ignores malformed JSON and primitive values. A global `window.parseJSON` helper is never called.

## jQuery API

### `$(form).initFormSaver(options)`

Pass one options object. A storage-backed form requires a nonempty `storageKey`.

    {
      storageKey: "form",
      storage: "local",
      urlHash: false,
      saveEvent: "change",
      debounceMs: 99,
      autosaveMs: 30000,
      includePasswords: false,
      onLoadStorage: function (storedData) { return storedData; },
      restoreOnInit: true
    }

Use a unique `storageKey` for each independent draft. URL-only forms can omit the key. Omitting `storage` or passing `undefined` uses local storage. Set `storage: 'session'` for one tab or `storage: false` to skip storage. Changing from local to session storage leaves existing local drafts untouched. URL updates use `replaceState` and preserve the current `history.state`.

Set `restoreOnInit: false` to bind the form without applying a draft or changing the address on startup. Later edits, explicit `loadForm(form, options)` calls and enabled hash navigation still work. Register per-field transformations before initialization, for example `$('#city').data('load', function (value) { return value == null ? value : value.trim(); });`.

**Password fields are excluded by default.** With `includePasswords: true`, editing a password alone triggers the configured save event and focused autosave. Saving can expose the value as plain text in browser storage and, with URL sync, in history and shared links. Keep this option off for real credentials. Use `.no-save` to exclude specific fields even when the option is on.

Enable URL synchronization with `urlHash: true` or customize it with an object.

```js
$('#filters').initFormSaver({
    storageKey: 'filters',
    urlHash: {
        keepPrefix: true,
        keyField: 'city',
        resetMissing: false,
        writeEmpty: false
    }
});
```

Each form schedules its own save. If several forms share a page, enable URL synchronization on only one of them to avoid overwriting each other's hash parameters.

### Saving while typing

Set `saveEvent: 'input'` to save before the user leaves a field. For text input, try a delay longer than the 99 ms default, such as 300 ms. This groups rapid edits into one storage write and one URL update when both destinations are enabled.

```js
jQuery('#search').initFormSaver({
    storageKey: 'search',
    saveEvent: 'input',
    debounceMs: 300
});
```

- `saveEvent` defaults to `'change'`. In `'input'` mode, inputs and textareas save on `input` without a second write on blur. Checkboxes, radio buttons and selects still use `change`. For programmatic text edits in this mode, use `.val(value).trigger('input')` or call `.saveForm()`.
- `debounceMs` sets the delay in milliseconds from the most recent event. Each form has its own timer. Set `0` to save synchronously. The default is 99 ms, except that URL-only `change` events remain immediate when the option is omitted. Explicit hash requests still return the hash immediately.
- Both `debounceMs` and `autosaveMs` accept nonnegative integer milliseconds as numbers or strings, e.g. `'300'`. Use `'0'` for immediate debounce or to disable focused autosave.
- During continuous typing, `autosaveMs` can save before the debounce expires. Its timer starts with the first unsaved edit. Whichever timer saves first cancels the other. A pending edit is flushed immediately on `beforeunload`.

### Saving long edits

Focused autosave defaults to **30 seconds** (`autosaveMs: 30000`). Omitting the option or passing `undefined` uses this default. Set `0`, `false` or `null` to disable the timer.

```js
jQuery('#article').initFormSaver({
    storageKey: 'article-draft',
    autosaveMs: 30000
});
```

The first edit in a focused field starts a timer for that form. Autosave uses the same controls as `saveEvent: 'input'`, including textareas, range sliders and color pickers. Selects, checkboxes and radio buttons use `change` only. Even if typing continues, FormSaver saves the current form after 30 seconds. Only another edit starts the next timer. An idle form performs no periodic writes.

Leaving the field cancels the timer. Ordinary saves follow the configured `saveEvent` and `debounceMs` settings. A manual save or page unload also cancels the pending autosave. The same storage, URL and field exclusions apply as for regular changes. The example disables URL updates to keep draft text out of links.

Add `.no-save` to an individual control or a container such as `<fieldset class="no-save">` to exclude its controls from saving and restoration.

**Radio groups.** Put `.no-save` on the whole fieldset or on every radio with the same name in the form. If only one option is excluded, `clearValues()` leaves it checked when selected. Restoring or resetting a managed option in the same group can still uncheck it through the browser's single-choice behavior. To keep the group in saved drafts but skip it during clear and reset, put `.no-reset` on **each radio**.

## Restore order

The following hash options belong inside `urlHash`.

- With `resetMissing: false` (default), a link like `#48.86,2.35,12z&city=Paris&country=France` with `keepPrefix: true` overrides only those two fields. On initial load, other fields use the draft or HTML defaults. After initialization, a same-page `hashchange` keeps other live values, including unsaved edits.
- Use `resetMissing: true` for snapshots. A recognized form link clears omitted text and lists and restores single checkboxes to their HTML defaults. Map-only links leave the form alone during navigation.
- Set `keyField` to require a nonempty parameter before accepting a link. On failure, use storage at startup or keep the current form during navigation. In URL-only mode (`storage: false, urlHash: true`), an incomplete link leaves the form unchanged, with or without a `storageKey`. For example, `urlHash: { keyField: 'country' }` requires a nonempty country regardless of field order.

**Blocked storage.** FormSaver uses browser storage directly and ignores `window.lStorage` and `window.sStorage`. If access is denied or a write exceeds the quota, the form remains usable. URL synchronization continues only if enabled. FormSaver never redirects the draft to another storage area. If no destination works, edits can be lost on reload. URL-only forms skip storage.

When a focused control is saved during `beforeunload`, a session marker identifies its field, storage area, key and save timestamp. On reload, if the hash is stale only for that field, the plugin restores the matching saved data and rebuilds the hash. A new navigation takes the usual link priority. Browsers without navigation timing use the field comparison alone. If session storage is blocked, the reload marker is unavailable and a stale hash can take precedence over a local draft. Hash-only mode has no stored copy for reload recovery.

## URL encoding and older links

The plugin shares its URL format with Vanilla Full and React. Names and values follow form encoding. A space becomes `+`, a literal plus becomes `%2B`, and `%20` still reads as a space. Both `tags[]` and `tags%5B%5D` identify the field named `tags[]`.

A single checkbox writes `1` or `0` when included in the URL. Only the exact value `1` turns it on. Other explicit values, including `0`, `true`, `false` and an empty value, turn it off. Same-name checkbox groups keep literal option values. For radios, `#status=` clears the selection and `#status=null` selects the option with `value="null"` if present. Drafts store a cleared radio group as JSON `null`, distinct from a selected empty string or the string `"null"`. An absent draft key leaves the selection alone. Native reset still honors the HTML `checked` attribute. Use a nonempty option value to share a selection in a URL.

For a multi-select named `tags[]` with values `a,b`, `C++` and `New York`, the output is `#tags%5B%5D=a%2Cb,C%2B%2B,New+York`. Only literal commas separate items. A comma in a text field remains part of the text.

- Multi-selects and groups of same-name checkboxes use arrays. A single checkbox uses `1` or `0` when it differs from its default. By default, empty strings, empty lists and empty list items are omitted.
- Enable `writeEmpty: true` to emit `city=`, `tags=` and `1` or `0` for single checkboxes even at their defaults. Empty items inside lists remain omitted. This option only affects URLs. A single select with no selection stores `""`. An explicit `#color=` selects an empty option if present or clears the selection. Clearing an input or textarea with a nonempty HTML default saves `""` in storage even when `writeEmpty` is off. A native form reset still restores the HTML default. An explicit `city=` clears the field regardless of `resetMissing`. A required key must still be nonempty.
- Repeated array parameters are accepted. For example, `#tags=a%2Cb&tags=c,d` becomes `#tags=a%2Cb,c,d` on save. For scalar fields the last value wins.
- When sharing links, match field names, types and defaults. Use `storage: false, urlHash: true` to skip storage entirely. Use `resetMissing: true` to ignore the draft when a recognized link omits fields.

**Migrating from 2.0.0.** URL synchronization is now opt-in. Replace `noUseHash: 0` with `urlHash: true`. Move `keyField` under `urlHash`. Remove `arraySeparator` and regenerate links that used a custom delimiter. Rename `keep1stHash` to `urlHash.keepPrefix` and replace `restoreMode: 'replace'` with `urlHash.resetMissing: true`. Replace `noUseStorage` values 0, -1 and 1 with `storage` values `'local'`, `'session'` and `false`. Rename `storePasswords` to `includePasswords` and `load` to `restoreOnInit`. Use booleans for flags. Update JavaScript callers before upgrading. Old flags are ignored, so a call with a storage key and only `noUseStorage: 1` would now write to local storage.

Pass an options object to `initFormSaver`, `saveForm` and `loadForm`. The string shorthand, positional flags and implicit draft keys have been removed. Use a new key or migrate flat drafts before upgrading. Call `$form.saveForm()` after initialization to reuse its options.

```js
var options = { storageKey: 'filters', storage: 'session', urlHash: true };
var form = $('#filters').initFormSaver(options);
window.loadForm(form, options);
window.saveForm(form, options);

// Preview the form parameters without updating the address or storage.
var hash = window.saveForm(form, { storage: false });
```

The preview contains just the form parameters. If a map owns the first segment, prepend it when building the link. For automatic URL synchronization, set `urlHash: { keepPrefix: true }`. The cleanup helpers take `'local'` (default) or `'session'` as their last argument, for example `removeStoredJsonKeys('filters', 'city', 'session')`.

**Draft migration.** Like Vanilla and React, jQuery stores `{ values, meta: { savedAt } }`. The timestamp is in milliseconds. To keep a flat draft, move `_fs_ts` to `meta.savedAt`, move the optional `_fs_disabled` list to `meta.disabled` and put all remaining fields in `values`. Unconverted flat drafts are ignored and the next save replaces them. The `onLoadStorage` callback receives only `values`. Use separate keys across adapters because jQuery stores lists as JSON strings and changed checkboxes as numbers.

Initialization no longer accepts `reset`. To remove one draft explicitly, use `localStorage.removeItem('form')`. To clear a prefix use `clearStorageKeys('form-')` without a wildcard. The UI helpers and `resetMissing` are independent. Disabled field names for `.save-disabled-state` live in the draft under `meta.disabled`. Old separate keys are left untouched. Only controls with this class participate in disabled-state restoration.

For a field named `city` with the class `.save-disabled-state`, FormSaver writes `#city=Paris&d-city=1` when the field is disabled. When it is enabled, the default link is `#city=Paris`. Set `urlHash: { writeEmpty: true }` to write `#city=Paris&d-city=0` so the link also enables the field in a browser where it starts disabled.

Both flags work on read regardless of `writeEmpty`. Following `#d-city=0` enables the field without changing its value, provided any required `keyField` is present. During navigation, omitting `d-city` leaves the current state alone unless `resetMissing` is enabled. With that option, a recognized link enables controls whose flags are missing. A saved draft lists only disabled fields, so restoring it enables other participating controls. With no draft or applicable flag, the HTML state is preserved.

The parameter `d-city` is reserved for the disabled state of `city` when it uses `.save-disabled-state`. Avoid giving another field that name.

**Migrating from 1.2.1.** Regenerate links containing JSON arrays or literal unescaped plus signs. For example, replace `#tags=%5B%22a%22%2C%22b%22%5D` with `#tags=a,b`. JSON-looking text now represents one literal item. Encode field names as well as values. Existing multi-select drafts and field load callbacks still use JSON strings. Same-name checkbox groups now save their selected values together as a JSON string.

## Sharing the hash with map-track-pos

To share the URL with [map-track-pos](https://github.com/utilmind/map-track-pos), enable `keepPrefix` on the filter form:

```js
$('#filters').initFormSaver({
    storageKey: 'map-filters',
    urlHash: { keepPrefix: true }
});
```

For example, changing the `category` field from `cafes` to `parks` changes
`#50.4501,30.5234,12z&category=cafes` to `#50.4501,30.5234,12z&category=parks`.
Moving the map preserves the filters.

The map and the form can initialize in either order. If the form writes first, `#&category=cafes` reserves the empty segment for the map. Clearing the last filter keeps the map position, or removes the hash entirely if the map has no position yet.

With `urlHash: true`, FormSaver writes `#category=cafes` without a prefix. When you enable `keepPrefix`, any existing first segment belongs to the application, even if it looks like a field assignment.

------------------------------------------------------------------------

## Local npm package

From the FormSaver repository root, run `npm ci` and `npm run pack:jquery` with Node.js 24. The original `npm run pack:release` command also works. In a separate application, install the archive using its local path.

```bash
npm install ../form-saver/_packs/form-saver-jquery-3.1.0.tgz
```

## Development

The adapter in `jquery/src/index.ts` uses shared TypeScript modules from `core/`. From a checkout, run `npm run build:jquery` and load `jquery/dist/form-saver.src.js` or `jquery/dist/form-saver.js`. Update any local script tags that pointed at the old source file. The npm and CDN script paths stay the same.

All supported jQuery versions use DOM order for link generation, restoration and change handlers. Replace the old `keyField: true` with the explicit parameter name inside `urlHash`. Omit it to accept any recognized form field.

The adapter build includes `form-saver.d.ts`. For a TypeScript application using classic scripts, install `@types/jquery` as a development dependency and include the package declarations in your application (for example, in `globals.d.ts`).

```ts
/// <reference types="form-saver-jquery" />
```

This adds the jQuery methods and the four global helpers to the type system. Continue loading the scripts in the browser as described above.

From the repository root, run `npm test --workspace form-saver-jquery` to build and test both scripts. Run `npm run size` to compare minified, gzip and Brotli sizes.

## Clear and reset values (3.1.0)

```js
var $form = $('#filters').initFormSaver({ storageKey: 'filters' });
$form.clearValues(); // Empty the controls and save.
$form.resetValues(); // Restore HTML defaults and save.
```

Fields named `querySelectorAll`, `getAttribute` or `dispatchEvent` can participate in saving and resetting like any other field.

Both methods return the jQuery collection and apply to each initialized root. They skip excluded controls, buttons and fields marked `.no-reset`. Passwords follow `includePasswords`. Clearing unchecks checkboxes and radios, clears text and multiple selections, and selects an empty option in single selects if available. Otherwise the select has no selection. The browser normalizes empty range and color values.

Both methods synchronize Twitter Typeahead inputs, trigger `change` after updating the controls and save once immediately, replacing a pending save. They leave HTML defaults intact and ignore `data-def`. On a form, both methods first dispatch a bubbling, cancelable DOM `reset` event. Calling `event.preventDefault()` skips the changes, notifications and save for that form. Earlier pending edits keep their timers. `clearValues()` and `resetValues()` on a non-form container emit no form reset event. Use `urlHash: { writeEmpty: true }` when shared links should explicitly clear empty fields.

Read `event.originalEvent.detail.action` in jQuery. FormSaver sets it to `clear` for `clearValues()` or `reset` for `resetValues()` and `.reset-fields`. Check for the original event and detail because browser resets and jQuery triggers may lack them.

```js
$form.on('reset', function (event) {
    var source = event.originalEvent;
    var action = source && source.detail && source.detail.action;
    console.log('[FormSaver] reset:', action || 'native', event);
    if (action === 'clear' && !confirm('Clear all fields?')) {
        event.preventDefault();
    }
});
```

For `<select multiple>`, FormSaver 3.1.0 saves selected disabled options, including those in disabled `<optgroup>` elements. If a custom `valHooks.select.get` returns a value for every selected option, FormSaver keeps that list. If it returns one value per enabled selection, FormSaver inserts the disabled choices at their original positions. The usual URL rules for empty list items still apply.

For single selects, both `resetValues()` and partial `.reset-fields` resets honor the last explicit `selected` option. Otherwise a dropdown selects the first enabled choice outside disabled groups. A list with `size > 1` stays unselected without an explicit default. Partial resets still clear multiple selections.

## Reset buttons

On a `<form>`, a `<button type="button" class="reset-fields">Reset</button>` without `data-reset-block` uses the same managed reset as `$form.resetValues()` and focuses the first eligible field after success. Standalone `initFormSaverUtils()` works without persistence.

### Partial resets and exclusions

Use `data-reset-block` to reset just one section. A partial reset checks `.no-reset` on each control. It can change fields excluded from persistence by `.no-save`, even inside a `.no-save` container.

| Classes on an otherwise eligible field | Save and restore | Full reset or `clearValues()` | Partial reset |
| --- | --- | --- | --- |
| None | Yes | Yes | Yes |
| `.no-save` | No | No | Yes |
| `.no-reset` | Yes | No | No |
| `.no-save.no-reset` | No | No | No |

Place `.no-reset` directly on each field you want to protect. A parent with `.no-reset` does not protect its children. For radio buttons, apply the same rule to every option in the group.

```html
<form id="filters">
    <fieldset id="location">
        <input name="city" value="Paris" data-def="Rome">
        <input name="note" class="no-save" value="">
        <input name="country" class="no-reset" value="France">
        <input name="privateNote" class="no-save no-reset" value="">
    </fieldset>
    <button type="button" class="reset-fields" data-reset-block="#location">Reset location</button>
</form>
```

After `$('#filters').initFormSaver({ storageKey: 'filters' })`, **Reset location** sets the city to Rome and clears the note. Both the country and the private note keep their current values. A full `resetValues()` restores Paris and leaves all three other fields alone.

Each target block receives a bubbling, cancelable `reset` before any changes. Call `preventDefault()` to skip that block. A successful partial reset unchecks checkboxes and radios, clears multiple selections and triggers `change` on the affected controls. Normal save settings apply. On a non-form root, a `.reset-fields` button without a selector uses the root as its target block.

**Migration from 3.0.0.** FormSaver no longer looks for an external `$.fn.resetForm` plugin. Use `$form.resetValues()` to restore HTML defaults and `$form.clearValues()` to empty fields. A native reset button still uses the browser’s own reset behavior.

## License

MIT. See [LICENSE.txt](https://github.com/utilmind/form-saver/blob/master/LICENSE.txt).
