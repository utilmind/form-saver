# FormSaver baseline before Vanilla

Run `npm ci` with Node.js 24, then `npm run benchmark` at the repository root. The command builds all libraries, reports sizes and runs the browser scenarios. It uses an installed Chrome by default. Set `BENCH_CHANNEL=msedge` to use installed Edge. Playwright Core uses an isolated browser context and intercepts page requests locally.

Reference revision `4514652` on Windows with an Intel Core i9-11900H, Node 24.18.0, headless Chrome 159.0.8154.113, jQuery 3.8.0 and production React 18.3.1. Repeat on the same machine and browser with other workloads idle before drawing conclusions from small differences. These observations are a starting point for comparison, with no pass/fail thresholds.

## JavaScript size in bytes

| Package | Minified | gzip level 9 | Brotli |
| --- | ---: | ---: | ---: |
| form-saver-jquery 2.0.0 | 8,101 | 3,510 | 3,154 |
| form-saver-react 0.3.0 | 23,277 | 8,196 | 7,420 |

The plugin uses its shipped minified script. React uses a Vite bundle of all public exports targeting ES2019. Applications importing a subset may ship less code. Both measurements exclude peer dependencies, source maps and declarations.

## Browser timings in milliseconds

Each cell shows **mount and restore / one edit and save**. DOM uses `useFormSaverDom`. Controlled uses `useFormSaver` with `bind.text` for each input.

| Destination | Text inputs | jQuery | React DOM | React controlled |
| --- | ---: | ---: | ---: | ---: |
| localStorage | 10 | 1.8 / 0.160 | 2.9 / 0.055 | 2.5 / 0.170 |
| localStorage | 100 | 5.7 / 0.650 | 6.6 / 0.235 | 5.7 / 0.275 |
| localStorage | 500 | 30.9 / 2.895 | 30.8 / 1.135 | 28.1 / 1.295 |
| localStorage + URL | 10 | 1.9 / 0.245 | 2.4 / 0.250 | 1.5 / 0.260 |
| localStorage + URL | 100 | 4.9 / 1.045 | 6.2 / 0.985 | 4.5 / 0.795 |
| localStorage + URL | 500 | 34.2 / 5.530 | 34.5 / 4.905 | 24.4 / 3.855 |

- Each scenario reports the median of 15 fresh documents, rotating implementation order. The benchmark seeds a complete local draft in the implementation's own format and starts with an empty hash in both modes.
- Mount starts before creating the form and ends when jQuery initialization returns or React commits a restored timestamp. It includes HTML construction or React rendering. Script loading and draft preparation are outside the timer.
- Each document warms up with 10 edits, then times a batch of 20 changes to the first focused field and divides by 20. Synthetic bubbling input events with `saveEvent: 'input'`, `debounceMs: 0` and `autosaveMs: 0` exercise immediate persistence on every edit. Normal defaults coalesce edits.
- The harness checks all restored fields, saved values and the edited URL parameter or absence of a hash outside the timed sections. It measures synchronous work through event dispatch. Browser paint, deferred React work and physical disk flushes can happen later.

For a future shared controller, compare the storage-only and URL cases separately. URL synchronization adds considerable work on large forms. Profile serialization and history updates separately before choosing an optimization.

## Shared core extraction

The same Chrome setup after moving the framework-independent modules to `core/` produced 23,273 minified bytes, 8,176 gzip bytes and 7,374 Brotli bytes for React. jQuery sizes stayed unchanged. All 12 existing implementation modules retained the same compiled statements after excluding imports and the export barrel.

Median milliseconds per edit with the same workload, in order of 10, 100 and 500 fields:

| Destination | jQuery | React DOM | React controlled |
| --- | ---: | ---: | ---: |
| localStorage | 0.100 / 0.620 / 2.870 | 0.040 / 0.170 / 1.220 | 0.110 / 0.265 / 1.340 |
| localStorage + URL | 0.365 / 1.225 / 5.305 | 0.375 / 1.025 / 4.545 | 0.360 / 0.835 / 3.685 |

The unchanged jQuery control also varied between runs, particularly with the URL enabled on small forms. Treat these readings as a regression check. They do not establish a speedup.

## Vanilla Lite

The standalone browser build is 5,296 bytes minified, 2,193 bytes with gzip level 9 and 1,958 bytes with Brotli. It includes the full Lite runtime and its license banner. The shared control filter and scoped reset increased the React bundle from 8,176 to 8,191 gzip bytes. The jQuery bundle remains at 3,510 gzip bytes.

The table shows **mount and restore / one edit and save** in milliseconds from the same Chrome run. Only localStorage is enabled. Lite does not handle URLs and is omitted from URL scenarios.

| Text inputs | Vanilla Lite | jQuery | React DOM | React controlled |
| --- | ---: | ---: | ---: | ---: |
| 10 | 0.4 / 0.040 | 2.2 / 0.160 | 3.1 / 0.080 | 2.7 / 0.170 |
| 100 | 0.9 / 0.110 | 5.7 / 0.745 | 7.6 / 0.255 | 6.7 / 0.330 |
| 500 | 2.5 / 0.710 | 37.3 / 3.620 | 32.7 / 1.510 | 32.1 / 1.555 |

Lite and jQuery use the same generated HTML. Lite delegates events to the container. React renders the input tree. This workload covers text fields and immediate saves, so timings include each integration's own work. The results do not predict the cost of rendering a real application or handling third-party widgets.

## Vanilla Full

The same browser workload now includes Full in both scenarios and Lite in the storage-only scenario. Each Vanilla run loads its own standalone browser script. The shared controller and the separate destinations bring Lite to 5,600 minified bytes, 2,364 gzip bytes and 2,113 Brotli bytes. Full uses 12,156 minified bytes, 4,718 gzip bytes and 4,273 Brotli bytes. Both figures include the license banner.

Median **mount and restore / one edit and save** in milliseconds from the same run:

| Destination | Inputs | Full | Lite | jQuery | React DOM | React controlled |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| localStorage | 10 | 0.4 / 0.045 | 0.5 / 0.045 | 2.7 / 0.190 | 3.6 / 0.075 | 3.2 / 0.175 |
| localStorage | 100 | 1.1 / 0.160 | 1.1 / 0.130 | 6.7 / 0.800 | 8.0 / 0.270 | 7.4 / 0.380 |
| localStorage | 500 | 2.4 / 0.655 | 2.4 / 0.690 | 33.2 / 3.530 | 31.4 / 1.340 | 30.4 / 1.440 |
| localStorage + URL | 10 | 0.7 / 0.245 | — | 2.4 / 0.340 | 3.2 / 0.360 | 2.4 / 0.340 |
| localStorage + URL | 100 | 2.2 / 1.060 | — | 6.5 / 1.405 | 8.9 / 1.305 | 6.9 / 1.105 |
| localStorage + URL | 500 | 7.7 / 4.450 | — | 35.6 / 6.270 | 35.5 / 5.590 | 26.3 / 3.870 |

For 500 fields, enabling URL updates increased the cost of a Full edit from 0.655 to 4.450 ms. With live input synchronization on large forms, use a debounce if the application can tolerate a short delay.

## React DOM on the Vanilla controller

Compared with commit `8e84710` on the same machine. Sizes in bytes use the project build scripts and exclude React peer dependencies.

| Build | Minified before / after | gzip before / after | Brotli before / after |
| --- | ---: | ---: | ---: |
| React package | 23,323 / 24,565 | 8,191 / 8,741 | 7,384 / 7,899 |
| Vanilla Lite | 5,600 / 5,980 | 2,364 / 2,525 | 2,113 / 2,259 |
| Vanilla Full | 12,156 / 12,539 | 4,718 / 4,862 | 4,273 / 4,411 |

The shared controller adds an adapter boundary for persistence, teardown and unload handling. React retains its shared-key coordination and callback semantics. Both React modes reuse the draft read for change detection when merging a write.

Separate full benchmark runs showed substantial variation even for unchanged jQuery. For a closer comparison, a local variant of the same benchmark alternated the two React DOM builds in one Chrome 159 session, with 15 samples per build and form size. Median **mount and restore / one edit and save** in ms, with immediate input saves. The final URL-only unload adjustment is outside this workload.

| Destination | Inputs | Before | Shared controller |
| --- | ---: | ---: | ---: |
| localStorage | 10 | 2.5 / 0.055 | 2.4 / 0.055 |
| localStorage | 100 | 6.2 / 0.150 | 6.4 / 0.150 |
| localStorage | 500 | 28.0 / 1.135 | 28.8 / 1.055 |
| localStorage + URL | 10 | 2.9 / 0.290 | 2.6 / 0.305 |
| localStorage + URL | 100 | 9.1 / 1.330 | 9.2 / 1.190 |
| localStorage + URL | 500 | 55.8 / 8.635 | 47.3 / 8.325 |

Edit times were similar for small forms and lower for both 500-field cases in this run. Mount times moved in both directions. Treat small timing differences as noise until replicated.

## jQuery TypeScript adapter

The baseline is `fe9b99d`. The plugin still ships as a standalone ES5 script with jQuery external. The adapter bundles shared DOM filters, timing, storage access and hash helpers. It retains its own flat drafts, reload markers, value hooks and direct event bindings. Sizes exclude declarations and jQuery.

| Build | Minified before / after | gzip before / after | Brotli before / after |
| --- | ---: | ---: | ---: |
| jQuery | 8,101 / 10,429 | 3,510 / 4,310 | 3,154 / 3,871 |
| React | 24,565 / 24,781 | 8,741 / 8,814 | 7,899 / 7,997 |
| Vanilla Lite | 5,980 / 6,186 | 2,525 / 2,598 | 2,259 / 2,329 |
| Vanilla Full | 12,539 / 12,749 | 4,862 / 4,947 | 4,411 / 4,482 |

For the four-version matrix, set `JQUERY_DIR` to a local directory containing trusted jQuery browser scripts named `1.7.js`, `1.12.4.js`, `2.2.4.js` and `3.7.1.js`. Run `npm run test:jquery:matrix` for both plugin files and URL interoperability, then `npm run benchmark` for 10, 100 and 500 fields. Unset the variable to restore the normal benchmark across all adapters.

Separate runs varied enough to reverse the apparent result for 500 inputs with URL updates. The table uses a local paired variant of the benchmark in Chrome 159, alternating builds in the same session with nine samples per build and version. The jQuery 1.7 pair was repeated after adjusting its restore order. Each cell shows median **mount and restore / one edit and save** in ms for 500 text fields.

| jQuery | Storage before | Storage after | Storage + URL before | Storage + URL after |
| --- | ---: | ---: | ---: | ---: |
| 1.7 | 31.7 / 2.060 | 28.2 / 0.550 | 34.2 / 5.915 | 32.8 / 4.295 |
| 1.12.4 | 31.2 / 2.710 | 26.9 / 0.565 | 48.8 / 6.855 | 37.0 / 5.765 |
| 2.2.4 | 30.8 / 2.400 | 26.0 / 0.550 | 34.7 / 6.080 | 28.9 / 4.580 |
| 3.7.1 | 31.9 / 3.075 | 26.5 / 0.545 | 39.3 / 7.175 | 30.8 / 4.995 |

Automatic storage-only saves skip URL encoding. Direct calls can still return the generated hash. The measurements cover immediate saves on text input and exclude third-party widget costs.
