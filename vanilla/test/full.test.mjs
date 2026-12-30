import assert from 'node:assert/strict'
import test from 'node:test'
import { URL, URLSearchParams } from 'node:url'
import { createFormUrl, initFormSaver } from 'form-saver-vanilla'
import { JSDOM } from 'jsdom'

function setup(t, hash = '') {
    const { window } = new JSDOM(
        `<form>
        <input name="city"><input name="country"><input name="font" value="Arial">
        <input name="password" type="password">
        <input name="secret" class="no-save">
        <div class="no-save"><input name="hidden"></div>
        <input type="checkbox" name="show" checked>
    </form>`,
        { url: 'https://example.org/?tab=admin' + hash }
    )
    const { document, history, location } = window
    Object.assign(globalThis, { window, document, Element: window.Element })
    const form = document.forms[0]
    const fields = form.elements
    const urlHash = { keepPrefix: true }
    const options = { storageKey: 'draft', urlHash }
    const init = (overrides = {}) => initFormSaver('form', { ...options, ...overrides })
    const fire = (type, target = fields.city) =>
        target.dispatchEvent(new window.Event(type, { bubbles: true }))
    const navigate = (hash) => {
        history.replaceState(null, '', hash)
        fire('hashchange', window)
    }
    const seed = (values, area = 'localStorage') =>
        window[area].setItem('draft', JSON.stringify({ values, meta: { savedAt: 12 } }))
    const read = (area = 'localStorage') => JSON.parse(window[area].getItem('draft'))?.values
    t.after(() => {
        window.close()
        delete globalThis.window
        delete globalThis.document
        delete globalThis.Element
    })
    return { window, urlHash, fields, history, location, init, fire, navigate, seed, read }
}

for (const writeEmpty of [false, true]) {
    test('keeps cleared text in storage with writeEmpty=' + writeEmpty, (t) => {
        const { init, fields, read, location, history, urlHash } = setup(t, '#map&font=Verdana')
        const saver = init({ urlHash: { ...urlHash, writeEmpty } })
        fields.font.value = ''
        saver.saveForm()
        assert.equal(read().font, '')
        assert.equal(location.hash.includes('&font='), writeEmpty)
        history.replaceState(null, '', '#map')
        fields.font.form.reset()
        assert.equal(fields.font.value, 'Arial')
        saver.loadForm()
        assert.equal(fields.font.value, '')
    })
}

for (const storage of ['localStorage', 'sessionStorage']) {
    test('partial links patch ' + storage + ' on startup and live edits on navigation', (t) => {
        const { init, fields, seed, read, navigate, fire, location } = setup(
            t,
            '#map&city=Paris&country=France'
        )
        seed(
            {
                city: 'Berlin',
                country: 'Germany',
                font: 'Inter',
                secret: 'private',
                hidden: 'private',
                password: 'private',
                absent: 'private'
            },
            storage
        )
        const saver = init({ storage: storage === 'sessionStorage' ? 'session' : 'local' })
        assert.equal(fields.city.value, 'Paris')
        assert.equal(fields.font.value, 'Inter')
        assert.equal(fields.secret.value, '')
        assert.equal(fields.hidden.value, '')
        assert.equal(read(storage).city, 'Paris')
        assert.equal(read(storage).absent, 'private')
        assert.equal(location.hash, '#map&city=Paris&country=France&font=Inter')
        fields.font.value = 'Live'
        fire('input', fields.font)
        navigate('#next&city=New+York&country=')
        assert.equal(fields.country.value, '')
        assert.equal(read(storage).font, 'Live')
        assert.equal(read(storage).city, 'New York')
        navigate('#only-map')
        assert.equal(fields.city.value, 'New York')
        saver.clearUrlHashValues()
        assert.equal(location.hash, '#only-map')
        fields.city.value = 'unsaved'
        saver.restoreUrlHashFromStorage()
        assert.equal(location.hash, '#only-map&city=New+York&font=Live')
        assert.equal(fields.city.value, 'unsaved')
        assert.equal(location.search, '?tab=admin')
        saver.destroy()
        navigate('#next&city=Oslo')
        saver.clearUrlHashValues()
        assert.equal(location.hash, '#next&city=Oslo')
        assert.equal(fields.city.value, 'unsaved')
    })
}

function openFilters(t, hash, resetMissing) {
    const { window, init, urlHash, location, navigate } = setup(t, hash)
    const form = window.document.forms[0]
    form.innerHTML = `
        <input name="city" value="Paris">
        <input name="country">
        <input name="tags" type="checkbox" value="a" checked>
        <input name="tags" type="checkbox" value="b">
        <input name="show" type="checkbox" checked>`
    const saver = init({ storage: false, urlHash: { ...urlHash, resetMissing } })
    return { saver, fields: form.elements, location, navigate, urlHash }
}

test('URL-only compact and explicit links restore cleared text and lists differently', (t) => {
    const { saver, fields, location, urlHash } = openFilters(t, '#map')
    fields.city.value = ''
    fields.country.value = 'France'
    fields.tags[0].checked = false
    saver.saveForm()
    const compact = location.hash
    const values = saver.getValues()
    const explicit = new URL(createFormUrl(location.href, values, urlHash)).hash
    assert.equal(compact, '#map&country=France')
    assert.equal(explicit, '#map&city=&country=France&tags=&show=1')
    assert.equal(location.hash, compact)
    saver.destroy()

    const merged = openFilters(t, compact)
    assert.deepEqual(merged.saver.getValues(), {
        city: 'Paris',
        country: 'France',
        tags: ['a'],
        show: true
    })
    merged.saver.destroy()
    const replaced = openFilters(t, compact, true)
    assert.deepEqual(replaced.saver.getValues(), values)
    replaced.saver.destroy()
    const shared = openFilters(t, explicit)
    assert.deepEqual(shared.saver.getValues(), values)
    shared.saver.destroy()
})

test('returning to a checkbox default omits it from compact links but not explicit links', (t) => {
    const { saver, fields, location, navigate, urlHash } = openFilters(t, '#map')
    fields.show.checked = false
    saver.saveForm()
    assert.match(location.hash, /&show=0/)
    fields.show.checked = true
    saver.saveForm()
    const compact = location.hash
    assert.doesNotMatch(compact, /show=/)
    const explicit = createFormUrl(location.href, saver.getValues(), urlHash)

    navigate('#other&show=0')
    navigate(compact)
    assert.equal(fields.show.checked, false)
    navigate(explicit)
    assert.equal(fields.show.checked, true)
    saver.destroy()
})

test('a map prefix alone cannot signal a cleared URL-only form even with resetMissing', (t) => {
    const { saver, fields, location } = openFilters(t, '#map', true)
    fields.city.value = ''
    fields.tags[0].checked = false
    saver.saveForm()
    assert.equal(location.hash, '#map')
    saver.destroy()
    const reopened = openFilters(t, '#map', true)
    assert.equal(reopened.fields.city.value, 'Paris')
    assert.deepEqual(reopened.saver.getValues().tags, ['a'])
    reopened.saver.destroy()
})

test('missing or empty key uses storage on load and ignores invalid navigation', (t) => {
    const { init, fields, seed, navigate, urlHash } = setup(t, '#map&city=Paris')
    seed({ city: 'Berlin', country: 'Germany' })
    init({ urlHash: { ...urlHash, keyField: 'country' } })
    assert.equal(fields.city.value, 'Berlin')
    fields.city.value = 'Live'
    navigate('#other&city=Rome&country=')
    assert.equal(fields.city.value, 'Live')
    navigate('#other&city=Kyiv&country=Ukraine')
    assert.equal(fields.city.value, 'Kyiv')
})

test('URL-only never touches browser storage and preserves empty map slots', (t) => {
    const { init, fields, location, window, urlHash, navigate } = setup(
        t,
        '#&country=France&city=Paris'
    )
    let accesses = 0
    for (const area of ['sessionStorage', 'localStorage']) {
        Object.defineProperty(window, area, {
            get() {
                ++accesses
                throw new Error('blocked')
            }
        })
    }
    const onSave = t.mock.fn()
    const saver = initFormSaver('form', {
        storage: false,
        urlHash: { ...urlHash, keyField: 'country' },
        onSave
    })
    assert.equal(fields.city.value, 'Paris')
    navigate('#&city=Rome')
    assert.equal(fields.city.value, 'Paris')
    fields.show.checked = false
    assert.equal(saver.saveForm().values.show, false)
    assert.equal(location.hash, '#&city=Paris&country=France&font=Arial&show=0')
    assert.equal(saver.saveForm(), null)
    assert.equal(onSave.mock.callCount(), 1)
    saver.clearStoredValues()
    assert.equal(saver.restoreUrlHashFromStorage(), null)
    saver.clearUrlHashValues()
    assert.equal(location.hash, '')
    assert.equal(accesses, 0)
    assert.equal(init(), saver)
})

test('default storage-only mode leaves the URL alone and requires a destination', (t) => {
    const { init, location, fields, read } = setup(t, '#city=Rome')
    assert.throws(() => initFormSaver('form', {}))
    assert.throws(() => initFormSaver('form', { storage: false }))
    const saver = initFormSaver('form', { storageKey: 'draft' })
    assert.equal(fields.city.value, '')
    fields.city.value = 'Paris'
    saver.saveForm()
    saver.clearUrlHashValues()
    assert.equal(read().city, 'Paris')
    assert.equal(location.hash, '#city=Rome')
    saver.destroy()
    assert.throws(() => init({ storage: 'cookies' }))
})

test('resetMissing resets omitted fields only for an owned parameter', (t) => {
    const { init, fields, navigate, seed, urlHash } = setup(t, '#map&hidden=ignored')
    seed({ city: 'saved', font: 'Inter', show: false })
    init({ urlHash: { ...urlHash, resetMissing: true } })
    assert.equal(fields.city.value, 'saved')
    navigate('#new&city=Oslo')
    assert.equal(fields.city.value, 'Oslo')
    assert.equal(fields.font.value, '')
    assert.equal(fields.show.checked, true)
})

test('push creates entries only for changed URLs and restore false ignores incoming links', (t) => {
    const { init, history, location, fields, navigate, seed } = setup(t, '#city=Rome')
    seed({ city: 'Madrid' })
    const saver = init({ urlHash: { restore: false, historyMode: 'push' } })
    assert.equal(fields.city.value, 'Madrid')
    const length = history.length
    saver.saveForm()
    assert.equal(history.length, length)
    fields.city.value = 'Paris'
    saver.saveForm()
    assert.equal(history.length, length + 1)
    assert.equal(location.hash, '#city=Paris&font=Arial')
    navigate('#city=Rome')
    assert.equal(fields.city.value, 'Paris')
})

test('blocked storage still permits working URL saves', (t) => {
    const { init, window, fields, location } = setup(t, '#map&city=Rome')
    Object.defineProperty(window, 'localStorage', {
        get() {
            throw new Error('blocked')
        }
    })
    const onError = t.mock.fn()
    const saver = init({ onError })
    assert.equal(fields.city.value, 'Rome')
    fields.city.value = 'Paris'
    saver.saveForm()
    assert.equal(location.hash, '#map&city=Paris&font=Arial')
    assert.ok(onError.mock.callCount() > 0)
})

test('invalidated timers cannot rewrite a cleared URL or a destroyed form', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { init, fields, fire, location, window } = setup(t, '#map')
    const saver = init({ storage: false })
    fields.city.value = 'Paris'
    fire('change')
    saver.clearUrlHashValues()
    t.mock.timers.tick(1000)
    fire('beforeunload', window)
    assert.equal(location.hash, '#map')
    fire('change')
    saver.destroy()
    t.mock.timers.tick(1000)
    assert.equal(location.hash, '#map')
})

test('the last focused edit survives a reload with a stale URL', (t) => {
    const { init, fields, window, location, fire, read } = setup(t, '#map&city=Paris')
    const form = fields.city.form
    form.insertAdjacentHTML('beforeend', '<input name="contains">')
    Object.defineProperty(form, 'contains', { value: fields.namedItem('contains') })
    const saver = init()
    fields.city.focus()
    fields.city.value = 'Rome'
    fire('input')
    fire('beforeunload', window)
    assert.equal(read().city, 'Rome')
    assert.match(location.hash, /city=Paris/)
    saver.destroy()
    fields.city.value = ''
    window.performance.getEntriesByType = () => [{ type: 'reload' }]
    init()
    assert.equal(fields.city.value, 'Rome')
    assert.match(location.hash, /city=Rome/)
})

test('createFormUrl is usable outside a browser and keeps explicit empty parameters', () => {
    const base = 'https://example.org/?tab=admin#map&stale=1'
    assert.equal(
        createFormUrl(
            base,
            { city: 'New York', country: '', show: false, tags: ['a,b', 'C++'] },
            { keepPrefix: true }
        ),
        'https://example.org/?tab=admin#map&city=New+York&country=&show=0&tags=a%2Cb,C%2B%2B'
    )
})

test('immediate URL-only edits are in the address before a reload starts', (t) => {
    const { init, fields, fire, location } = setup(t, '#map&city=Paris')
    const saver = init({ storage: false, saveEvent: 'input', debounceMs: 0 })
    fields.city.value = 'Rome'
    fire('input')
    assert.equal(location.hash, '#map&city=Rome&font=Arial')
    saver.destroy()
    fields.city.value = ''
    init({ storage: false })
    assert.equal(fields.city.value, 'Rome')
})

for (const writeEmpty of [false, true]) {
    test('clearValues preserves map prefix and respects writeEmpty=' + writeEmpty, (t) => {
        const { init, fields, location, urlHash, read } = setup(t, '#map&font=Verdana')
        const saver = init({ urlHash: { ...urlHash, writeEmpty } })
        fields.secret.value = 'private'
        saver.clearValues()
        assert.equal(fields.font.value, '')
        assert.equal(fields.secret.value, 'private')
        assert.equal(read().font, '')
        assert.equal(read().show, false)
        assert.ok(location.hash.startsWith('#map&'))
        const params = new URLSearchParams(location.hash.slice(5))
        assert.equal(params.get('font'), writeEmpty ? '' : null)
        assert.equal(params.get('show'), '0')
    })
}

test('resetValues saves the first enabled choice and an unselected list in storage and URL', (t) => {
    const { fields, init, read, location } = setup(t, '#map')
    fields.city.form.innerHTML =
        '<select name="city"><option disabled>Choose</option><option>Paris</option></select>' +
        '<select size="2" name="list"><option>A</option><option>B</option></select>'
    const saver = init({ urlHash: { keepPrefix: true, writeEmpty: true } })
    fields.list.selectedIndex = 1
    fields.city.selectedIndex = -1
    saver.resetValues()
    assert.deepEqual(read(), { city: 'Paris', list: '' })
    assert.equal(location.hash, '#map&city=Paris&list=')
})

for (const storage of ['local', false]) {
    test('canceled reset leaves the URL and storage intact with storage=' + storage, (t) => {
        const { init, fields, window, location } = setup(t, '#map&font=Verdana')
        const saver = init({ storage })
        const before = window.localStorage.getItem('draft')
        fields.font.value = 'Georgia'
        fields.font.form.addEventListener('reset', (event) => event.preventDefault())
        assert.equal(saver.resetValues(), null)
        assert.equal(saver.clearValues(), null)
        assert.equal(fields.font.value, 'Georgia')
        assert.equal(window.localStorage.getItem('draft'), before)
        assert.equal(location.hash, '#map&font=Verdana')
    })
}
