/*
 * FormSaver 2.0.0, jQuery plugin for saving unsubmitted form content into the browser's localStorage.
 * (c) 2008-2026 https://github.com/utilmind/form-saver/
 */

/*
    ------------------------------------
    Usage example:
        $myForm.on('restore', (e, storedDataTimestamp) => { // hook 'restore' before it will be triggered (immediately in the initFormSaver()).
                if ((5 < ((Date.now() - storedDataTimestamp) / 1000)) // if stored more than 5 seconds ago. (But remember, that it saves all values to store every time when you refresh or close the page.)
                        && window.alertify) {
                    // display toaster alert
                    alertify.success('Form content has been restored. If you would like to start filling everything from scratch, please click “Reset form” link above&nbsp;the&nbsp;form.', 10);
                }

            }).on('reset', e => {
                if (window.alertify) {
                    alertify.dismissAll(); // dismiss all toaster messages
                }

            }).initFormSaver({
                // Options. See the list of valid options below, in description of the initFormSaver()
            });

    HINT: If you would like to hook the value loaded in storage, specify the handler (function) in the data('load')

            Example: $field.data('load', function(storedValue) { return storedValue.toUpperCase(); });

            Example 2 (from some real project):
                $checkExactAddress.data('load', function(storedVal, urlParam) {
                    return (urlParam = getUrlParam('exact-address')) // We expect 'y' or 'n', if specified.
                                ? urlParam.toUpperCase()
                                : storedVal;
                });

    Known issues:
        1. (* This issue not related to the formSaver functionality, just a note to workaround.)
            When the input value is set up programmatically (e.g. when input restored by the formSaver), it is
            NOT VALIDATED using "maxlength" and "minlength" properties and can be submitted as-is w/o validation.

            Because the programmatically specified value is considered as correct a priori. "maxlength" and "minlength" require real user interaction.
            The workaround is to always use "pattern" property in addition to "maxlength" and/or "minlength".
            Example of properly set attributes:
                required pattern="^[A-Z][A-Z]?[0-9]{6,14}$" minlength="7" maxlength="16" /> -- require 1 or 2 uppercase alphanumeric characters, then the rest are from 6 to 14 digits.

            See also https://stackoverflow.com/questions/66896018/html-input-checkvalidity-always-returns-true-even-with-minlength-violations,
            which refers to https://stackoverflow.com/questions/10281962/is-there-a-minlength-validation-attribute-in-html/10294291#10294291

*/
(function(window, $, undefined) { // 'use strict';

    /* If you would like to remove items with some specific prefix (storagePrefix) ONE BY ONE, use following:

            Object.keys(localStorage).forEach(function(item) {
                if (item.slice(0, prefixLen) === storagePrefix) {
                    localStorage.removeItem(item);
                }
            });
     */

        // @config
    var defStorageKey = 'form',

        saveTimerDataKey = 'fsTimer', // unique for each form. This is not storage key. This is jQuery.data() key.
        autosaveTimerDataKey = 'fsTimerAuto',
        defaultDebounceMs = 99, // default debounce time in milliseconds

        STR_STATUS_IS_LOADING = 'isLoadingStorage',
        classNoSave = '.no-save, .no-save *', // Ignore a control (with .no-save class) or a whole subtree (controls inside of the <tag class="no-save"> ... </tag>).
                                 // And it's serve butter than "readonly" attribute. Sometimes we still want to save/restore even "readonly" fields.
        classNoReset = '.no-reset', // However if we reset entire form with native .reset() method, we can't exclude certain fields marked with .no-reset class.

        // AK: maybe worth to additionally check whether type is not "button", "reset", "submit"?
        serveControls = 'input[name]:not([type="password"]):not([type="file"]):not([type="image"]):not([type="hidden"]):not([readonly]),textarea[name]:not([readonly]),select[name]', // also :not([type="button"]), but who is using <input type="button">'s nowadays?
        controlsWithPasswords = serveControls.replace(':not([type="password"])', ''),
        selectionControls = 'select, [type="checkbox"], [type="radio"]',

        typeaheadClass = 'tt-input', // twitter typeahead, which require to set value with typeahead('val', value) is natively supported here.

        // disabled state saver
        saveDisabledStateClass = 'save-disabled-state',
        saveDisabledStatePrefix = 'd-',

        fieldUnloadFocus = 'fs-unload-field', // Session marker for the last focused edit.
        fieldStoredDataTimestamp = '_fs_ts', // internal, for localStorage only. Not used in #address-line. Saves timestamp when the form content has been saved.
                                             // AK: I don't want to use *temporarily* session storage for this purpose. I can imagine situations when we really need to know when the form data was saved to the storage.

        // global function names
        nameSaveForm = 'saveForm',
        nameLoadForm = 'loadForm',
        nameClearStorageKeys = 'clearStorageKeys',
        nameRemoveStoredJsonKeys = 'removeStoredJsonKeys',
        // event triggered when the form content restored
        eventFormRestore = 'restore',

        // jQuery plugins
        initPluginFnName = 'initFormSaver',
        initUtilsFnName  = initPluginFnName + 'Utils', // bonus utilities

        ctlCheckAll = '.check-all',
        ctlResetFields = '.reset-fields', // we hooking onClick event of buttons to reset parts of the form. (ATTN! reset != clear. TODO: support .clear-fields.)
        tokenResetDataAttr = 'reset-block', // data-reset-block=".CLASSNAME" PR data-reset-block="#id". All fields in specified block will be reset.
                                            // ATTN! if you specify [#]id, it will be found in entire document. If this is [.]class, it will be found under the form.

        // @private helpers

        cancelAutosave = function($form) {
            var timer = $form.data(autosaveTimerDataKey);
            if (undefined !== timer) {
                clearTimeout(timer);
                $form.removeData(autosaveTimerDataKey);
            }
        },

        parseNum = function(v, def) {
            v = parseInt(v);
            return v >= 0
                ? v
                : def || 0;
        },

        // Ignore malformed data and JSON primitives. Only objects and arrays are usable.
        parseJson = function(value) {
            try {
                var parsed = JSON.parse(value);
                if (null !== parsed && 'object' === typeof parsed) {
                    return parsed;
                }
            }catch(err) {}
        },

        // Match URLSearchParams in React, including spaces, literal plus and punctuation.
        encodeHashComponent = function(value) {
            var params = new URLSearchParams();
            params.set('v', value);
            return params.toString().slice(2);
        },

        decodeHashComponent = function(value) {
            return new URLSearchParams('v=' + value).get('v');
        },

        getArraySeparator = function(options) {
            return options && undefined !== options.arraySeparator ? options.arraySeparator : ',';
        },

        // Group by literal name, including names that contain CSS selector characters.
        getControls = function($form, includePasswords, groups) {
            return $form.find(includePasswords ? controlsWithPasswords : serveControls).not(classNoSave).each(function() {
                var name = this.name;
                if (!groups[name]) {
                    groups[name] = [];
                }
                groups[name].push(this);
            });
        },

        isArrayGroup = function(group) {
            return group && ('select-multiple' === group[0].type
                || ('checkbox' === group[0].type && group.length > 1));
        },

        normalizeHashOptions = function(options) {
            return !options || options.storageKey || !(options.keep1stHash || options.noUseHash || options.noUseStorage)
                ? options
                : {
                    // Web Storage previously coerced keyless options to a string. Keep that key
                    // and honor the URL and storage flags without enabling storePasswords.
                    storageKey: String(options),
                    keep1stHash: options.keep1stHash,
                    noUseHash: options.noUseHash,
                    noUseStorage: options.noUseStorage,
                    keyField: options.keyField
                };
        },

        // Negative selects session storage. Other truthy values select URL-only mode.
        // A browser can deny access to the property itself or to individual operations.
        formStorage = function(mode) {
            try {
                return mode < 0 ? window.sessionStorage : (mode ? null : window.localStorage);
            }catch(err) {}
        },

        readDraft = function(storage, key) {
            try {
                return storage && parseJson(storage.getItem(key));
            }catch(err) {}
        },

        // Omit the value to remove a key. A failed write must not block URL updates.
        updateStorage = function(storage, key, value) {
            if (storage) {
                try {
                    if (undefined === value) {
                        storage.removeItem(key);
                    }else {
                        storage.setItem(key, value);
                    }
                    return true;
                }catch(err) {}
            }
            return false;
        },

        unloadMarkerKey = function(storageKey, mode) {
            return fieldUnloadFocus + ':' + (mode < 0 ? 'session:' : 'local:') + storageKey;
        },

        takeUnloadField = function(storageKey, mode, storedData) {
            var key = unloadMarkerKey(storageKey, mode), raw, legacyField;
            try {
                var session = window.sessionStorage;
                raw = session.getItem(key);
                legacyField = session.getItem(fieldUnloadFocus);
                if (raw) {
                    session.removeItem(key);
                }
                if (legacyField) {
                    session.removeItem(fieldUnloadFocus);
                }
            } catch (err) {
                // A blocked session store must not prevent restoring the URL or local storage.
                return null;
            }
            if (!raw && !legacyField) {
                return null;
            }

            // Following a shared link is not a reload, even if only one field differs.
            var performance = window.performance,
                navigation = performance && performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
            if (navigation && 'reload' !== navigation.type) {
                return null;
            }

            if (!raw) {
                return legacyField;
            }

            var marker = parseJson(raw);
            return marker && marker.savedAt === storedData[fieldStoredDataTimestamp] ? marker.name : null;
        },


        // @public methods

        // each input and select fields with ID being saved into localStorage.
        // storageKey can be object with set of options with the same properties as regular argument names.
        saveForm = function($form,
                            storageKey, // or OPTIONS
                            keep1stHash, // keep the first #hash intact, store all values in address line after it.
                            noUseHash, // don't use #hasline in the browser address line
                            noUseStorage, // prepare and return #hashline only. Without overwriting the localStorage. -1 (or another negative value) = use sessionStorage instead of localStorage.
                            storePasswords, // by default it does not store data from password fields. But this can be enabled.
                            trigger) { // internal event type or 'autosave'
            var arraySeparator = getArraySeparator(storageKey),
                delay = storageKey && storageKey.debounceMs, // use before the storageKey is normalized to string
                isInput = 'input' === trigger,
                unloading = 'beforeunload' === trigger;

            storageKey = normalizeHashOptions(storageKey) || defStorageKey;
            if (storageKey.storageKey) {
                keep1stHash = storageKey.keep1stHash;
                noUseHash = storageKey.noUseHash;
                noUseStorage = storageKey.noUseStorage;
                storePasswords = storageKey.storePasswords;
                storageKey = storageKey.storageKey;
            }

            var theStorage = formStorage(noUseStorage),

                $form = $($form), // for sure

                doSave = function() {
                    if (!theStorage || !$form.data(STR_STATUS_IS_LOADING)) { // not about to write OR not Loading right now...
                        var hash, saved,
                            param = '',
                            store = Object.create(null),
                            groups = Object.create(null),
                            $controls = getControls($form, storePasswords, groups);

                        $controls.each(function() {
                            var el = this,
                                $el = $(el),
                                type = el.type,
                                name = el.name,
                                group = groups[name],
                                val;

                            if ('radio' === type || ('checkbox' === type && group.length > 1)) {
                                if (el !== group[0]) {
                                    return;
                                }
                                val = $.map(group, function(field) {
                                    return field.checked ? field.value : null;
                                });
                                if ('radio' === type) {
                                    val = val[0];
                                }
                            }else if ('checkbox' === type) {
                                // A single checkbox contributes only a deviation from its default.
                                val = el.checked === el.defaultChecked ? null : Number(el.checked);
                            }else {
                                val = $el.val();
                                if ('select-multiple' === type && !val) {
                                    val = []; // Older jQuery versions return null for an empty selection.
                                }
                            }

                            var prefix = '&' + encodeHashComponent(name) + '=',
                                list = Array.isArray(val);
                            if (theStorage) {
                                // JSON.stringify omits undefined properties, including cleared fields.
                                store[name] = list ? JSON.stringify(val) : (val || 0 === val ? val : undefined);
                            }

                            if (list) {
                                val = val.filter(Boolean).map(encodeHashComponent).join(arraySeparator || prefix);
                            }else if (val || 0 === val) {
                                val = encodeHashComponent(val);
                            }
                            if (val) {
                                param += prefix + val;
                            }

                            if ($el.hasClass(saveDisabledStateClass)) {
                                val = Number(el.disabled);
                                updateStorage(theStorage, storageKey + saveDisabledStatePrefix + name, val);
                                if (val) { // Don't check whether we need to update hash. Even if we don't, we have to RETURN full hash.
                                    param += '&' + encodeHashComponent(saveDisabledStatePrefix + name) + '=' + val;
                                }
                            }
                        });

                        // Keep the leading & in param even when the map has not written its prefix yet.
                        hash = keep1stHash
                            ? location.hash.slice(1).split('&', 1)[0] + param // & is our prefix for values in #hash line. We must strip all content after first & (including it too).
                            : param.slice(1);

                        if (hash) {
                            hash = '#' + hash;
                        }

                        if (theStorage) {
                            store[fieldStoredDataTimestamp] = Date.now();
                            saved = updateStorage(theStorage, storageKey, JSON.stringify(store));

                            if (unloading && saved) {
                                var focused = document.activeElement,
                                    marker;
                                if (focused && focused.name && $form.find(serveControls).not(classNoSave).is(focused)) {
                                    marker = JSON.stringify({
                                        name: focused.name,
                                        savedAt: store[fieldStoredDataTimestamp]
                                    });
                                }
                                updateStorage(formStorage(-1), unloadMarkerKey(storageKey, noUseStorage), marker);
                            }
                        }

                        // Keep the address bar stable on unload only if the draft was saved.
                        if (!noUseHash && (!unloading || !saved)) {
                            history.replaceState(null, null,
                                location.origin + location.pathname + location.search + hash);
                        }

                        return hash; // return value are with #-prefix.
                    }
                };


            // Explicit hash requests return synchronously. A hash preview on a
            // storage-backed form must leave that form's pending writes alone.
            if (!theStorage && !trigger) {
                if (!(0 < ($form.data(initPluginFnName) || {}).noUseStorage)) {
                    return doSave();
                }
                delay = 0;
            }else {
                delay = parseNum(delay, !theStorage && !isInput ? 0 : defaultDebounceMs);
            }

            // Input restarts only the debounce. The first edit's autosave deadline stays fixed.
            if (!isInput || !delay) {
                cancelAutosave($form);
            }

            clearTimeout($form.data(saveTimerDataKey));
            if (unloading || 'autosave' === trigger || !delay) {
                $form.removeData(saveTimerDataKey);
                return doSave();
            }else {
                $form.data(saveTimerDataKey, setTimeout(function() {
                    $form.removeData(saveTimerDataKey);
                    // Include edits made during the debounce, except when link restoration
                    // only updated storage and the new edit still needs to reach the URL.
                    if (!noUseHash || ($form.data(initPluginFnName) || {}).noUseHash) {
                        cancelAutosave($form);
                    }
                    try {
                        doSave();
                    }catch(err){};
                }, delay));
            }
        },

        // CAUTION! We don't checking whether $form is exist and whether it's part of visible DOM. Take care about it outside. Use fresh $form pointer.
        //
        // loadForm returns the timestamp of last stored values "is something changed", if something loaded from storage into the form fields and some of the form fields are changed.
        //         ...or FALSE if nothing changed, or if there was no previously stored values.
        //     But this is not 100% accurate. Some controls may have pre-filled default values (eg date/time) fields in certain formats,
        //     so we detecting is something loaded when something filled over blank field. Or if some default state of checkbox/radio has changed.
        //     * The reason of this feature, as well as the .on('restore') event for the form is having a possibility to display some toaster message
        //       only when the form content was really restored. Message like 'Form content has been restored. Click 'Reset fields' button above to start filling from scratch'.
        //
        loadForm = function($form, storageKey,
                            keep1stHash,    // keep the first #hash intact, store all values in address line after it.
                            noUseHash,      // don't use #hashline in the browser address line
                            noUseStorage,   // prepare and return #hashline only. Without overwriting the localStorage. -1 (or another negative value) = use sessionStorage instead of localStorage.
                            storePasswords, // restorePassword in case of loading. By default it's FALSE, does NOT store/restore data into password fields. But this can be enabled.
                            onLoadStorage,  // Set up a handler function to get stored data (only from localStorage, not hash!) before it's restored
                                            //      ...and have a possibility to override loaded data or simply CANCEL loading if something else (e.g. URL parameters)
                                            //      require to not restore the form from the localStorage.
                                            //      This event handler should return original or modified data object OR FALSE/NULL/0/{} to cancel loading from storage and use form from scratch.
                            keyField,       // Required nonempty hash parameter
                                            //      AK: we can specify in `keyField` the most important field name, which must be present in order to have data restored.
                                            //      The following whole-form behavior applies to restoreMode: 'replace'.
                                            //          If it's not present in hash, but present in storage, we'll use storage and completely ignore #hash. (And vice versa, if it's present in #hash, we'll ignore storage.)
                                            //          Also `keyField` is ignored when user reloads the page (e.g. on F5 key press) when some auto-saved field is focused.
                                            //          see more info below, in the description of the plugin options.
                            hashChange) {   // an in-page link updates the live form
            var replace = storageKey && 'replace' === storageKey.restoreMode,
                arraySeparator = getArraySeparator(storageKey);
            storageKey = normalizeHashOptions(storageKey) || defStorageKey;
            if (storageKey.storageKey) {
                keep1stHash = storageKey.keep1stHash;
                noUseHash = storageKey.noUseHash;
                noUseStorage = storageKey.noUseStorage;
                storePasswords = storageKey.storePasswords;
                onLoadStorage = storageKey.onLoadStorage;
                keyField = storageKey.keyField;
                storageKey = storageKey.storageKey;
            }

            var theStorage = formStorage(noUseStorage),

                isSomethingLoaded = false, // returned value of this func
                isTypeaheadSupported = $form.typeahead,

                hashLine = noUseHash
                    ? '' // prevent using #hash
                    : location.hash.slice(1), // remove 1st character #
                storedData = !hashChange && readDraft(theStorage, storageKey) || {},

                groups = Object.create(null),
                $controls = getControls($form, storePasswords, groups),
                hashFields = Object.create(null),
                hasFormHash = 0, // false

                getHashComponent = function(name) {
                    if (!hashLine || undefined === hashFields[name]) {
                        return null;
                    }

                    var value = hashFields[name];
                    return Array.isArray(value)
                        ? 1 === value.length && !value[0]
                                ? '[]'
                                : JSON.stringify(value)
                        : value;
                },

                loadStoredItem = function(name) {
                    return Object.prototype.hasOwnProperty.call(storedData, name)
                        ? storedData[name]
                        : null;
                },

                loadHashOrStorage = function(name) {
                    // An explicit empty value clears a field. Only a missing key can use the draft.
                    var value = hasFormHash ? getHashComponent(name) : null;
                    return null === value && !(hasFormHash && replace)
                        ? loadStoredItem(name)
                        : value;
                };


            if (keep1stHash) {
                hashLine = hashLine.replace(/^[^&]*&?/, '');
            }

            if (hashLine) {
                hashLine.replace(/^\?/, '').split('&').forEach(function(part) {
                    if (!part) {
                        return;
                    }
                    var parts = part.split('='),
                        name = decodeHashComponent(parts.shift()),
                        raw = parts.join('=');

                    if (groups[name]) {
                        hasFormHash = 1; // true
                    }
                    if (isArrayGroup(groups[name])) {
                        // Split before decoding so an encoded comma stays inside its item.
                        var values = hashFields[name] || [];
                        raw.split(arraySeparator || undefined).forEach(function(item) {
                            values.push(decodeHashComponent(item));
                        });
                        hashFields[name] = values;
                    }else {
                        hashFields[name] = decodeHashComponent(raw);
                    }
                });
            }

            // On navigation, omitted fields retain live edits, even before debounce expires.
            if (!hashChange && theStorage) {
                var lastFocusedField = takeUnloadField(storageKey, noUseStorage, storedData);
                if (storedData && onLoadStorage) {
                    storedData = onLoadStorage(storedData) || {};
                }

                // If we have #hash but still can use storage, choose what to use, #hash or storage.
                if (hashLine) {
                    /* keyField is ignored when user reloads the page (e.g. on F5 key press) when some auto-saved field is focused.
                        If field was not unfocused before page refresh, it using only localStorage and ignoring the #hash.
                        Because browser updating the storage, but not updating the address line (probably doesn't have a time to update the address line).
                        We don't want to roll back to value reflected in the address line before actual update of the input field and using only storage on page refresh.
                     */
                    if (lastFocusedField && (getHashComponent(lastFocusedField) !== loadStoredItem(lastFocusedField))) {
                        // LAST value in #hash is not equals to value in storage...
                        // But let's check other values...
                        // If everything else are the same, then use storage. If something (anything) is different, use #hash.

                        var isDifferent = Object.keys(hashFields).some(function(name) {
                            if (name === lastFocusedField) {
                                return false;
                            }

                            var storedValue = loadStoredItem(name);
                            return null === storedValue || getHashComponent(name) !== String(storedValue);
                        });

                        if (!isDifferent) {
                            hasFormHash = 0; // false
                            keyField = 0; // Restore storage and rebuild the stale hash, including the key field.
                        }
                    }
                }
            }

            // Validate the link after reload recovery, even when storage is disabled.
            if (keyField && $controls.length) {
                var keyValue = hashFields['string' === typeof keyField ? keyField : $controls[0].name];
                if (!(Array.isArray(keyValue) ? keyValue[keyValue.length - 1] : keyValue)) {
                    hasFormHash = 0; // false
                }
            }

            if (hashChange && !hasFormHash) {
                return false;
            }

            $form.data(STR_STATUS_IS_LOADING, 1);
            $controls.each(function() {
                try {
                    var el = this,
                        $el = $(el),
                        type = el.type,
                        name = el.name,

                        prevVal,
                        storedVal = loadHashOrStorage(name), // NOTE: storedVal could be NULL if we don't have value in storage yet.
                        storedValueHandler = $el.data('load');

                    // An in-page patch must not run a field's load handler for missing data.
                    if (hashChange && !replace && null === storedVal) {
                        return;
                    }

                    if (null === storedVal && hasFormHash && replace) {
                        if (isArrayGroup(groups[name])) {
                            storedVal = '[]';
                        }else if ('checkbox' === type) {
                            storedVal = el.defaultChecked ? 1 : 0;
                        }else {
                            storedVal = '';
                        }
                    }

                    if (storedValueHandler) {
                        storedVal = storedValueHandler(storedVal);
                    }

                    if ('checkbox' === type || 'radio' === type) {
                        var radio = 'radio' === type;
                        if (null === storedVal || (radio && !storedVal && '' !== storedVal)) {
                            return;
                        }

                        var selected = !radio && groups[name].length > 1 && parseJson(storedVal),
                            checked = radio
                                        ? el.value === storedVal
                                        : Array.isArray(selected)
                                                ? -1 !== selected.indexOf(el.value)
                                                : !!storedVal && 0 != storedVal;

                        if (el.checked !== checked) {
                            el.checked = checked;
                            // Radio groups emit change only on the newly selected button.
                            if (!radio || checked) {
                                $el.trigger('change');
                            }
                            isSomethingLoaded = 1;
                        }
                    }else if (storedVal || '' === storedVal) {
                        if ('select-multiple' === type && typeof storedVal === 'string' && '[' === storedVal[0]) {
                            // Assign values directly: quotes and backslashes are data, not selector syntax.
                            var selectedValues = parseJson(storedVal);
                            if (Array.isArray(selectedValues) && (selectedValues.length || $el.find('option:selected').length)) {
                                $el.val(selectedValues);
                                isSomethingLoaded = 1;
                            }
                        }else {
                            prevVal = $el.val();
                            if (prevVal !== storedVal) {
                                // TODO 2023-10-29: we probably should have a custom overridable function to set up a value to the control.
                                if (isTypeaheadSupported && $el.hasClass(typeaheadClass)) {
                                    $el.typeahead('val', storedVal);
                                }else {
                                    $el.val(storedVal);
                                }
                                $el.trigger('change');
                                if (hashChange || '' === prevVal) {
                                    isSomethingLoaded = 1;
                                }
                            }

                            if ($el.hasClass(saveDisabledStateClass)
                                    && (0 < loadHashOrStorage(saveDisabledStatePrefix + name))) {
                                $el.prop('disabled', 1)
                                   // this is very custom feature. Maybe worth to be moved to event handler. TODO: pls move it out of here!
                                    // TODO: use custom event instead of the FontAwesome-specific classes!
                                    .closest('div').find('button i')
                                                    .removeClass('fa-eye')
                                                    .addClass('fa-eye-slash');
                            }
                        }
                    }
                }catch(err) {
                    console.error(err);
                }
            });

            // Mirror a restored link to the selected storage, or a stored draft to the URL.
            saveForm($form, {
                storageKey: storageKey,
                keep1stHash: keep1stHash,
                noUseHash: noUseHash || hasFormHash,
                noUseStorage: !theStorage || !hasFormHash || noUseStorage,
                arraySeparator: arraySeparator
            });

            $form.data(STR_STATUS_IS_LOADING, 0); // not undefined!! When it 0/FALSE we know that it WAS LOADED.
                                           // (Also remember, that $form is not necessarily a <form>. It can be any DOM element.)
            if (isSomethingLoaded) {
                // !!ATTN!! make sure that event handler is set up BEFORE the initFormSaver() executed!
                // *hook* event prior to the loading!
                $form.trigger(eventFormRestore, isSomethingLoaded = (!hasFormHash && storedData[fieldStoredDataTimestamp]) || isSomethingLoaded);
                /*
                    $form.on('restore', (e, storedDataTimestamp) => {
                        // if stored more than 5 seconds ago.
                        if (5 < ((Date.now() - storedDataTimestamp) / 1000)) {
                            // do something
                        }
                    }).on('reset', e => {
                        // ...
                    })..initFormSaver({ ... });
                */
            }

            return isSomethingLoaded;
        },

        // Used to clear all storage keys with specified prefix (or list of prefixes).
        // For example to clear all stored data on user logout.
        // CAUTION: It's size optimized, so we don't check wether keyPrefix(es) are valid strings. They shouldn't be empty/falsy. Otherwise all storage will be cleared.
        clearStorageKeys = function(keyPrefix, isSessionStorage) { // default is localStorage, but can be used for sessionStorage as well
            var storage = formStorage(isSessionStorage ? -1 : 0),
                prefixes = Array.isArray(keyPrefix) ? keyPrefix : [keyPrefix],
                keys = [],
                i, j, key;

            if (!storage) {
                return;
            }

            // Removing a key can change the order of the remaining keys.
            try {
                for (i = 0; i < storage.length; ++i) {
                    key = storage.key(i);
                    for (j = 0; j < prefixes.length; ++j) {
                        if (key.slice(0, prefixes[j].length) === prefixes[j]) {
                            keys.push(key);
                            break;
                        }
                    }
                }
            }catch(err) {
                return;
            }

            for (i = 0; i < keys.length; ++i) {
                updateStorage(storage, keys[i]);
            }
        },

        // Remove single value from the stored data, preserving the rest of data.
        // Read, Decode, Remove specific keys from the associative array, Save updated data.
        removeStoredJsonKeys = function(storageKey, keysToRemove, isSessionStorage) { // keysToRemove can be either single value or array of strings
            var theStorage = formStorage(isSessionStorage ? -1 : 0),
                value = readDraft(theStorage, storageKey),
                key;

            if (value) {
                if ('string' === typeof keysToRemove) {
                    keysToRemove = [keysToRemove];
                }

                for (key in keysToRemove) { // keep es5 syntax, no 'of'
                    delete value[keysToRemove[key]];
                }

                updateStorage(theStorage, storageKey, JSON.stringify(value));
            }
        };


    // Miscellaneous bonuses for the forms, which can be initialized and used even without formSaver.
    // Originally they all initialized together with formSaver, but later there was a need to use them separately for the controls in modal dialogs.
    $.fn[initUtilsFnName] = function() { // if controlQuery not specified, it use defControlQuery
        return this.each(function() { // multiple forms supported
            var form = this,
                $form = $(form);

            if (!$form.data(initUtilsFnName)) { // avoid double initialization
                $form.data(initUtilsFnName, 1);

                // ----------- BONUSES --------------

                // RESET part of the form. (ATTN! Reset means reset to original state, not clear the form.)
                // ATTN! Reset usually means the returning to default state (eg values are already filled after form submission and this is their default state).
                // In most cases you probably need to CLEAR the form instead.
                $form.find(ctlResetFields).on('click', function(e) { // this must be a button, not anchor. I don't want to do an odd preventDefault().
                    e.preventDefault();

                    var resetBlock = $(this).data(tokenResetDataAttr),
                        $blockToReset, $fieldsToReset;

                    if (resetBlock) {
                        $blockToReset = '#' === resetBlock[0]
                                            ? $(resetBlock)
                                            : $form.find(resetBlock);

                    // ATTN! If we point entire form, all fields will be reset. We can't exclude them with .no-reset class.
                    }else if ('FORM' !== form.tagName) {
                        $blockToReset = $form; // triggering of the 'reset' method works only for forms. If this is not real form, act like it's resetBlock.
                    }

                    if ($blockToReset.length) {
                        $fieldsToReset = $blockToReset.find(controlsWithPasswords).not(classNoReset);

                        // ATTN! Entire form can be EASILY RESET with simple $form.trigger('reset')! Or with $form.resetForm() from utilmind' commons.
                        // However this implementation supposed to reset only PART of the form, inside of the block, specified in "data-reset-class" attribute.
                        // ALSO we can set up some default value (in data-def="..." attribute) for text/number fields instead of just clearing it.
                        // ...but if that reset block not specified, we resetting entire form anyway, see below...

                        // Let's clear the input of all text input fields. (But do not touch values of selects, checkboxes and radios.)
                        $fieldsToReset.not(selectionControls).each(function() {
                            this.value = $(this).data('def') || this.defaultValue; // defaultValue must be better than this.getAttribute('value'); // try to use value specified in data-def="" (highest priority).
                            // BTW, see also 'webcalc.js' (calculium), where we used value in placeholder as default. But it's rare case.
                            // also... Remember that fields with type="numeric" perfectly accepting empty ('') values. If you have some different value, then it is set after form reset.
                        });

                        if ($form.typeahead) { // if typeaheads supported. Also maybe check existence of typeaheadClass?
                            $fieldsToReset.filter('input.' + typeaheadClass).each(function() {
                                $(this).typeahead('val', $(this).data('def') || this.defaultValue); // returning to default state. Reset, not clear!
                            });
                        }

                        $fieldsToReset.filter(':checked').prop('checked', 0); // uncheck all checked
                        var $selectFields = $fieldsToReset.filter('select');

                        $selectFields.filter('[multiple]').find('option:selected').prop('selected', 0);
                        $selectFields.not('[multiple]').each(function(e) {
                            this.selectedIndex = 0;
                            //$(this)[0].selectedIndex = 0;
                        });

                        // $form itself receives on('reset') too!
                        // ATTN! Reset does NOT CLEARS the form! It resets to default states. So after submission of the form, default states are the original form input!
                        $blockToReset.trigger('reset'); // this does nothing, but allows to hook it to take some actions for custom controls.

                    // reset entire form. If you have custom control that require special processing -- hook $form.on('reset') event.
                    }else {
                        if ($form.resetForm) { // $.fn.resetForm from umcommons is exists?
                            // Do prefer resetForm(), because it's already has "typeahead" support.
                            // ATTN! Reset does NOT CLEARS the form! It resets to default states. So after submission of the form, default states are the original form input!
                            $form.resetForm(); // 'RESET' IS NOT 'CLEAR'! For clearing you might need different implementation!
                        }else {
                            // ATTN! Reset does NOT CLEARS the form! It resets to default states. So after submission of the form, default states are the original form input!
                            $form.trigger('reset');
                        }

                        $fieldsToReset = $form.find(controlsWithPasswords);
                    }

                    $fieldsToReset
                        .trigger('change')
                        .first(':enabled').trigger('focus'); // focus first enabled (:visible) field after reset
                });

                // Check all / uncheck all.
                $form.find(ctlCheckAll).on('click', function(e) {
                    e.preventDefault();

                    var $link = $(this),
                        isCheckAll = !!$link.data('check');

                    // find all checkboxes within element with class specified in data-within="..."
                    $form.find($link.data('within') + ' input[type="checkbox"]').each(function() {
                        if (this.checked !== isCheckAll) { // it could be much easier, but I want to trigger
                            this.checked = isCheckAll;
                            $(this).trigger('change'/*, e*/); // we really need to inform the control about the change.
                        } // useless optimize "this" here :)
                    });
                });


                // MORE...
                //     jquery.required-if-visible.js
            }
        });
    };

    // extend jQuery. Setting up the most typical case of usage.
    //
    /* Usage: $form.isLoadingStorage()
    // UPD. Deprecated. Use $form.data('isLoadingStorage') instead.
    $.fn[STR_STATUS_IS_LOADING] = function() {
        return this.data(STR_STATUS_IS_LOADING);
    };*/

    // Usage: $form.initFormSaver({...}), so you don't need to call saveForm(). It will be performed automatically.
    // FYI: $form is not necessarily should be a <form> element. It can be any tag.
    //
    // ATTN!!! If something does not works, if form does not save something, CHECK OUT "name" ATTRIBUTE in the form fields! "name" is required to save input values!
    $.fn[initPluginFnName] = function(options) { // if controlQuery not specified, it use defControlQuery
        /* Valid options are:

                storageKey: the name of key in storage (either localStorage or sessionStorage)
                noUseStorage: don't update localStorage when auto-updating. -1 = use sessionStorage (which clearing when the page is closed) instead of localStorage
                saveEvent: 'change' (default) or 'input' to save edits before leaving the field.
                debounceMs: delay after the last edit. Default 99 ms, or immediate for URL-only change. Use 0 to save immediately.
                autosaveMs: positive number of milliseconds after the first unsaved edit in a focused field. Default 30000, use 0 to disable.
                noUseHash: don't update #hashline when auto-updating
                keep1stHash: keep the string used as prefix in the #hashline
                arraySeparator: literal separator for URL arrays (default comma), or false for repeated names
                storePasswords: okay to store & load content of the password input fields. Default is FALSE = do NOT store any content of password fields in localStorage/hash, since it's critically unsecure.

                restoreMode: 'merge' (default) keeps omitted fields. 'replace' restores a complete snapshot.
                keyField: require a nonempty hash parameter before applying any fields from the link.
                            Set to 1 or true to check the first restorable field.

                            In restoreMode: 'replace' only:
                                AK: if we use both #hash and localStorage, we should not mix their values on loading if some field omitted.
                                If this key field found in #hashline, we'll keep using #hash for the rest of field, w/o restoring anything from localStorage.
                                And wise versa, if the `keyField` omitted in #hash but found in storage, this means malformed #hash, so everything will be restored from localStorage only.
                                However, `keyField` is ignored when user reloads the page (e.g. on F5 key press) when some auto-saved field is focused.

                            If the key is missing, use the draft on startup or leave the live form alone on navigation.
                            With a valid key, only 'replace' mode ignores omitted draft fields.
                            Reload recovery can prefer storage if the other parameters match.

                // CALLBACKS (not events)

                onLoadStorage: set up a handler function to get stored data (only from localStorage, NOT HASH, STORAGE ONLY!) before it's restored
                                ...and have a possibility to cancel loading if something else (e.g. URL parameters) require to not restore the form from the localStorage.

            // METHODS:

                load: true by default (if undefined), set to FALSE to NOT LOAD anything on start
                reset: (storageKey) erase all keys/value with storageKey as key prefix. If 'reset' has non string value -- storageKey used to remove all stored keys with the same prefix.

            Also if you'd like to hook an event when form is reset/restored, hook the form events. Both 'reset' and 'restore' are valid.
            Eg. $myForm.initFormSaver(options)
                    .on('reset', e => {...})
                    .on('restore', e => {...}) // make sure to set up this event handler *before* the initFormSaver executed
                    .on('submit', e => {...}); // etc...
         */

        if (!options) {
            options = {};
        }
        return this.each(function() {
            var $form = $(this),
                isReset = options.reset,
                autosaveMs = undefined === options.autosaveMs
                        ? 30000 // default autosave delay, 30 seconds.
                        : parseNum(options.autosaveMs), // false/null turn off autosave
                saveOnInput = 'input' === options.saveEvent,

                $controls,
                $inputControls,

                // save immediately w/o waiting for debounce or other delays
                saveEdit = function(e) {
                    if (!$form.data(STR_STATUS_IS_LOADING)) {
                        saveForm($form, options, undefined, undefined, undefined, undefined, e ? e.type : 'autosave');
                    }
                };

            if (!$form.data(initPluginFnName)) { // avoid double initialization
                $form.data(initPluginFnName, options); // we don't care if `options` will be changed outside. We only checking whether such data key exists, this is enough. And `options` as value can be just useful.

                // We can remove all stored keys even after initialization of formSaver. Any moment, just call initFormSaver({reset:1}).
                if (isReset) { // of course we don't need to loadForm on reset.
                    updateStorage(formStorage(options.noUseStorage),
                        'string' === typeof isReset ? isReset : options.storageKey || defStorageKey);

                }else if (undefined === options.load || options.load) { // load by default
                    loadForm($form, options);
                }

                $controls = $form.find(serveControls).not(classNoSave);
                if (saveOnInput || autosaveMs) {
                    $inputControls = $controls.not(selectionControls);
                }

                // Use one event per control to avoid duplicate writes on blur or selection.
                if (saveOnInput) {
                    $inputControls.on('input', saveEdit);
                    $controls.not($inputControls).on('change', saveEdit);
                }else {
                    $controls.on('change', saveEdit);
                }

                // If autosave is enabled + either saveOnInput is NOT enabled OR a debounce time is specified
                if (autosaveMs && (!saveOnInput || parseNum(options.debounceMs, defaultDebounceMs))) {
                    $inputControls.on('input', function() {
                        var field = this;
                        // Further typing must not postpone this form's first unsaved edit.
                        if (document.activeElement === field && undefined === $form.data(autosaveTimerDataKey)) {
                            $form.data(autosaveTimerDataKey, setTimeout(function() {
                                $form.removeData(autosaveTimerDataKey);
                                if (document.activeElement === field) {
                                    saveEdit();
                                }
                            }, autosaveMs));
                        }
                    }).on('blur', function() {
                        cancelAutosave($form);
                    });
                }

                if (!options.noUseHash) {
                    window.addEventListener('hashchange', function(e) {
                        if (document.documentElement.contains($form[0]) && (!e.newURL || e.newURL === location.href)) {
                            loadForm($form, options, undefined, undefined, undefined, undefined, undefined, undefined, true);
                        }
                    });
                }
                window.addEventListener('beforeunload', saveEdit);

                // automatically initialize all bonus utilities for the $form.
                $form[initUtilsFnName]();
            }
        });
    };

    // saveForm
    // Plugin. Force saveForm() with exactly the same options used upon initialization of the formSaver().
    $.fn[nameSaveForm] = function() {
        return this.each(function() {
                var $form = $(this);
                saveForm($form, $form.data(initPluginFnName));
            });
    };


    /* // We don't need this. Form loaded on initialization
    $.fn[nameLoadForm] = function(storageKey, keep1stHash, noUseHash, noUseStorage) {
        var initOptions = $form.data(initPluginFnName);
        this.each(function() {
            loadForm(this, initOptions);
        });
    };*/

    // EXPORT to window.
    window[nameSaveForm] = saveForm; // NOTE! It also installed as jQuery plugin, $form.saveForm(...)
    window[nameLoadForm] = loadForm; // returns TRUE if something was loaded/restored
    window[nameClearStorageKeys] = clearStorageKeys;
    window[nameRemoveStoredJsonKeys] = removeStoredJsonKeys;


    // ALSO. To check out whether values still loading, check $form.data('isLoadingStorage')
})(window, jQuery);