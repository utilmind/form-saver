(function () {
    'use strict';

    var build = document.body.dataset.build,
        full = build === 'full',
        tab = document.querySelector('a[data-build="' + build + '"]'),
        form = document.getElementById('filters'),
        status = document.getElementById('status'),
        options = {storageKey: 'form-saver-demo-' + build, saveEvent: 'input'},
        pending = false,
        saver;

    tab.classList.add('is-active');
    tab.setAttribute('aria-current', 'page');
    if (full) {
        options.urlHash = {writeEmpty: true};
        document.getElementById('sharing').hidden = false;
    }
    document.getElementById('example').textContent =
        "FormSaver.init('#filters', " + JSON.stringify(options, null, 4) + ");";

    function inspect() {
        var json = document.getElementById('json'), data;
        try {
            data = JSON.parse(localStorage.getItem(options.storageKey));
            json.textContent = data ? JSON.stringify(data, null, 2) : 'Nothing stored';
        } catch (error) {
            json.textContent = 'Local storage unavailable';
        }
        document.getElementById('hash').textContent = location.hash || 'No hash';
    }

    form.addEventListener('reset', function (event) {
        console.log('[FormSaver] reset:', (event.detail && event.detail.action) || 'native', event);
    });

    form.oninput = function () {
        pending = true;
    };
    options.onRestore = function () {
        pending = false;
        status.textContent = 'Restored saved filters.';
    };
    options.onSave = function () {
        pending = false;
        inspect();
        status.textContent = 'Filters saved.';
    };
    options.onError = function () {
        status.textContent = 'Could not save all changes.';
    };
    saver = FormSaver.init(form, options);
    inspect();

    form.onsubmit = function (event) {
        event.preventDefault();
        // Flush an edit before the browser captures the URL for reload.
        if (!pending || saver.saveForm()) {
            window.location.reload();
        }
    };
    document.getElementById('clear-values').onclick = function () {
        if (saver.clearValues()) {
            status.textContent = 'clearValues() emptied the fields and saved the result.';
        }
    };
    document.getElementById('reset-values').onclick = function () {
        if (saver.resetValues()) {
            status.textContent = 'resetValues() restored Paris, Distance and Open now.';
        }
    };
    document.getElementById('clear').onclick = function () {
        pending = false;
        saver.clearStoredValues();
        if (full) {
            saver.clearUrlHashValues();
        }
        inspect();
        status.textContent = 'Saved data cleared. Edit a filter to start saving again.';
    };
    document.getElementById('copy').onclick = function () {
        saver.saveForm();
        if (!navigator.clipboard) {
            status.textContent = 'Copy the link from the address bar.';
            return;
        }
        navigator.clipboard.writeText(location.href).then(function () {
            status.textContent = 'Link copied.';
        }, function () {
            status.textContent = 'Copy the link from the address bar.';
        });
    };
})();
