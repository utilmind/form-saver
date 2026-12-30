# FormSaver roadmap

All 15 agreed synchronization and form-clearing tasks are complete. See the [feature comparison](./FEATURE-COMPARISON.md) for current behavior and the [changelog](./CHANGELOG.md) for migration notes.

## Planned improvements

No new API changes are scheduled. The ideas below need a concrete use case and a decision before implementation.

## Ideas under consideration

- **jQuery disabled-state notifications.** The adapter currently updates Font Awesome eye icons when restoring `.save-disabled-state` controls. Consider an event so applications can update their own UI. Decide how existing icon users would migrate.
- **jQuery field restoration.** Check whether an application needs to take over assigning a restored value. Try the existing per-field `.data('load', fn)` transform, jQuery `valHooks` and the form's `restore` event before adding another hook.

## Intentionally different behavior

- Vanilla Lite handles browser storage only. Use Vanilla Full for [URL synchronization](./vanilla/README.md#url-synchronization-full).
- Controlled React uses typed `resetValues(nextValues)`. Vanilla, React DOM and jQuery distinguish clearing fields from restoring HTML defaults.
- Keep Twitter Typeahead, custom value hooks and [partial reset buttons](./jquery/README.md#partial-resets-and-exclusions) in jQuery. Full-form methods ignore `data-def`. Partial jQuery resets still support it.
- Keep the jQuery adapter small. There are no plans to add draft versioning, `onSave` or `onError`.

## Deferred features

- **jQuery transformations.** Revisit `mapBeforeSave` when a real application needs to transform outgoing values.
- **React disabled state.** Derive `disabled` from React state. Revisit persistence if a DOM form needs to save it independently.
- **React partial reset.** Try separate DOM scopes or controlled state first. Reconsider a scoped API if neither covers the use case.

### Existing options to retain

- Vanilla Full and React support `urlHash.restore: false` for one-way output. Keep the default two-way behavior for shareable links.
- React's `enabled` can delay automatic restoration and saving until a record is known. Re-enabling can trigger restoration. Check real consumers and test record switches and unsaved edits before changing this behavior.

## Completed milestones

- **[Shared core and URL format](./CHANGELOG.md#shared-behavior-in-vanilla-full-010-react-040-and-jquery-300)** — Vanilla 0.1.0, React 0.4.0 and jQuery 3.0.0 aligned storage options, field exclusions, save timing and URL handling. Full supports the same partial links, map prefixes, checkbox and radio values, and comma-separated arrays as React and jQuery. All three URL implementations support link-only persistence, required parameters and partial links. Vanilla Full and React can build a complete URL. jQuery can preview the form parameters for an application to add to a link.
- **Form clearing and reset** — [Vanilla 0.2.0](./CHANGELOG.md#form-saver-vanilla-020--2026-12-29), [React DOM 0.5.0](./CHANGELOG.md#form-saver-react-050--2026-12-29) and [jQuery 3.1.0](./CHANGELOG.md#form-saver-jquery-310--2026-12-29) support `clearValues()` and `resetValues()`. On form roots, canceling the reset event also cancels the save.

## Verification

Keep existing defaults and saved formats unless a change is approved. Check old links, both map initialization orders, blocked storage, React SSR and both hooks. Test both jQuery scripts on 1.7, 1.12.4, 2.2.4, 3.7.1 and the locked version. Compare minified, gzip and Brotli sizes. Follow the [project checks](./AGENTS.md#local-checks-and-packaging) and update this roadmap, the comparison, package documentation and changelog together.
