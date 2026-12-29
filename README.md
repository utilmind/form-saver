# FormSaver

[![React npm version](https://img.shields.io/npm/v/form-saver-react?label=React)](https://www.npmjs.com/package/form-saver-react)
[![React gzip 8.00 KiB](https://img.shields.io/badge/gzip-8.00%20KiB-00765f)](#bundle-size)
[![jQuery npm version](https://img.shields.io/npm/v/form-saver-jquery?label=jQuery)](https://www.npmjs.com/package/form-saver-jquery)
[![jQuery gzip 3.43 KiB](https://img.shields.io/badge/gzip-3.43%20KiB-00765f)](#bundle-size)

[Live Demo](https://form-saver.utilmind.com/) · [React](https://form-saver.utilmind.com/react/) · [jQuery](https://form-saver.utilmind.com/jquery/) · [map-track-pos demo](https://map-track-pos.utilmind.com/)

FormSaver saves form drafts and settings in the browser.

[Compare React and jQuery](./FEATURE-COMPARISON.md) for save timing, URL and storage precedence, and features specific to each package. See [option names across adapters](./FEATURE-COMPARISON.md#option-names-across-adapters) and the [post-release plan](./TODO-sync-functionality.md) for proposed changes.

[Vanilla Full and Lite](./vanilla/README.md) are available in this checkout for native DOM forms without runtime dependencies. Full supports shareable URL hashes and URL-only mode. Lite uses browser storage only. Both builds are unreleased.

## Installation

**These examples target the unreleased branch.** The npm versions below use the previous API. In particular, jQuery 2.0.0 writes to the URL by default. Use `noUseHash: 1` with that release for private drafts.

Choose one package for each form. To test a local checkout, [build local archives](#local-npm-archives) and follow the installation instructions in the package README.

| Package | Install from npm | Use it for |
| --- | --- | --- |
| [form-saver-react](./react/README.md) · [npm](https://www.npmjs.com/package/form-saver-react) | `npm install form-saver-react@0.3.0` | React 18+ and Next.js, with controlled state or native form controls |
| [form-saver-jquery](./jquery/README.md) · [npm](https://www.npmjs.com/package/form-saver-jquery) | `npm install form-saver-jquery@2.0.0` | HTML forms on sites using jQuery 1.7 through 3.x, including WordPress and PHP sites |

Both packages support browser storage and URL hash synchronization. All three adapters store `{ values, meta: { savedAt } }`. jQuery represents checkbox and list values differently. Give each storage-backed form a unique `storageKey`. For links without browser storage, use [URL-only mode](./react/README.md#url-only-mode) (`storage: false, urlHash: true`). Keep sensitive values out of saved forms and shared URLs.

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

Each form has its own save timer. jQuery 2.0.0 supports [saving while typing](./jquery/README.md#saving-while-typing) with `saveEvent: 'input', debounceMs: 300` and [autosave during long edits](./jquery/README.md#saving-long-edits). Use separate storage keys for independent drafts and enable URL synchronization on at most one form per page. See the [jQuery installation guide](./jquery/README.md#installation) for script paths and CDN examples.

## Restoring a form

With URL synchronization enabled, [jQuery](./jquery/README.md#restore-order), [React](./react/README.md#build-a-link-without-changing-the-page) and [Vanilla Full](./vanilla/README.md#partial-links-and-explicit-values) apply partial links by default. `#city=Paris` keeps the other saved fields on load and current edits during same-page navigation. `#city=` clears the city explicitly.

| Option | Default | When enabled |
| --- | --- | --- |
| `resetMissing` | `false` | Reset fields omitted from an accepted form link. |
| `writeEmpty` | `false` | Write explicit empty fields, empty lists and default checkbox states to the URL. |

Set both options inside `urlHash` in React, Vanilla Full and jQuery. For example, `urlHash: { writeEmpty: true }` keeps partial links working while letting users share cleared fields. React and Vanilla Full also provide `createFormUrl()` for building links without changing the address bar.

**Migration from React 0.3.0 and jQuery 2.0.0.** Remove `restoreMode: 'merge'` or replace `restoreMode: 'replace'` with `urlHash: { resetMissing: true }`. There is no compatibility alias. Existing links still use the same parameter names.

If the browser fires `beforeunload` while a field is still being edited, FormSaver can save the pending edit and recover it on reload without changing the address bar during unload. This requires writable storage. When navigation timing is unavailable, both implementations fall back to comparing the focused field and other form values.

## Sharing the hash with map-track-pos

Use [map-track-pos](https://github.com/utilmind/map-track-pos) with FormSaver to share a Leaflet or Mapbox GL JS view and its search filters in one link.

```text
Initial view     #50.4501,30.5234,12z&category=cafes
Change filter    #50.4501,30.5234,12z&category=parks
Zoom in          #50.4501,30.5234,13z&category=parks
```

The map updates the first segment and preserves everything from the first `&` onward. To make FormSaver preserve the map segment and update only the filters, enable the option for your implementation:

- [React](./react/README.md#sharing-the-hash-with-map-track-pos) uses `urlHash: { keepPrefix: true }`.
- [jQuery](./jquery/README.md#sharing-the-hash-with-map-track-pos) uses `urlHash: { keepPrefix: true }`.

Either library can write first. If FormSaver starts with an empty hash, it writes `#&category=cafes`. The map can then fill the empty first segment without losing the filter.

See [how map-track-pos shares the hash](https://github.com/utilmind/map-track-pos#sharing-the-hash-with-formsaver) for the map side of the integration.

## Sharing links between React and jQuery

FormSaver for jQuery 2.0.0 uses the React hash format and requires [URLSearchParams or a polyfill](./jquery/README.md#installation). For example, a search for `C++ tools` with two tags, `a,b` and `New York`, produces the same parameters in both packages.

```text
#query=C%2B%2B+tools&tags=a%2Cb,New+York
```

Match the field names, control types, available choices and checkbox defaults. A multi-select named `tags[]` maps to the literal React key `'tags[]'`. In controlled React forms, initialize array fields with an array. Match the map-prefix setting.

Vanilla Full, React and jQuery write arrays as comma-separated lists. Both `#tags=a,b&tags=c` and `#tags=a&tags=b&tags=c` become `#tags=a,b,c` on save. All three write spaces as `+`, literal plus signs as `%2B` and commas inside items as `%2C`. They accept repeated array parameters and `%20` spaces. See [jQuery migration notes](./jquery/README.md#url-encoding-and-older-links) for older JSON links.

A single checkbox writes `1` or `0` when included in the URL. Only the exact value `1` turns it on. Other explicit values, including `0`, `true`, `false` and an empty value, turn it off. Same-name checkbox groups keep literal option values. For radios, `#status=` clears the selection and `#status=null` selects the option with `value="null"` if present.

An explicit `#color=` clears a single select with no empty option. All three adapters save that empty string in the draft. To share only the link state, use `storage: false, urlHash: true` in both packages. Use `urlHash.keyField` to reject a link missing a required parameter and restore the entire draft instead.

## React hook package

React stores values in a JSON envelope per storage key. React 0.3.0 [removes the `version` option](./react/README.md#storage-format) and still reads older drafts. Related forms can preserve each other's fields with `mergeUnknownKeys`. Controlled text binders and DOM scopes save on blur/change by default, with a 30-second focused-control autosave fallback. Both packages use `autosaveMs` in milliseconds and default to `30000`. Set `0` to disable focused autosave. Set `saveEvent: 'input'` to save while typing.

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

`npm run check` checks formatting and lint before running `npm test`. The test suite runs the React tests, type-checks and builds the library, tests the built package in Node.js, builds the demo and tests the jQuery plugin in jsdom. To repeat only the React build and native package checks:

```bash
npm run build:react
npm run test:package
```

Use `npm run build` to rebuild both libraries.

### Bundle size

The npm badges follow each package's `latest` tag. The gzip badges show the minified JavaScript for React 0.3.0 and jQuery 2.0.0 compressed at level 9. Both exclude the framework itself.

- `npm run size:react` bundles all public exports with Vite and leaves React and its JSX runtime external. Importing fewer exports may reduce the size in your app.
- `npm run size` measures the browser script `form-saver.js` shipped in the jQuery package.

Run the corresponding command and update the gzip badge when releasing either package.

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

[form-saver.utilmind.com](https://form-saver.utilmind.com/) serves three static pages. The home page saves a note locally. The jQuery playground compares local storage, session storage and URL-only mode. The React playground demonstrates all three React APIs. Use sample data in the playgrounds because field values are visible in the URL.

For changes to the home page, shared header, jQuery playground or React demo, run these commands from the repository root after `npm ci`:

```bash
npm run site:build
npm run site:preview
```

Deploy the contents of `demo/dist/` at the web root. The build adds `?v=<version>` from `jquery/package.json` to the FormSaver script URL on the home and jQuery pages so browsers fetch each new release. The build includes local scripts, styles and a separate `react/about/index.html` for direct navigation. No application server or SPA fallback is required.

## React demo development

Run the Vite demo from the repository root after `npm ci`:

```bash
npm run demo:dev
```

The three tabs demonstrate controlled bind helpers, direct `useFormSaverDom`, and `FormSaverScope asChild`. Run `npm run demo:build` and then `npm run demo:preview` for the standalone React build in `demo/react/dist/`.

## Release notes

See the [changelog](./CHANGELOG.md) and [GitHub Releases](https://github.com/utilmind/form-saver/releases). Each package has its own tags, such as `form-saver-react@0.3.0` and `form-saver-jquery@2.0.0`.

## License

See [`LICENSE.txt`](./LICENSE.txt).
