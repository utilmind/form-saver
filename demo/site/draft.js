(function () {
    'use strict';

    var form = document.getElementById('draft'),
        note = document.getElementById('note'),
        status = document.getElementById('saved'),
        saver = FormSaver.init(form, {
            storageKey: 'form-saver-demo-note',
            saveEvent: 'input',
            onRestore: function () {
                if (note.value) {
                    status.textContent = 'Restored';
                }
            },
            onSave: function () {
                status.textContent = 'Saved locally';
            },
            onError: function () {
                status.textContent = 'Unsaved';
            }
        });

    form.addEventListener('reset', function (event) {
        console.log('[FormSaver] reset:', (event.detail && event.detail.action) || 'native', event);
    });

    note.oninput = function () {
        status.textContent = 'Saving…';
    };
    document.getElementById('erase').onclick = function () {
        saver.clearValues();
        note.focus();
    };
    form.onsubmit = function (event) {
        event.preventDefault();
        if (saver.saveForm()) {
            window.location.reload();
        }
    };
})();
