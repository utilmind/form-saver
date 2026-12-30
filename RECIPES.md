# FormSaver recipes

Pick a task and try the example on a fresh page. Serve HTML over HTTP or HTTPS so browser storage has a stable origin. Each HTML example includes its own scripts. For React, run `npm install form-saver-react@0.5.0` in a React 18+ project and put each component in its own `.tsx` file.

| I want to… | Example |
| --- | --- |
| Recover a draft after a reload | [Vanilla Lite](#save-a-draft-while-typing) |
| Share filters without browser storage | [Vanilla Full](#share-filters-in-the-url-only) |
| Change the city without losing other settings | [Vanilla Full with map-track-pos](#share-a-map-and-only-some-fields) |
| Keep a controlled draft in one tab | [React and Next.js](#keep-a-react-draft-in-one-tab) |
| Clear a form or restore its defaults | [React DOM](#clear-fields-or-restore-defaults) |
| Remember fields on an existing WordPress page | [jQuery](#add-autosave-to-an-existing-jquery-form) |
| Save a suggestion as soon as it is selected | [jQuery and Twitter Typeahead](#save-a-twitter-typeahead-selection) |

Use a distinct `storageKey` for each independent draft. Keep secrets out of browser storage and shared links. In DOM examples, put `.no-save` on a field or a whole container to exclude it. In controlled React, keep sensitive values outside the state managed by FormSaver.

## Save a draft while typing

[Vanilla Lite demo](https://form-saver.utilmind.com/vanilla/lite/) · [API](./vanilla/README.md)

Use Lite for a draft that should survive closing and reopening the browser on the same device. It leaves the address bar alone.

```html
<form id="draft">
    <label>Notes <textarea name="notes"></textarea></label>
    <label>Temporary reminder <input name="reminder" class="no-save"></label>
</form>

<script src="https://cdn.jsdelivr.net/npm/form-saver-vanilla@0.2.0/dist/form-saver.lite.min.js"></script>
<script>
    FormSaver.init('#draft', {
        storageKey: 'article-draft',
        saveEvent: 'input',
        debounceMs: 300
    });
</script>
```

Type in both fields, pause for 300 ms and open the same URL in a new tab. Only the notes should return. To save on committed changes instead, omit `saveEvent` and `debounceMs`. The defaults are `'change'` and 99 ms.

## Share filters in the URL only

[Vanilla Full demo](https://form-saver.utilmind.com/vanilla/) · [URL options](./vanilla/README.md#url-synchronization-full)

This filter form uses the URL as its only persistence mechanism. Anyone with the link can read the values.

```html
<form id="filters">
    <label>City <input name="city" value="Paris"></label>
    <label><input type="checkbox" name="open"> Open now</label>
</form>

<script src="https://cdn.jsdelivr.net/npm/form-saver-vanilla@0.2.0/dist/form-saver.min.js"></script>
<script>
    FormSaver.init('#filters', {
        storage: false,
        urlHash: { writeEmpty: true },
        saveEvent: 'input',
        debounceMs: 0
    });
</script>
```

Enter `New York` and check **Open now**. Copy the URL ending in `#city=New+York&open=1` into a private window. Now clear the city and uncheck the box. The new link ends in `#city=&open=0`, so reopening it leaves the city blank even though the HTML specifies Paris.

Immediate writes make the link ready to copy while typing. On a large form, consider a debounce and call `saveForm()` on the returned instance before copying the URL programmatically.

## Share a map and only some fields

[Live map demo](https://map-track-pos.utilmind.com/?engine=maplibre) · [map-track-pos](https://github.com/utilmind/map-track-pos)

In the live demo, turn on **Show #hash** and **Include filters to #hash**. Move the map, then change a filter. The map owns the first segment of the hash. FormSaver owns the parameters after it.

The example below works without loading a map. It uses fixed coordinates to show how a city preset can update just two fields in a poster editor.

```html
<form id="poster">
    <label>City <input name="city"></label>
    <label>Country <input name="country"></label>
    <label>Font <input name="font" value="Arial"></label>
</form>
<a id="paris">Use Paris</a>

<script src="https://cdn.jsdelivr.net/npm/form-saver-vanilla@0.2.0/dist/form-saver.min.js"></script>
<script>
    const urlHash = { keepPrefix: true, keyField: 'city' };
    FormSaver.init('#poster', { storageKey: 'poster-settings', urlHash });

    const preset = new URL(location.href);
    preset.hash = '48.86,2.35,12z';
    document.querySelector('#paris').href = FormSaver.createFormUrl(
        preset.href,
        { city: 'Paris', country: 'France' },
        urlHash
    );
</script>
```

Change the font to Georgia, leave the field and click **Use Paris**. The link ends in `#48.86,2.35,12z&city=Paris&country=France`. The font stays Georgia. A recipient with a different font keeps theirs.

- `createFormUrl` builds a link without changing the current page or draft. Pass the instance's `getValues()` to include all managed fields.
- By default, a missing field keeps its value. To clear the font explicitly, include `font: ''` in the preset. Automatic writes include empty text when `writeEmpty: true`.
- `keyField` requires a nonempty city before accepting the link. If it is missing, startup falls back to the saved draft and same-page navigation leaves current edits alone. Omit this option if country-only links should also work.
- `keepPrefix` reserves the first segment even before a map sets coordinates. A link can start with `#&city=Paris`.

## Keep a React draft in one tab

[React demo](https://form-saver.utilmind.com/react/) · [React API](./react/README.md)

Use this Client Component in the Next.js App Router or a regular React app. The text and checkbox are controlled by React. FormSaver saves them in `sessionStorage`.

```tsx
'use client'

import { useFormSaver } from 'form-saver-react'

const initialValues = { notes: '', showPreview: false }

export default function Editor() {
    const draft = useFormSaver({
        storageKey: 'editor-draft',
        storage: 'session',
        initialValues,
        saveEvent: 'input',
        debounceMs: 300
    })

    return (
        <section>
            <label>Notes <textarea {...draft.bind.textarea('notes')} /></label>
            <label>
                <input type="checkbox" {...draft.bind.checkbox('showPreview')} />
                Preview
            </label>
            {draft.values.showPreview && <p>{draft.values.notes}</p>}
        </section>
    )
}
```

Enable the preview and type. React updates the preview immediately. After a short pause, reload the tab to restore both values. For a draft that survives a new browser session, switch to `storage: 'local'`.

## Clear fields or restore defaults

Use `useFormSaverDom` when native controls already have names and React supplies only their defaults.

```tsx
'use client'

import { useFormSaverDom } from 'form-saver-react'

export default function Destination() {
    const saver = useFormSaverDom<HTMLFormElement>({ storageKey: 'destination' })

    return (
        <form ref={saver.ref}>
            <label>City <input name="city" defaultValue="Paris" /></label>
            <button type="button" onClick={() => saver.clearValues()}>Clear</button>
            <button type="button" onClick={() => saver.resetValues()}>Reset</button>
        </form>
    )
}
```

Enter Berlin. **Clear** saves an empty city. **Reset** saves Paris. Reload after each action to see the difference. To delete the stored draft while leaving the visible form alone, call `saver.clearStoredValues()`.

## Add autosave to an existing jQuery form

[jQuery demo](https://form-saver.utilmind.com/jquery/) · [jQuery API](./jquery/README.md)

On WordPress, use the site's existing jQuery and load FormSaver after it. Omit the first script below if jQuery is already present. The callback gives you a local `$` even in no-conflict mode.

```html
<form id="listing">
    <label>Title <input name="title" value="Untitled"></label>
    <button type="button" id="clear">Clear</button>
    <button type="button" id="reset">Reset</button>
</form>

<script src="https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/form-saver-jquery@3.1.0/form-saver.js"></script>
<script>
    jQuery(function ($) {
        var form = $('#listing').initFormSaver({ storageKey: 'listing-draft' });

        form.on('reset', function (event) {
            var detail = event.originalEvent && event.originalEvent.detail;
            if (detail && detail.action === 'clear' && !window.confirm('Clear the listing?')) {
                event.preventDefault();
            }
        });

        $('#clear').on('click', function () {
            form.clearValues();
        });
        $('#reset').on('click', function () {
            form.resetValues();
        });
    });
</script>
```

Edit the title and leave the field. Cancel **Clear** to keep the title and cancel that save. Confirm **Clear** to empty it. **Reset** restores Untitled without a prompt. Both methods fire a cancelable `reset` event. A native reset may have no FormSaver action, so check for `detail` first.

## Save a Twitter Typeahead selection

Initialize Typeahead before FormSaver so the plugin can restore the displayed value. A suggestion can be selected while the input still has focus. Trigger `change` on selection or autocomplete to start the save timer without waiting for the field to lose focus.

```html
<form id="travel">
    <label for="city">City</label>
    <input id="city" name="city">
</form>

<script src="https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/typeahead.js@0.11.1/dist/typeahead.jquery.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/form-saver-jquery@3.1.0/form-saver.js"></script>
<script>
    jQuery(function ($) {
        var cities = ['Paris', 'Prague', 'Rome'];
        $('#city').typeahead({ hint: false }, {
            name: 'cities',
            source: function (query, suggest) {
                var prefix = query.toLowerCase();
                suggest(cities.filter(function (city) {
                    return city.toLowerCase().indexOf(prefix) === 0;
                }));
            }
        }).on('typeahead:select typeahead:autocomplete', function () {
            $(this).trigger('change');
        });

        $('#travel').initFormSaver({ storageKey: 'travel-city' });
    });
</script>
```

Type `Pr`, select Prague and reload. The input should display Prague. Try the [styled Typeahead demo](https://form-saver.utilmind.com/jquery/) to see the same behavior with clear and reset controls.
