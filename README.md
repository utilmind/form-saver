# FormSaver

FormSaver saves form drafts and settings in the browser. [Try a draft](https://form-saver.utilmind.com/), open the [React playground](https://form-saver.utilmind.com/react/) or explore the [jQuery plugin](https://form-saver.utilmind.com/jquery/).

Choose the implementation that fits your application:

- [React](./react/README.md) provides hooks for controlled state and native form controls, plus a scope component for React and Next.js applications.
- [jQuery](./jquery/README.md) saves and restores fields in existing HTML forms, including forms on WordPress and PHP sites.

Both implementations support browser storage and optional URL hash synchronization. They use different storage formats.

## Restoring a form

With URL synchronization enabled, a shared link normally takes priority. [jQuery](./jquery/README.md#restore-order) can fill missing fields from storage. [React](./react/README.md) treats a recognized form hash as a snapshot and resets omitted fields according to their types and defaults.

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

For older links, keep the original form encoding. Both implementations read `%2B` as a literal plus and `%20` as a space. A raw `+` means a plus in jQuery and a space in React. jQuery multi-selects use JSON arrays. React reads compact lists and repeated parameters.

See [how map-track-pos shares the hash](https://github.com/utilmind/map-track-pos#sharing-the-hash-with-formsaver) for the map side of the integration.

## React hook package

The code in `react/` is a reusable React hook package. It is designed around controlled form state:

- restore saved values from `localStorage` or `sessionStorage` after client-side mount;
- save values automatically when settings change;
- work safely in Next.js without touching browser storage during server-side rendering;
- preserve unknown stored fields when several related forms share the same `storageKey`;
- store all React values as one readable JSON envelope per `storageKey`;
- provide typed helpers for common controls: text inputs, textarea, checkbox, radio, select, and multi-select;
- synchronously flush a pending focused-field edit during page reload and recover it even if the browser reloads with the previous hash;
- generate compact URL hashes that omit empty values and default checkbox state, using `1` / `0` for checkbox deviations.
- preserve an external first hash segment (for example map viewport state) while FormSaver owns the `&...` tail through React `urlHash.keepFirstHashPart`.

Basic example:

```tsx
import { useFormSaver } from "./react/src";

type SettingsForm = {
  search: string;
  enabled: boolean;
  mode: "simple" | "advanced";
  category: string;
  tags: string[];
  notes: string;
};

const initialValues: SettingsForm = {
  search: "",
  enabled: false,
  mode: "simple",
  category: "",
  tags: [],
  notes: "",
};

export function SettingsPage() {
  const form = useFormSaver<SettingsForm>({
    storageKey: "settings-form",
    initialValues,
    saveEvent: 'change',
    autosaveIntervalSeconds: 30,
    urlHash: true,
  });

  return (
    <form>
      <input {...form.bind.text("search")} />
      <label>
        <input type="checkbox" {...form.bind.checkbox("enabled")} />
        Enabled
      </label>
      <textarea {...form.bind.textarea("notes")} />
    </form>
  );
}
```

See [`react/README.md`](./react/README.md) for the React package API draft.

Controlled text binders and DOM scopes save on blur/change by default, with a 30-second focused-control autosave fallback. Set `saveEvent: 'input'` to opt into save-while-typing behavior.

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

## jQuery plugin

See the [jQuery installation and usage examples](./jquery/README.md) and the [release notes](./CHANGELOG.md).

## License

See [`LICENSE.txt`](./LICENSE.txt).
