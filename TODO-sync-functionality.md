# FormSaver after the first npm releases

Keep React 0.2.0 and jQuery 1.2.1 feature-frozen. Start this work after the first releases. [Compare current behavior](./FEATURE-COMPARISON.md) before changing either API. Keep jQuery small and ES5-compatible. Share test cases where behavior overlaps.

## Agreed work

- [ ] **React — URL-only persistence.** Add the equivalent of jQuery `noUseStorage: 1` to `useFormSaver`, `useFormSaverDom` and `FormSaverScope`. Proposed spelling is `storage: false` with URL sync enabled. Decide whether `storageKey` can be omitted in this mode and how to handle both destinations being off. Avoid local and session storage reads, writes, deletes and unload markers. Test restoration from links, clearing, blocked storage and map prefixes. Define when a pending edit reaches the URL before a reload. There is no storage fallback.
- [ ] **React — incomplete links.** Add a required-field check like jQuery `keyField`. Proposed spelling is `urlHash: { keyField: 'country' }`. With both sources enabled, accept the form hash only if that field has a nonempty value. Otherwise restore the stored draft as a whole. For `#city=Paris` and stored Germany/Berlin, restore Germany/Berlin. For `#country=France`, do not borrow Berlin. Test missing and empty values, the valid string `0`, the map prefix, stale hashes on F5 and a fresh navigation. Decide how to handle missing storage and URL-only mode. Keep current behavior when no field is configured.
- [ ] **jQuery — optional focused-field autosave.** A positive `autosaveIntervalSeconds` starts a per-form timer on the first unsaved text edit. Continued typing must not postpone it. Save only dirty values. Cancel pending work on ordinary save and unload. Omitted, `undefined`, `null`, `false` and `0` all disable periodic saving. Keep `change` and the existing 99 ms delay by default. Test two forms, continuous typing, blur, unload and all storage modes. Avoid an idle interval or a new dependency.

## Ideas awaiting a decision

- **jQuery input mode.** Consider `saveEvent: 'input'` as explicit opt-in with configurable `debounceMs`. Recommend a delay above 99 ms, for example 300 ms, to coalesce typing. The existing `change` behavior remains the default. Measure storage and history writes as well as script size.
- **jQuery compact URL arrays.** Review the example below before implementation. Preserve existing JSON links, storage and default output. Only transform known multi-selects. Decide how to distinguish old JSON from compact data, handle repeated parameters and represent an empty selection versus an empty string. Older readers cannot generally read compact links.
- **React disabled state.** Prefer deriving `disabled` from the controlling values. Revisit persistence only for a concrete DOM use case.
- **React partial reset.** Consider a scoped reset API only if separate scopes and controlled state prove insufficient. The jQuery `.reset-fields` and `.no-reset` conventions are undecided.

### Compact array example for review

This ES5 example converts one known jQuery parameter, `tags[]`, in an existing hash. It leaves the map slot and other parameters intact. It returns a string without writing browser history. It deliberately leaves malformed data, empty arrays and empty items in their original format.

```js
function compactTags(hash, keep1stHash) {
    if (hash.charAt(0) !== '#') {
        return hash;
    }
    var parts = hash.slice(1).split('&');
    for (var i = keep1stHash ? 1 : 0; i < parts.length; ++i) {
        var separator = parts[i].indexOf('=');
        if (separator < 1) {
            continue;
        }
        var name = parts[i].slice(0, separator);
        var items;
        try {
            if (decodeURIComponent(name) !== 'tags[]') {
                continue;
            }
            items = JSON.parse(decodeURIComponent(parts[i].slice(separator + 1)));
        } catch (err) {
            continue;
        }
        if (Array.isArray(items) && items.length && items.every(function (item) {
            return typeof item === 'string' && item.length > 0;
        })) {
            parts[i] = name + '=' + items.map(encodeURIComponent).join(',');
        }
    }
    return '#' + parts.join('&');
}
```

```js
var hash = '#50,30,12z&tags[]=%5B%22a%2Cb%22%2C%22C%2B%2B%22%5D&sort=name';
compactTags(hash, true);
// #50,30,12z&tags[]=a%2Cb,C%2B%2B&sort=name
```

Encode each item before joining it. A reader must split on literal commas **before** decoding individual items. Decoding first would turn `a,b` into two selections. This proposal preserves jQuery's existing encoding for spaces and plus signs.

## React API review

Keep the current API for the first release. Check real consumers before deprecating options.

| Option | Current purpose | Decision to revisit |
| --- | --- | --- |
| `version` | Optional metadata for application migrations via `mapAfterLoad`. It never rejects an old draft on its own. | A candidate for removal if unused. Preserve reads of older envelopes and document any type changes. |
| `urlHash.restore: false` | Read storage while exporting current values to a link. Useful when a link is meant for a separate viewer. | A candidate for removal if no one needs one-way sync. Check callers that must ignore an incoming link. |
| `enabled` | Gate automatic restore and save until the intended user or record is known. | Keep under review. Re-enabling can trigger restoration. Test record changes and unsaved edits before changing semantics. |

## Scope and verification

- Leave Typeahead and utilmind commons integration in jQuery. Do not add jQuery version metadata, `onSave` or `onError` in this plan. Other differences in the comparison are not automatic feature requests.
- Keep existing defaults and saved formats unless a change is approved. Test old links, values and both map initialization orders. Check React SSR and both controlled and DOM paths.
- For jQuery changes, compare minified, gzip and Brotli sizes and exercise both scripts on jQuery 1.7, 1.12.4, 2.2.4, 3.7.1 and the locked version.
- Update the comparison, package documentation, changelog and this checklist with each implemented change.
