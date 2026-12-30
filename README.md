# FormSaver

[![Vanilla npm version](https://img.shields.io/npm/v/form-saver-vanilla?label=Vanilla)](https://www.npmjs.com/package/form-saver-vanilla)
[![Vanilla Full gzip 5.36 KiB](https://img.shields.io/badge/Full%20gzip-5.36%20KiB-00765f)](#bundle-size)
[![Vanilla Lite gzip 2.96 KiB](https://img.shields.io/badge/Lite%20gzip-2.96%20KiB-00765f)](#bundle-size)
[![form-saver-vanilla jsDelivr hits per month](https://data.jsdelivr.com/v1/package/npm/form-saver-vanilla/badge)](https://www.jsdelivr.com/package/npm/form-saver-vanilla)<br>
[![React npm version](https://img.shields.io/npm/v/form-saver-react?label=React)](https://www.npmjs.com/package/form-saver-react)
[![React gzip 8.78 KiB](https://img.shields.io/badge/gzip-8.78%20KiB-00765f)](#bundle-size)
[![form-saver-react jsDelivr hits per month](https://data.jsdelivr.com/v1/package/npm/form-saver-react/badge)](https://www.jsdelivr.com/package/npm/form-saver-react)<br>
[![jQuery npm version](https://img.shields.io/npm/v/form-saver-jquery?label=jQuery)](https://www.npmjs.com/package/form-saver-jquery)
[![jQuery gzip 4.60 KiB](https://img.shields.io/badge/gzip-4.60%20KiB-00765f)](#bundle-size)
[![form-saver-jquery jsDelivr hits per month](https://data.jsdelivr.com/v1/package/npm/form-saver-jquery/badge)](https://www.jsdelivr.com/package/npm/form-saver-jquery)

[Live Demo](https://form-saver.utilmind.com/) · [Vanilla](https://form-saver.utilmind.com/vanilla/) · [React](https://form-saver.utilmind.com/react/) · [jQuery](https://form-saver.utilmind.com/jquery/) · [map-track-pos demo](https://map-track-pos.utilmind.com/)

FormSaver saves form drafts in the browser and restores them on reload. Choose Vanilla for native HTML forms, React for hooks or jQuery for existing plugin-based applications. All three packages share a TypeScript core and ship independently.

[Practical recipes](./RECIPES.md) · [Compare features](./FEATURE-COMPARISON.md) · [Compare options](./FEATURE-COMPARISON.md#option-names-across-adapters) · [Release notes](./CHANGELOG.md) · [Roadmap](./ROADMAP.md)

## Clearing a form

Vanilla, React DOM and jQuery can scan and reset forms even when fields are named `querySelectorAll`, `dispatchEvent` or `reset`.

jQuery 3.1.0 preserves selected disabled options in multiple selects, including options in disabled groups.

Vanilla Full and Lite, React DOM and initialized jQuery forms support `clearValues()` and `resetValues()`. For an input with `value="Paris"`, clearing saves an empty string and resetting saves Paris. For single selects, reset respects explicit selections, disabled options and list size. Vanilla and React DOM also offer `clearStoredValues()` to remove the draft without editing the form. For URL-only links, enable `urlHash: { writeEmpty: true }` to include explicit clears when reopening a link. If a required `keyField` is empty, the link still fails the integrity check. Controlled React forms keep their existing typed `resetValues(nextValues)` API.

On a `<form>`, both methods dispatch a bubbling, cancelable `reset` event before changing fields. The FormSaver `CustomEvent` carries `detail.action` with `"clear"` for `clearValues()` and `"reset"` for `resetValues()`. Calling `event.preventDefault()` cancels the action and its save. Earlier pending edits keep their own timers. Non-form containers do not emit this event.

In jQuery, [partial resets](./jquery/README.md#partial-resets-and-exclusions) can change `.no-save` fields. Add `.no-reset` directly to each field you want to preserve.

### Excluding radio groups

Keep all radio buttons with the same `name` in a form under the same exclusion rule. Suppose only SMS has `.no-save` and the user selects it. If FormSaver restores Email from a draft or link, or `resetValues()` checks Email by default, the browser automatically unchecks SMS. Clearing managed options with `clearValues()` leaves the excluded SMS option selected.

To preserve the user's choice, exclude the whole group. With the default DOM settings, this works in Vanilla, React DOM and jQuery.

```html
<fieldset class="no-save">
    <legend>Delivery</legend>
    <label><input type="radio" name="delivery" value="email" checked> Email</label>
    <label><input type="radio" name="delivery" value="sms"> SMS</label>
</fieldset>
```

## Installation

Choose one package per form. The examples target the versions below. If a version is not yet on npm, [build and install its local archive](#local-npm-archives).

| Package | Install from npm | Use it for |
| --- | --- | --- |
| [form-saver-vanilla](./vanilla/README.md) | `npm install form-saver-vanilla@0.2.0` | Native DOM forms. Full and Lite ship together without runtime dependencies. |
| [form-saver-react](./react/README.md) | `npm install form-saver-react@0.5.0` | React 18+ and Next.js, with controlled state or native form controls |
| [form-saver-jquery](./jquery/README.md) | `npm install form-saver-jquery@3.1.0` | Classic scripts after jQuery 1.7 through 3.x, including WordPress sites |

Give each independent draft a unique `storageKey`. All three packages default to local storage. Vanilla Full, React and jQuery can also share values via `urlHash`. Use `storage: false, urlHash: true` for link-only forms. Keep sensitive values out of drafts and links.

**Upgrading from jQuery 2.0.0?** Version 3.0.0 disables URL synchronization by default and changes the draft format. [Migrate existing drafts and options](./jquery/README.md#url-encoding-and-older-links) before switching. In 2.0.0, use `noUseHash: 1` for private drafts.

## Vanilla example

For a form such as `<form id="search"><input name="query"></form>`, import Lite to keep a draft on this device.

```js
import { initFormSaver } from 'form-saver-vanilla/lite'

const saver = initFormSaver('#search', { storageKey: 'vanilla-search' })
```

For shareable filters, import `initFormSaver` from `form-saver-vanilla` and enable `urlHash: true`. See the [Vanilla guide](./vanilla/README.md) for standalone browser scripts and TypeScript examples.

## React example

Type a search term and reload the page. The hook restores the saved value after the component mounts.

```tsx
'use client'

import { useFormSaver } from 'form-saver-react'

export function SearchForm() {
    const form = useFormSaver({
        storageKey: 'react-search',
        initialValues: { query: '' },
        saveEvent: 'input'
    })

    return <input aria-label="Search" {...form.bind.text('query')} />
}
```

See the [React API](./react/README.md#api) for typed binders, `useFormSaverDom` and `FormSaverScope`.

## jQuery plugin

[form-saver-jquery 2.0.0](https://github.com/utilmind/form-saver/tree/9bc842d281a7c857b7b5f1f35fc8846aac7ed7fe) was the last release written directly in ES5 JavaScript. See the [readable ES5 source](https://github.com/utilmind/form-saver/blob/9bc842d281a7c857b7b5f1f35fc8846aac7ed7fe/jquery/src/form-saver.src.js) and [historical release notes](./CHANGELOG.md#form-saver-jquery-200--2026-12-28). The TypeScript adapter still builds classic ES5 browser scripts.

Serve `form-saver.js` from the installed package as a classic script after jQuery. This example keeps the draft in browser storage and leaves the URL unchanged.

```html
<form id="search">
    <input name="query" aria-label="Search">
</form>
<script src="/js/jquery.min.js"></script>
<script src="/js/form-saver.js"></script>
<script>
    jQuery('#search').initFormSaver({
        storageKey: 'jquery-search'
    });
</script>
```

Each form has its own save timer. jQuery supports [saving while typing](./jquery/README.md#saving-while-typing) with `saveEvent: 'input', debounceMs: 300` and [autosave during long edits](./jquery/README.md#saving-long-edits). Use separate storage keys for independent drafts and enable URL synchronization on at most one form per page. See the [jQuery installation guide](./jquery/README.md#installation) for script paths and CDN examples.

## Restoring a form

With URL synchronization enabled, [jQuery](./jquery/README.md#restore-order), [React](./react/README.md#build-a-link-without-changing-the-page) and [Vanilla Full](./vanilla/README.md#partial-links-and-explicit-values) apply partial links by default. `#city=Paris` keeps the other saved fields on load and current edits during same-page navigation. `#city=` clears the city explicitly.

| Option | Default | When enabled |
| --- | --- | --- |
| `resetMissing` | `false` | Reset fields omitted from an accepted form link. |
| `writeEmpty` | `false` | Write explicit empty fields, empty lists and default checkbox states to the URL. |

Set both options inside `urlHash` in React, Vanilla Full and jQuery. For example, `urlHash: { writeEmpty: true }` keeps partial links working while letting users share cleared fields. React and Vanilla Full also provide `createFormUrl()` for building links without changing the address bar.

**Migration from React 0.3.0 and jQuery 2.0.0.** Remove `restoreMode: 'merge'` or replace `restoreMode: 'replace'` with `urlHash: { resetMissing: true }`. There is no compatibility alias. Remove `arraySeparator` and regenerate links that used custom separators.

If the browser fires `beforeunload` while a field is still being edited, FormSaver can save the pending edit and recover it on reload without changing the address bar during unload. This requires writable storage. When navigation timing is unavailable, the adapters fall back to comparing the focused field and other form values.

## Sharing the hash with map-track-pos

Use [map-track-pos](https://github.com/utilmind/map-track-pos) with FormSaver to share a Leaflet, MapLibre GL JS or Mapbox GL JS view and its search filters in one link.

```text
Initial view     #50.4501,30.5234,12z&category=cafes
Change filter    #50.4501,30.5234,12z&category=parks
Zoom in          #50.4501,30.5234,13z&category=parks
```

The map updates the first segment and preserves everything from the first `&` onward. Set `urlHash: { keepPrefix: true }` in [Vanilla Full](./vanilla/README.md#url-synchronization-full), [React](./react/README.md#sharing-the-hash-with-map-track-pos) or [jQuery](./jquery/README.md#sharing-the-hash-with-map-track-pos) to preserve that segment.

Either library can write first. If FormSaver starts with an empty hash, it writes `#&category=cafes`. The map can then fill the empty first segment without losing the filter.

See [how map-track-pos shares the hash](https://github.com/utilmind/map-track-pos#sharing-the-hash-with-formsaver) for the map side of the integration.

<a id="sharing-links-between-react-and-jquery"></a>

## Sharing links across Vanilla Full, React and jQuery

Vanilla Full, React and jQuery share the same URL format. The jQuery plugin requires [URLSearchParams or a polyfill](./jquery/README.md#installation). For example, a search for `C++ tools` with two tags, `a,b` and `New York`, produces the same parameters in all three packages.

```text
#query=C%2B%2B+tools&tags=a%2Cb,New+York
```

Match the field names, control types, available choices and checkbox defaults. A multi-select named `tags[]` maps to the literal React key `'tags[]'`. In controlled React forms, initialize array fields with an array. Match the map-prefix setting.

Vanilla Full, React and jQuery write arrays as comma-separated lists. Both `#tags=a,b&tags=c` and `#tags=a&tags=b&tags=c` become `#tags=a,b,c` on save. All three write spaces as `+`, literal plus signs as `%2B` and commas inside items as `%2C`. They accept repeated array parameters and `%20` spaces. See [jQuery migration notes](./jquery/README.md#url-encoding-and-older-links) for older JSON links.

A single checkbox writes `1` or `0` when included in the URL. Only the exact value `1` turns it on. Other explicit values, including `0`, `true`, `false` and an empty value, turn it off. Same-name checkbox groups keep literal option values. For radios, `#status=` clears the selection and `#status=null` selects the option with `value="null"` if present.

An explicit `#color=` clears a single select with no empty option. All three adapters save that empty string in the draft. To share only the link state, use `storage: false, urlHash: true` in any URL-enabled package. Use `urlHash.keyField` to reject a link missing a required parameter and restore the entire draft instead.

## React hook package

React and Vanilla use the same [draft format](./react/README.md#storage-format). Use separate keys for jQuery because it encodes lists and checkboxes differently. Related React forms can preserve each other’s fields with `mergeUnknownKeys`. Controlled text binders and DOM scopes save on blur or change by default. All three packages use `autosaveMs: 30000` for long edits. Set `0` to disable focused autosave or `saveEvent: 'input'` to save while typing.

Enable `urlHash: true` to share filters in a link. By default, empty values and default checkbox states are omitted. A checkbox that differs from its default is encoded as `1` or `0`.

## Workspace development

Run these commands from the repository root with Node.js 24 and npm:

```bash
npm ci
npm run check
```

Use npm throughout this checkout. The workspaces share one `package-lock.json`. If you ran `pnpm install` here by mistake, run `npm ci` from the root to restore the workspace dependencies.

Each library has its own version and package metadata. All workspace manifests stay private. Only the release scripts prepare public package manifests.

| Directory | Package | Purpose |
| --- | --- | --- |
| [vanilla/](./vanilla/) | `form-saver-vanilla` | Dependency-free Full and Lite builds |
| [react/](./react/) | `form-saver-react` | React hooks and scope component |
| [jquery/](./jquery/) | `form-saver-jquery` | Classic jQuery plugin |
| [demo/react/](./demo/react/) | `form-saver-react-demo` | Local Vite demo |

`npm run check` checks formatting and lint before running `npm test`. The test suite runs the React tests, type-checks and builds the library, tests the built package in Node.js, builds the demo and tests jQuery and Vanilla in jsdom, and checks URL and storage interoperability. To repeat only the React build and native package checks:

```bash
npm run build:react
npm run test:package
```

Use `npm run build` to rebuild all three libraries.

### Bundle size

The npm badges follow each package's `latest` tag. The jsDelivr badges count monthly CDN requests per package across all versions and files. Full and Lite share the Vanilla counter. The gzip badges measure minified JavaScript compressed at level 9, excluding jQuery and React. The figures below apply to the versions in the installation table.

| Build | Minified bytes | Gzip bytes | Gzip KiB | Measure locally |
| --- | ---: | ---: | ---: | --- |
| Vanilla Full | 13,968 | 5,485 | 5.36 | `npm run build:vanilla` |
| Vanilla Lite | 7,281 | 3,028 | 2.96 | `npm run build:vanilla` |
| React, all exports | 24,615 | 8,989 | 8.78 | `npm run size:react` |
| jQuery | 11,624 | 4,708 | 4.60 | `npm run size` |

The standalone Vanilla files are alternatives. For React, importing only `useFormSaver` measured 5.80 KiB gzip, `useFormSaverDom` 6.51 KiB and `FormSaverScope` 6.89 KiB. See [benchmarks](./BENCHMARKS.md) for the measurement setup.

### Local npm archives

Run one of these commands from the repository root. Each command tests the selected library, builds it and checks the archive in `_packs/`. None publishes to npm.

| Command | Contents |
| --- | --- |
| `npm run pack:react` | ESM, declarations, source maps and matching TypeScript sources |
| `npm run pack:jquery` | Readable and minified ES5 scripts plus TypeScript declarations at the package root |
| `npm run pack:vanilla` | Full and Lite ES modules, standalone browser scripts and TypeScript declarations in one archive |
| `npm run pack:all` | Three independent archives for React, jQuery and Vanilla |

`npm run pack:release` remains a jQuery-only alias. On Windows, `react/_build-and-pack.bat` runs `npm run pack:react`. Running `npm pack` directly in a workspace uses its private development manifest.

## Public demo

[form-saver.utilmind.com](https://form-saver.utilmind.com/) uses Vanilla Lite for the note on the home page. Compare [Full](https://form-saver.utilmind.com/vanilla/) and [Lite](https://form-saver.utilmind.com/vanilla/lite/) on the same native HTML form. Each build saves its own local draft. Full also lets you share filters in the URL. The jQuery playground compares local storage, session storage and URL-only mode. Try the Twitter Typeahead city field with both the keyboard and the mouse. The React playground demonstrates all three React APIs. Use sample data in the playgrounds because field values are visible in the URL.

Open the browser console and try **Clear values** to empty the fields, then **Reset values** to restore the defaults. The DOM demos log each action and its event. Both actions save the result. **Delete saved data** leaves the current fields unchanged. The React controlled example passes an explicit empty state to `resetValues(emptySettings)`. The DOM hook and Scope examples use `clearValues()` for native controls.

After `npm ci`, choose one build from the repository root. Both commands run the demo tests and write to `demo/dist/`.

| Command | FormSaver scripts |
| --- | --- |
| `npm run site:build` | Local workspace builds for development, including unpublished changes |
| `npm run site:build:cdn` | Versioned jsDelivr URLs for released Vanilla Full, Lite and jQuery builds, with local copies as fallback |

The CDN build reads versions from each package manifest. The home page uses Lite. If the CDN script fails or its API is missing, the page loads the matching local script before starting the demo. React stays bundled by Vite in both modes. jQuery itself and Twitter Typeahead stay local.

Preview either build with the following command.

```bash
npm run site:preview
```

Deploy the contents of `demo/dist/` at the web root. The build versions the Vanilla and jQuery script URLs using their package manifests. Local assets also carry a content hash so the browser picks up changes between releases. The build includes local scripts, styles and a separate `react/about/index.html` for direct navigation. No application server or SPA fallback is required.

## React demo development

Run the Vite demo from the repository root after `npm ci`:

```bash
npm run demo:dev
```

The three tabs demonstrate controlled bind helpers, direct `useFormSaverDom`, and `FormSaverScope asChild`. Run `npm run demo:build` and then `npm run demo:preview` for the standalone React build in `demo/react/dist/`.

## Release notes

See the [changelog](./CHANGELOG.md) and [GitHub Releases](https://github.com/utilmind/form-saver/releases). Each package uses its own tag in the form `package-name@version`.

## License

See [`LICENSE.txt`](./LICENSE.txt).
