(function ($) {
    'use strict';

    var mode = new URLSearchParams(location.search).get('mode'),
        form = $('#settings'),
        status = $('#status'),
        timer,
        cleared = false;

    if (mode !== 'session' && mode !== 'url') {
        mode = 'local';
    }

    var storage = mode === 'url' ? null : mode === 'session' ? sessionStorage : localStorage,
        key = 'form-saver-demo-jquery-' + mode,
        options = {storageKey: key, urlHash: {writeEmpty: true}};

    if (mode === 'session') {
        options.storage = 'session';
    } else if (mode === 'url') {
        options.storage = false;
    }

    $('[data-mode="' + mode + '"]').addClass('is-active').attr('aria-current', 'page');
    $('#key').text(mode === 'url' ? 'None' : key);
    $('#storage-label').text(mode === 'session' ? 'Saved sessionStorage JSON' : 'Saved localStorage JSON');
    if (mode === 'url') {
        $('#storage-label, #json').hide();
    }
    $('#example').text("$('#settings').initFormSaver(" + JSON.stringify(options, null, 4) + ");");

    function inspect() {
        var data = mode === 'url' ? null : JSON.parse(storage.getItem(key));
        $('#timestamp').text(data && data.meta && data.meta.savedAt ? new Date(data.meta.savedAt).toLocaleTimeString() : '—');
        $('#hash').text(location.hash || 'No hash');
        $('#json').text(data ? JSON.stringify(data, null, 2) : 'Nothing stored');
    }

    function afterSave(message) {
        clearTimeout(timer);
        // The jQuery plugin debounces storage writes for 99 ms.
        timer = setTimeout(function () {
            inspect();
            status.text(message);
        }, 150);
    }

    // Initialize the widget before FormSaver restores the draft.
    var cities = ['Amsterdam', 'Barcelona', 'Berlin', 'Brussels', 'Budapest', 'Kyiv',
        'Lisbon', 'London', 'Los Angeles', 'Madrid', 'New York', 'Paris', 'Prague', 'Rome', 'Tokyo'];
    $('#city').typeahead({hint: false, highlight: true}, {
        name: 'cities',
        source: function (query, suggest) {
            var prefix = query.toLowerCase();
            suggest(cities.filter(function (city) {
                return city.toLowerCase().indexOf(prefix) === 0;
            }));
        }
    }).on('typeahead:select typeahead:autocomplete', function () {
        // A suggestion can change the value without blurring the input.
        $(this).trigger('change');
    });

    var startup = 'Ready. Change a field to try autosave.';
    form.on('restore', function () {
        startup = 'Restored saved settings.';
    }).initFormSaver(options);
    inspect();
    status.text(startup);
    afterSave(startup);

    form.on('input change', function (event) {
        cleared = false;
        if (event.type === 'input') {
            clearTimeout(timer);
            status.text('Editing. Leave the field to save.');
        } else {
            afterSave('Saved changes.');
        }
    });

    function save() {
        cleared = false;
        form.saveForm();
        afterSave('Settings saved.');
    }

    form.on('submit', function (event) {
        event.preventDefault();
        save();
    });

    var resetEvent;
    form.on('reset', function (event) {
        resetEvent = event.originalEvent;
        var action = resetEvent && resetEvent.detail && resetEvent.detail.action;
        console.log('[FormSaver] reset:', action || 'native', event);
    });

    function applyValues(method) {
        resetEvent = null;
        form[method]();
        if (!resetEvent || resetEvent.defaultPrevented) {
            return;
        }
        cleared = false;
        clearTimeout(timer);
        inspect();
        status.text(resetEvent.detail.action === 'clear'
            ? 'clearValues() emptied the fields and saved the result.'
            : 'resetValues() restored the defaults, including Paris.');
    }

    $('#clear-values').on('click', function () {
        applyValues('clearValues');
    });

    $('#reset-values').on('click', function () {
        applyValues('resetValues');
    });

    function clearSaved() {
        if (mode !== 'url') {
            storage.removeItem(key);
        }
        history.replaceState(history.state, '', location.pathname + location.search);
    }

    $('#clear').on('click', function () {
        cleared = true;
        clearTimeout(timer);
        clearSaved();
        inspect();
        status.text('Saved data cleared. Edit a field to start saving again.');
        // A change from the preceding blur may still be queued.
        timer = setTimeout(function () {
            if (cleared) {
                clearSaved();
                inspect();
            }
        }, 150);
    });

    window.addEventListener('beforeunload', function () {
        if (cleared) {
            clearSaved();
        }
    });

    $('#copy').on('click', function () {
        var hash = window.saveForm(form, {storage: false, urlHash: options.urlHash});
        var link = location.origin + location.pathname + location.search + hash;
        save();
        clearTimeout(timer);
        if (!navigator.clipboard) {
            window.prompt('Copy this link', link);
            afterSave('Settings saved.');
            return;
        }
        navigator.clipboard.writeText(link).then(function () {
            afterSave('Link copied.');
        }, function () {
            window.prompt('Copy this link', link);
            afterSave('Settings saved.');
        });
    });
})(jQuery);
