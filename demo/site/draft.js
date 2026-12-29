(function ($) {
    'use strict';

    var key = 'form-saver-demo-note',
        form = $('#draft'),
        note = $('#note'),
        status = $('#saved'),
        timer;

    form.initFormSaver({storageKey: key});
    if (note.val()) {
        status.text('Restored');
    }

    function save() {
        status.text('Saving…');
        form.saveForm();
        clearTimeout(timer);
        timer = setTimeout(function () {
            var saved = JSON.parse(localStorage.getItem(key) || '{}');
            status.text((saved.values && saved.values.note || '') === note.val() ? 'Saved locally' : 'Unsaved');
        }, 180);
    }

    note.on('input', save);
    $('#erase').on('click', function () {
        note.val('').focus();
        save();
    });
    form.on('submit', function (event) {
        event.preventDefault();
        window.location.reload();
    });
})(jQuery);
