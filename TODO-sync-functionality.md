# FormSaver after the first npm releases

The completed items below include changes since React 0.3.0 and jQuery 2.0.0. [Compare current behavior](./FEATURE-COMPARISON.md) before changing either API. Keep jQuery small. The TypeScript adapter now shares core helpers and timers with Vanilla. Keep the object-based plugin API, Typeahead integration and ES5 browser builds. Share test cases where behavior overlaps.

## Agreed work

- [x] **React — URL-only persistence.** All three APIs support [`storage: false, urlHash: true`](./react/README.md#url-only-mode) without a key. With both destinations off, values stay in memory. Tests cover blocked storage, link restoration, map prefixes, clearing and pending edits on unload.
- [x] **React — incomplete links.** [`urlHash.keyField`](./react/README.md#required-link-parameter) requires a nonempty parameter. Incomplete links fall back to the whole draft or to form defaults, including in URL-only mode. Tests cover missing, empty and zero values, map prefixes, reload and navigation.
- [x] **jQuery — focused-field autosave.** [`autosaveMs`](./jquery/README.md#saving-long-edits) defaults to 30000 ms in both packages. Set `0` to disable. The first unsaved edit in a focused input or textarea starts a per-form timer. This includes `range` and `color`. Tests cover continuous typing, independent forms, blur, manual saves, unload and all storage modes.
- [x] **jQuery input mode.** [Saving while typing](./jquery/README.md#saving-while-typing) supports `saveEvent: 'input'` with configurable `debounceMs`. Defaults remain `'change'` and 99 ms for storage. Tests count storage and history writes.
- [x] **Checkbox and radio links.** Use one rule for single checkboxes across adapters. Preserve literal values in checkbox groups and distinguish cleared radios from the string `null`.
- [x] **Shared URL format.** [React and jQuery links](./README.md#sharing-links-between-react-and-jquery) use form encoding and compact arrays. All three URL adapters write comma-separated lists and read repeated names, compact lists and mixed links. The new URL format supersedes legacy jQuery JSON links. The root test suite checks both directions against built packages. jQuery URL-only tests cover named `keyField` checks with and without a storage key.
- [x] **jQuery browser support.** Use native storage independently of global aliases. Test blocked access, quota errors, reset and cleanup. Require `URLSearchParams` or an application-provided polyfill.
- [x] **React metadata and storage failures.** Removed `version` while keeping old drafts readable. Tested blocked storage and quota failures in controlled and DOM forms.
- [x] **Shared options.** Align storage, opt-in URL sync, `urlHash.keepPrefix`, `restoreOnInit` and DOM password settings. Remove jQuery startup deletion and per-field storage writes. Require explicit draft keys and drop positional flags.
- [x] **Partial links.** Merge into drafts on mount and live values on hash changes. Use `resetMissing` to reset omitted fields and `writeEmpty` to emit clears and default checkboxes independently. Both default to false.
- [x] **React links.** Build full or partial links without writing storage or navigating.
- [x] **Exclusions.** Honor `.no-save` on individual controls and containers in both packages.
- [x] **Save delay.** Default to 99 ms in both packages.
- [x] **React method names.** Both hooks expose `saveForm()`. DOM mode also exposes `loadForm()`.

## Planned for the release after the upcoming Vanilla launch

- [ ] **Form clearing.** Add `clearValues()` for Vanilla, React and jQuery. Keep `resetValues()` for restoring defaults and `clearStoredValues()` for deleting drafts. Compare with the jQuery `resetForm()` plugin, including its reset and clear modes, before choosing the final API. Specify behavior for checkbox and radio groups, selects, excluded fields, Typeahead, notifications, storage and URL updates. Decide separately whether to support `data-def`. Test forms with nonempty defaults so resetting and clearing stay distinct.

## Ideas awaiting a decision

- **jQuery transformations.** Defer `mapBeforeSave` until a concrete use case justifies it.

- **React disabled state.** Prefer deriving `disabled` from the controlling values. Revisit persistence only for a concrete DOM use case.
- **React partial reset.** Consider a scoped reset API only if separate scopes and controlled state prove insufficient. The jQuery `.reset-fields` and `.no-reset` conventions are undecided.

- **jQuery events (low priority).** Consider hooks for assigning a restored value and for notifying the application of disabled-state changes so the app can handle icon updates.

## React API review

Keep the current API for React 0.4.0. Check real consumers before deprecating options.

| Option | Current purpose | Decision to revisit |
| --- | --- | --- |
| `urlHash.restore: false` | Write the hash while ignoring incoming values. | Keep for compatibility. Use the default two-way behavior for shareable links. Both hooks share option handling and regression tests. |
| `enabled` | Gate automatic restore and save until the intended user or record is known. | Keep under review. Re-enabling can trigger restoration. Test record changes and unsaved edits before changing semantics. |

## Scope and verification

- Keep optional Typeahead and `resetForm()` support in jQuery. Use native JSON parsing independently of utilmind commons. Do not add jQuery version metadata, `onSave` or `onError` in this plan. Other differences in the comparison are not automatic feature requests.
- Keep existing defaults and saved formats unless a change is approved. Test old links, values and both map initialization orders. Check React SSR and both controlled and DOM paths.
- For jQuery changes, compare minified, gzip and Brotli sizes and exercise both scripts on jQuery 1.7, 1.12.4, 2.2.4, 3.7.1 and the locked version.
- Update the comparison, package documentation, changelog and this checklist with each implemented change.
