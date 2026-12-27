# FormSaver

[Try the jQuery playground](https://form-saver.utilmind.com/jquery/) · [All demos](https://form-saver.utilmind.com/)

FormSaver is a small jQuery plugin (ES5-era) for **saving and restoring
unsubmitted form content** in the browser using `localStorage`,
`sessionStorage`, and/or the URL hash.

It is designed for classic jQuery-based applications that need auto-save
/ auto-restore of long forms without introducing a modern framework.

The plugin uses ES5 syntax and can be loaded directly after jQuery.

------------------------------------------------------------------------

## Features

-   Automatically saves form fields to `localStorage` (or
    `sessionStorage`) as the user types.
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

## Requirements

-   [**jQuery**](https://github.com/jquery/jquery) (any reasonably modern 1.x/2.x/3.x with `.on`, `.data`,
    etc.)
-   Optional:
    -   [Twitter Typeahead](https://github.com/twitter/typeahead.js/) — only if you use its `.tt-input` fields.
    -   Your own "commons" utilities (e.g. `$.fn.resetForm`), if
        present.

The plugin is written in plain ES5 and does not require any bundler or
build step.

------------------------------------------------------------------------

## Installation

Load jQuery first, then load one FormSaver script. The plugin registers `$.fn.initFormSaver` on the global jQuery instance. It works with jQuery in no-conflict mode when you use `jQuery` instead of the global `$`.

From a source checkout, use `jquery/src/form-saver.src.js` directly or run `npm ci` and `npm run build:jquery` at the repository root. Copy `jquery/dist/form-saver.js` to your site's script directory.

```html
<script src="/js/jquery.min.js"></script>
<script src="/js/form-saver.js"></script>
```

### Local npm package

Run `npm run pack:jquery` at the repository root. The original `npm run pack:release` command also works. In a separate application, install the generated archive using its local path.

```bash
npm install ../form-saver/_packs/form-saver-jquery-1.2.0.tgz
```

The installed package provides `form-saver.js` (minified) and `form-saver.src.js` (readable) at its root. Serve either file as a classic browser script. The package expects a browser DOM and global `jQuery` at load time.

### CDN paths

After publication, the versioned URLs for the minified script will be:

- `https://cdn.jsdelivr.net/npm/form-saver-jquery@1.2.0/form-saver.js`
- `https://unpkg.com/form-saver-jquery@1.2.0/form-saver.js`

Replace `form-saver.js` with `form-saver.src.js` for the readable script.

## Basic usage

``` html
<form id="contact-form">
  <input name="subject">
</form>

<script>
  $('#contact-form')
    .on('restore', function (e, storedTimestamp) {
      if ((Date.now() - storedTimestamp) / 1000 > 5 && window.alertify) {
        alertify.success(
          'Form content has been restored. Click "Reset form" if you want to start from scratch.',
          10
        );
      }
    })
    .on('reset', function () {})
    .initFormSaver({ storageKey: 'contact-form' });
</script>
```

* Only fields with a `name` attribute are saved.
* This example uses [AlertifyJS](https://github.com/MohammadYounes/AlertifyJS)

------------------------------------------------------------------------

## jQuery API

### `$(form).initFormSaver(options)`

Main entry point. All options are optional:

    {
      storageKey: "form",
      noUseStorage: 0,
      noUseHash: 0,
      keep1stHash: 0,
      storePasswords: 0,
      keyField: null,
      onLoadStorage: function (storedData) { return storedData; },
      load: true,
      reset: false
    }

## Restore order

- By default, a value in the hash takes priority for that field. Missing fields can still come from storage.
- Set `keyField` to a field name to choose one source for the form. If the link includes a nonempty value for that field, use the hash alone. Otherwise use storage.
- `noUseHash: 1` disables URL synchronization. `noUseStorage: -1` uses session storage and `noUseStorage: 1` enables hash-only mode.

When a focused control is saved during `beforeunload`, a session marker identifies its field, storage area, key and save timestamp. On reload, if the hash is stale only for that field, the plugin restores the matching saved data and rebuilds the hash. A new navigation takes the usual link priority. Browsers without navigation timing use the field comparison alone. Hash-only mode has no stored copy for reload recovery.

## URL encoding and older links

The plugin encodes values with `encodeURIComponent`. Spaces become `%20` and literal plus signs become `%2B`. A raw `+` in an older jQuery link still means a plus. The plugin also reads literal dollar signs and tolerates stray percent signs.

A multi-select named `tags[]` with values `a,b` and `C++` uses one URL-encoded JSON array:

```text
#tags[]=%5B%22a%2Cb%22%2C%22C%2B%2B%22%5D
```

Both `tags[]` and `tags%5B%5D` are accepted. An explicit `%5B%5D` (empty array) clears the selection. The plugin keeps ordinary field names readable and escapes delimiters such as `&` and `=` in new field names.

## Sharing the hash with map-track-pos

To share the URL with [map-track-pos](https://github.com/utilmind/map-track-pos), enable `keep1stHash` on the filter form:

```js
$('#filters').initFormSaver({
    storageKey: 'map-filters',
    keep1stHash: true
});
```

For example, changing the `category` field from `cafes` to `parks` changes
`#50.4501,30.5234,12z&category=cafes` to `#50.4501,30.5234,12z&category=parks`.
Moving the map preserves the filters.

The map and the form can initialize in either order. If the form writes first, `#&category=cafes` reserves the empty segment for the map. Clearing the last filter keeps the map position, or removes the hash entirely if the map has no position yet.

Use a unique `storageKey` for each independent form. If you already use `keep1stHash` without a key, the plugin keeps the previously used storage key. Keyless forms can share that key.

By default, `keep1stHash` is off and FormSaver writes `#category=cafes` as before. When you enable it, any existing first segment belongs to the application, even if it looks like a field assignment.

------------------------------------------------------------------------

## Development

From the repository root, run `npm test --workspace form-saver-jquery` to build and test both scripts. Run `npm run size` to compare minified, gzip and Brotli sizes.
