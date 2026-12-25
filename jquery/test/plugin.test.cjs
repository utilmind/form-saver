const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

function loadPlugin(t) {
    const dom = new JSDOM('<form id="filters"><input name="category"></form>', {
        url: 'https://example.com/#50.4501,30.5234,12z&category=cafes',
        runScripts: 'outside-only'
    });
    const { window } = dom;
    t.after(() => window.close());

    window.eval(readFileSync(require.resolve('jquery'), 'utf8'));
    window.eval(readFileSync(require.resolve('..'), 'utf8'));

    return window;
}

test('the package entry loads after jQuery and preserves the map position', (t) => {
    const window = loadPlugin(t);
    window.localStorage.setItem('map-filters', 'invalid JSON');

    const form = window.jQuery('#filters');
    form.initFormSaver({ storageKey: 'map-filters', keep1stHash: true, noUseStorage: 1 });

    const category = form.find('[name="category"]');
    assert.equal(category.val(), 'cafes');

    category.val('parks').trigger('change');
    assert.equal(window.location.hash, '#50.4501,30.5234,12z&category=parks');
});

test('the plugin restores saved fields without utilmind commons', (t) => {
    const window = loadPlugin(t);
    window.history.replaceState(null, '', '/');
    window.localStorage.setItem('filters', JSON.stringify({ category: 'shops' }));

    const form = window.jQuery('#filters');
    form.initFormSaver({ storageKey: 'filters', noUseHash: 1 });
    assert.equal(form.find('[name="category"]').val(), 'shops');
});

test('the plugin honors an existing parseJSON helper', (t) => {
    const window = loadPlugin(t);
    window.localStorage.setItem('filters', 'custom');
    window.parseJSON = (value) => {
        assert.equal(value, 'custom');
        return { category: 'parks' };
    };

    const form = window.jQuery('#filters');
    form.initFormSaver({ storageKey: 'filters', noUseHash: 1 });
    assert.equal(form.find('[name="category"]').val(), 'parks');
});
