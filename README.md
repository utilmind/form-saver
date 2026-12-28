# FormSaver

FormSaver saves form drafts and settings in the browser. [Try a draft](https://form-saver.utilmind.com/), open the [React playground](https://form-saver.utilmind.com/react/) or explore the [jQuery plugin](https://form-saver.utilmind.com/jquery/).

[Compare React and jQuery](./FEATURE-COMPARISON.md) for save timing, URL and storage precedence, and features specific to each package. See the [post-release plan](./TODO-sync-functionality.md) for proposed changes.

## Installation

Choose one package for each form. To test a local checkout, [build local archives](#local-npm-archives) and follow the installation instructions in the package README.

| Package | Install from npm | Use it for |
| --- | --- | --- |
| [form-saver-react](./react/README.md) · [npm](https://www.npmjs.com/package/form-saver-react) | `npm install form-saver-react@0.2.0` | React 18+ and Next.js, with controlled state or native form controls |
| [form-saver-jquery](./jquery/README.md) · [npm](https://www.npmjs.com/package/form-saver-jquery) | `npm install form-saver-jquery@1.2.1` | HTML forms on sites using jQuery 1.7 through 3.x, including WordPress and PHP sites |

Both packages support browser storage and URL hash synchronization. They use different storage formats. Give each storage-backed form a unique `storageKey`. For links without browser storage, use jQuery `noUseStorage: 1` or [React URL-only mode](./react/README.md#url-only-mode) (`storage: false, urlHash: true`, unreleased). Keep sensitive values out of saved forms and shared URLs.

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

Serve `form-saver.js` from the installed package as a classic script after jQuery. This example keeps the draft in browser storage and leaves the URL unchanged.

```html
<form id="search">
    <input name="query" aria-label="Search">
</form>
<script src="/js/jquery.min.js"></script>
<script src="/js/form-saver.js"></script>
<script>
    jQuery('#search').initFormSaver({
        storageKey: 'jquery-search',
        noUseHash: 1
    });
</script>
```

Each form has its own save timer. The development version supports [saving while typing](./jquery/README.md#saving-while-typing) with `saveEvent: 'input', debounceMs: 300` and [autosave during long edits](./jquery/README.md#saving-long-edits). Use separate storage keys for independent drafts and enable URL synchronization on at most one form per page. See the [jQuery installation guide](./jquery/README.md#installation) for script paths and CDN examples.

## Restoring a form

With URL synchronization enabled, [jQuery](./jquery/README.md#restore-order) and [React](./react/README.md#build-a-link-without-changing-the-page) apply partial links by default. `#city=Paris` keeps the other saved fields on load and current edits during same-page navigation. For snapshots use `restoreMode: 'replace'` in jQuery or `urlHash: { restoreMode: 'replace' }` in React. React's `createFormUrl()` builds a link from selected fields without changing the address bar.

If the browser fires `beforeunload` while a field is still being edited, FormSaver can save the pending edit and recover it on reload without changing the address bar during unload. This requires writable storage. When navigation timing is unavailable, both implementations fall back to comparing the focused field and other form values.

## Sharing the hash with map-track-pos

Use [map-track-pos](https://github.com/utilmind/map-track-pos) with FormSaver to share a Leaflet or Mapbox GL JS view and its search filters in one link.

```text
Initial view     #50.4501,30.5234,12z&category=cafes
Change filter    #50.4501,30.5234,12z&category=parks
Zoom in          #50.4501,30.5234,13z&category=parks
```

The map updates the first segment and preserves everything from the first `&` onward. To make FormSaver preserve the map segment and update only the filters, enable the option for your implementation:

- [React](./react/README.md#sharing-the-hash-with-map-track-pos) uses `urlHash: { keepFirstHashPart: true }`.
- [jQuery](./jquery/README.md#sharing-the-hash-with-map-track-pos) uses `keep1stHash: true`.

Either library can write first. If FormSaver starts with an empty hash, it writes `#&category=cafes`. The map can then fill the empty first segment without losing the filter.

See [how map-track-pos shares the hash](https://github.com/utilmind/map-track-pos#sharing-the-hash-with-formsaver) for the map side of the integration.

## Sharing links between React and jQuery

The development version of the jQuery plugin after 1.2.1 uses the React hash format and requires [URLSearchParams or a polyfill](./jquery/README.md#installation). For example, a search for `C++ tools` with two tags, `a,b` and `New York`, produces the same parameters in both packages.

```text
#query=C%2B%2B+tools&tags=a%2Cb,New+York
```

Match the field names, control types, available choices and checkbox defaults. A multi-select named `tags[]` maps to the literal React key `'tags[]'`. In controlled React forms, initialize array fields with an array. Match the map-prefix setting and any custom separator (`urlHash.arraySeparator` in React, `arraySeparator` in jQuery).

Both packages write spaces as `+`, literal plus signs as `%2B` and commas inside items as `%2C`. They accept repeated array parameters and `%20` spaces. See [jQuery migration notes](./jquery/README.md#url-encoding-and-older-links) for older JSON links.

The packages still have separate storage formats. To share only the link state, use `storage: false, urlHash: true` in React and `noUseStorage: 1` in jQuery. Use `keyField` to reject a link missing a required parameter and restore the entire draft instead.

## React hook package

React stores values in a JSON envelope per storage key. The development version [removes the `version` option](./react/README.md#storage-format) and still reads older drafts. Related forms can preserve each other's fields with `mergeUnknownKeys`. Controlled text binders and DOM scopes save on blur/change by default, with a 30-second focused-control autosave fallback. In the development version, both packages use `autosaveMs` in milliseconds. Both default to `30000`. Set `0` to disable focused autosave. Set `saveEvent: 'input'` to save while typing.

Enable `urlHash: true` to share filters in a link. Empty values and default checkbox states are omitted. A checkbox that differs from its default is encoded as `1` or `0`.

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
| [react/](./react/) | `form-saver-react` | React hooks and scope component |
| [jquery/](./jquery/) | `form-saver-jquery` | Classic jQuery plugin |
| [demo/react/](./demo/react/) | `form-saver-react-demo` | Local Vite demo |

`npm run check` checks formatting and lint before running `npm test`. The test suite runs the React tests, type-checks and builds the library, tests the built package in Node.js, builds the demo and tests the jQuery plugin in jsdom. To repeat only the React build and native package checks:

```bash
npm run build:react
npm run test:package
```

Use `npm run build` to rebuild both libraries. For the jQuery browser files and compressed sizes, run:

```bash
npm run build:jquery
npm run size
```

### Local npm archives

Run one of these commands from the repository root. Each command tests the selected library, builds it and checks the archive in `_packs/`. None publishes to npm.

| Command | Contents |
| --- | --- |
| `npm run pack:react` | ESM, declarations, source maps and matching TypeScript sources |
| `npm run pack:jquery` | Readable and minified ES5 scripts at the package root |
| `npm run pack:all` | Both independent archives |

`npm run pack:release` remains a jQuery-only alias. On Windows, `react/_build-and-pack.bat` runs `npm run pack:react`. Running `npm pack` directly in a workspace uses its private development manifest.

## Public demo

[form-saver.utilmind.com](https://form-saver.utilmind.com/) serves three static pages. The home page saves a note locally. The jQuery playground compares local storage, session storage and URL-only mode. The React playground demonstrates all three React APIs. Use sample data in the playgrounds because field values are visible in the URL.

For changes to the home page, shared header, jQuery playground or React demo, run these commands from the repository root after `npm ci`:

```bash
npm run site:build
npm run site:preview
```

Deploy the contents of `demo/dist/` at the web root. The build includes local scripts, styles and a separate `react/about/index.html` for direct navigation. No application server or SPA fallback is required.

## React demo development

Run the Vite demo from the repository root after `npm ci`:

```bash
npm run demo:dev
```

The three tabs demonstrate controlled bind helpers, direct `useFormSaverDom`, and `FormSaverScope asChild`. Run `npm run demo:build` and then `npm run demo:preview` for the standalone React build in `demo/react/dist/`.

## Release notes

See the [changelog](./CHANGELOG.md) for the changes in each package.

## License

See [`LICENSE.txt`](./LICENSE.txt).
