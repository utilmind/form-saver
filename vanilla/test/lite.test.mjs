import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { URL } from 'node:url'
import { initFormSaver } from 'form-saver-vanilla/lite'
import { JSDOM } from 'jsdom'

const url = 'https://example.org/?tab=admin#map&city=New+York'

function setup(t, html = '<input name="city" value="Paris">') {
    const { window } = new JSDOM('<form>' + html + '</form>', { url })
    const { document } = window
    Object.assign(globalThis, { window, document, Element: window.Element })
    t.after(() => {
        window.close()
        delete globalThis.window
        delete globalThis.document
        delete globalThis.Element
    })

    t.mock.timers.enable({ apis: ['setTimeout'] })
    const form = document.forms[0]
    const field = form.elements[0]
    const saves = []
    const init = (options = {}) =>
        initFormSaver(form, {
            storageKey: 'draft',
            onSave: (values) => saves.push(values),
            ...options
        })
    const fire = (type, target = field) =>
        target.dispatchEvent(new window.Event(type, { bubbles: true }))
    const tick = (ms) => t.mock.timers.tick(ms)
    return { window, form, field, saves, init, fire, tick }
}

test('named fields cannot shadow form scanning or edit listeners', (t) => {
    const names = ['querySelectorAll', 'addEventListener', 'removeEventListener', 'dispatchEvent']
    const { form, field, init, fire, saves } = setup(
        t,
        names.map((name) => `<input name="${name}" value="A">`).join('')
    )
    // jsdom does not expose named controls over inherited form methods like Chrome.
    for (const name of names) {
        Object.defineProperty(form, name, { value: form.elements.namedItem(name) })
    }
    const saver = init({ debounceMs: 0 })
    field.value = 'B'
    fire('change')
    assert.equal(saves[0].querySelectorAll, 'B')
    saver.clearValues()
    assert.equal(field.value, '')
    saver.resetValues()
    assert.equal(field.value, 'A')
    saver.destroy()
    fire('change')
    assert.equal(saves.length, 3)
})

test('restores an unselected radio separately from the string null', (t) => {
    const { field, init } = setup(t, '<input type="radio" name="status" value="null">')
    const saver = init()
    assert.equal(saver.saveForm().values.status, null)
    field.checked = true
    saver.loadForm()
    assert.equal(field.checked, false)
    field.checked = true
    assert.equal(saver.saveForm().values.status, 'null')
    field.checked = false
    saver.loadForm()
    assert.equal(field.checked, true)
})

test('distinguishes a cleared single select from its selected HTML default', (t) => {
    const { form, field, init } = setup(
        t,
        '<select name="color"><option>Red</option><option selected>Green</option></select>'
    )
    const saver = init()
    field.selectedIndex = -1
    assert.equal(saver.saveForm().values.color, '')
    saver.destroy()
    form.reset()
    assert.equal(field.value, 'Green')
    init()
    assert.equal(field.selectedIndex, -1)
})

test('restores an empty draft over the HTML default without changing native reset', (t) => {
    const { form, field, init, fire, tick } = setup(t)
    const saver = init()
    field.value = ''
    fire('change')
    tick(99)
    saver.destroy()
    form.reset()
    assert.equal(field.value, 'Paris')
    init()
    assert.equal(field.value, '')
    form.reset()
    assert.equal(field.value, 'Paris')
})

test('partial drafts leave missing Object names alone and save them as ordinary fields', (t) => {
    const names = ['constructor', 'toString', 'hasOwnProperty', '__proto__']
    const { window, form, init } = setup(
        t,
        '<input name="city">' +
            names.map((name) => '<input name="' + name + '" value="local">').join('')
    )
    window.localStorage.setItem(
        'draft',
        JSON.stringify({ values: { city: 'Riga' }, meta: { savedAt: 1 } })
    )
    const saver = init()
    assert.deepEqual(
        Array.from(form.elements, (field) => field.value),
        ['Riga', ...names.map(() => 'local')]
    )
    const values = saver.getValues()
    assert.equal(Object.getPrototypeOf(values), Object.prototype)
    saver.saveForm()
    const stored = JSON.parse(window.localStorage.getItem('draft')).values
    for (const name of names) {
        assert.equal(values[name], 'local')
        assert.equal(stored[name], 'local')
    }
})

test('the standalone browser script restores the toolbar and leaves the map URL alone', () => {
    const { window } = new JSDOM(
        `<div id="settings">
        <input hidden name="engine">
        <input type="checkbox" name="rotate">
        <input type="checkbox" name="showHash" checked>
        <input type="radio" name="format" value="center" checked>
        <input type="radio" name="format" value="bounds">
    </div>`,
        { url, runScripts: 'outside-only' }
    )
    try {
        window.eval(
            readFileSync(new URL('../dist/form-saver.lite.min.js', import.meta.url), 'utf8')
        )
        const values = { engine: 'leaflet', rotate: true, showHash: false, format: 'bounds' }
        window.localStorage.setItem('toolbar', JSON.stringify({ values, meta: { savedAt: 1 } }))
        const saver = window.FormSaver.init('#settings', { storageKey: 'toolbar' })
        assert.deepEqual(JSON.parse(JSON.stringify(saver.getValues())), values)
        saver.saveForm()
        assert.equal(window.location.href, url)
        saver.destroy()
    } finally {
        window.close()
    }
})

test('named controls, groups, defaults and scoped exclusions round trip', (t) => {
    const { init, form, field } = setup(
        t,
        `
        <textarea name="note">Hi</textarea>
        <input type="checkbox" name="visible" checked>
        <input type="checkbox" name="color" value="red" checked>
        <input type="checkbox" name="color" value="blue">
        <select multiple name="places"><option selected>A</option><option selected>B</option></select>
        <input type="password" name="password" value="secret">
        <input readonly name="locked"><input type="hidden" name="id">
        <div class="no-save"><input name="nested"></div>
        <input class="no-save" name="ignored"><input data-form-saver-ignore name="skip">
        <input type="file" name="upload"><input value="anonymous">`
    )
    const saver = init()
    assert.deepEqual(saver.getValues(), {
        note: 'Hi',
        visible: true,
        color: ['red'],
        places: ['A', 'B']
    })
    field.value = 'Draft'
    form.elements.visible.checked = false
    form.elements.places.selectedIndex = -1
    form.elements.color[1].checked = true
    saver.saveForm()
    form.reset()
    saver.loadForm()
    assert.deepEqual(saver.getValues(), {
        note: 'Draft',
        visible: false,
        color: ['red', 'blue'],
        places: []
    })
    form.elements.nested.value = 'keep'
    assert.equal(saver.resetValues().values.note, 'Hi')
    assert.equal(form.elements.nested.value, 'keep')
})

test('React draft, delayed restore, unknown keys, callbacks and session isolation', (t) => {
    const { window, field, init } = setup(t)
    const draft = { values: { city: 'Berlin', other: true }, meta: { savedAt: 123 } }
    window.sessionStorage.setItem('draft', JSON.stringify(draft))
    const restored = t.mock.fn()
    const saver = init({ storage: 'session', restoreOnInit: false, onRestore: restored })
    assert.equal(field.value, 'Paris')
    assert.deepEqual(saver.loadForm(), draft)
    assert.equal(field.value, 'Berlin')
    assert.deepEqual(restored.mock.calls[0].arguments, [draft.values, draft.meta])
    assert.deepEqual(saver.saveForm().values, draft.values)
    assert.equal(window.localStorage.length, 0)
    saver.destroy()
    assert.deepEqual(init({ storage: 'session', mergeUnknownKeys: false }).saveForm().values, {
        city: 'Berlin'
    })
})

test('default change waits 99 ms, coalesces edits and cancels autosave', (t) => {
    const { init, field, saves, fire, tick } = setup(t)
    init()
    field.focus()
    tick(60000)
    field.value = 'A'
    fire('input')
    tick(500)
    fire('change')
    tick(98)
    field.value = 'B'
    fire('change')
    tick(98)
    assert.equal(saves.length, 0)
    tick(1)
    tick(60000)
    assert.deepEqual(saves, [{ city: 'B' }])
})

test('autosave starts with the first edit and stays idle until another edit', (t) => {
    const { init, field, saves, fire, tick } = setup(t)
    init()
    field.focus()
    fire('input')
    tick(29999)
    field.value = 'London'
    fire('input')
    assert.equal(saves.length, 0)
    tick(1)
    tick(60000)
    fire('change')
    tick(100)
    assert.deepEqual(saves, [{ city: 'London' }])
    fire('input')
    tick(30000)
    assert.equal(saves.length, 2)
})

test('the earlier deadline wins during continuous input and cancels the debounce', (t) => {
    const { init, field, saves, fire, tick } = setup(t)
    init({ saveEvent: 'input', debounceMs: 100, autosaveMs: 150 })
    field.focus()
    fire('input')
    tick(90)
    field.value = 'B'
    fire('input')
    tick(60)
    assert.deepEqual(saves, [{ city: 'B' }])
    tick(200)
    assert.equal(saves.length, 1)
    fire('input')
    tick(100)
    tick(100)
    assert.equal(saves.length, 2)
})

test('unload flushes an unfinished edit once even with autosave off', (t) => {
    const { init, field, saves, fire, tick, window } = setup(t)
    init({ autosaveMs: 0 })
    field.focus()
    fire('beforeunload', window)
    field.value = 'Vienna'
    fire('input')
    tick(90000)
    assert.equal(saves.length, 0)
    fire('beforeunload', window)
    fire('beforeunload', window)
    assert.deepEqual(saves, [{ city: 'Vienna' }])
})

test('new controls, custom selectors, immediate input and selection events', (t) => {
    const { init, form, fire, saves } = setup(t)
    init({ controlSelector: '.watch', saveEvent: 'input', debounceMs: 0 })
    form.insertAdjacentHTML(
        'beforeend',
        '<input class="watch" name="q"><input class="watch" type="checkbox" name="flag"><input class="watch no-save" name="skip">'
    )
    fire('change')
    fire('input', form.elements.skip)
    fire('input', form.elements.flag)
    assert.equal(saves.length, 0)
    fire('change', form.elements.flag)
    form.elements.q.value = 'test'
    fire('input', form.elements.q)
    fire('change', form.elements.q)
    assert.deepEqual(saves, [
        { q: '', flag: false },
        { q: 'test', flag: false }
    ])
})

test('manual save, reload, clearing and destroy cancel stale writes', (t) => {
    const { init, field, fire, tick, window, saves } = setup(t)
    const saver = init()
    assert.equal(init(), saver)
    field.focus()
    fire('input')
    fire('change')
    saver.saveForm()
    field.value = 'stale'
    fire('change')
    saver.loadForm()
    assert.equal(field.value, 'Paris')
    fire('change')
    saver.clearStoredValues()
    tick(60000)
    fire('beforeunload', window)
    assert.equal(window.localStorage.length, 0)
    fire('input')
    fire('change')
    saver.destroy()
    fire('change')
    fire('beforeunload', window)
    tick(60000)
    assert.equal(saves.length, 1)
    const next = init()
    assert.notEqual(next, saver)
    saver.destroy()
    assert.equal(init(), next)
    assert.equal(saver.saveForm(), null)
})

test('unfocused controls do not autosave, range and color do', (t) => {
    const { init, form, fire, field, saves, tick } = setup(
        t,
        '<input type="range" name="range"><input type="color" name="color">'
    )
    init({ autosaveMs: 10 })
    fire('input')
    tick(10)
    assert.equal(saves.length, 0)
    for (const input of [field, form.elements.color]) {
        input.focus()
        fire('input', input)
        tick(10)
    }
    assert.equal(saves.length, 2)
})

test('corrupt data and blocked storage leave the form usable', (t) => {
    const { init, field, window } = setup(t)
    window.localStorage.setItem('draft', '{')
    const onError = t.mock.fn()
    const saver = init({ onError })
    assert.equal(field.value, 'Paris')
    Object.defineProperty(window, 'localStorage', {
        get() {
            throw new Error('blocked')
        }
    })
    assert.equal(saver.loadForm(), null)
    assert.equal(saver.saveForm(), null)
    saver.clearStoredValues()
    assert.equal(onError.mock.callCount(), 1)
    assert.equal(window.location.href, url)
})

test('invalid settings and failed initialization leave no instance behind', (t) => {
    const { init, window } = setup(t)
    assert.throws(() => initFormSaver('.missing', { storageKey: 'test' }))
    assert.throws(() => init({ storageKey: '' }))
    assert.throws(() => init({ storage: false }))
    window.localStorage.setItem(
        'draft',
        JSON.stringify({ values: { city: 'A' }, meta: { savedAt: 1 } })
    )
    assert.throws(
        () =>
            init({
                onRestore() {
                    throw new Error('consumer')
                }
            }),
        /consumer/
    )
    assert.equal(init().getValues().city, 'A')
})

test('clearValues empties only managed fields, saves once and preserves reset defaults', (t) => {
    const { init, field, form, saves, window, fire, tick } = setup(
        t,
        `
        <input name="city" value="Paris" data-def="Kyiv">
        <textarea name="note">Hello</textarea>
        <input name="flag" type="checkbox" checked>
        <input name="tags" type="checkbox" value="a" checked>
        <input name="tags" type="checkbox" value="b">
        <input name="mode" type="radio" value="null" checked>
        <select name="color"><option>Red<option selected>Blue</select>
        <select name="size"><option selected>M<option value="">Choose</select>
        <select name="multi" multiple><option selected>A<option selected>B</select>
        <div class="no-save"><input name="secret" value="private"></div>
        <input name="pass" type="password" value="protected">
        <input name="locked" readonly value="readonly">`
    )
    const saver = init({ saveEvent: 'input' })
    field.value = 'Berlin'
    fire('input')
    const empty = {
        city: '',
        note: '',
        flag: false,
        tags: [],
        mode: null,
        color: '',
        size: '',
        multi: []
    }
    assert.deepEqual(saver.clearValues().values, empty)
    tick(31000)
    assert.deepEqual(saves, [empty])
    assert.equal(form.elements.color.selectedIndex, -1)
    assert.equal(form.elements.size.selectedIndex, 1)
    assert.equal(form.elements.multi.selectedIndex, -1)
    assert.equal(form.elements.secret.value, 'private')
    assert.equal(form.elements.pass.value, 'protected')
    assert.equal(form.elements.locked.value, 'readonly')
    assert.equal(window.location.href, url)
    form.reset()
    saver.loadForm()
    assert.deepEqual(saver.getValues(), empty)
    assert.deepEqual(saver.resetValues().values, {
        city: 'Paris',
        note: 'Hello',
        flag: true,
        tags: ['a'],
        mode: 'null',
        color: 'Blue',
        size: 'M',
        multi: ['A', 'B']
    })
    saver.destroy()
    assert.equal(saver.clearValues(), null)
    assert.equal(field.value, 'Paris')
})

test('resetValues restores single select defaults by index after a clear', (t) => {
    const { form, init } = setup(
        t,
        `
        <select name="city"><option disabled>Choose</option><option>Paris</option></select>
        <select name="zone"><optgroup disabled><option>West</option></optgroup><option>East</option></select>
        <select name="list" size="3"><option>A</option><option>B</option></select>
        <select name="locked"><option disabled>X</option></select>
        <select name="explicit" size="3"><option>A</option><option selected disabled>B</option></select>
        <select name="duplicate"><option selected>X</option><option selected>X</option></select>
        <select name="empty"></select>
    `
    )
    const saver = init()
    saver.clearValues()
    const expected = {
        city: 'Paris',
        zone: 'East',
        list: '',
        locked: '',
        explicit: 'B',
        duplicate: 'X',
        empty: ''
    }
    assert.deepEqual(saver.resetValues().values, expected)
    assert.deepEqual(
        Array.from(form.elements, (field) => field.selectedIndex),
        [1, 1, -1, -1, 1, 1, -1]
    )
})

test('reset bubbles before changes and cancellation preserves earlier pending edits', (t) => {
    const { form, field, init, fire, saves, tick, window } = setup(
        t,
        '<input name="reset" value="Paris"><input class="no-save" name="skip" value="initial">'
    )
    const saver = init()
    const seen = []
    form.elements.skip.value = 'edited'
    form.parentElement.addEventListener('reset', (event) => {
        seen.push([event.target === form, event.cancelable, field.value, event.detail.action])
        if (seen.length === 1) {
            event.preventDefault()
        }
    })
    field.value = 'Berlin'
    fire('change')
    assert.equal(saver.resetValues(), null)
    assert.equal(field.value, 'Berlin')
    assert.equal(window.localStorage.length, 0)
    tick(150)
    assert.deepEqual(saves, [{ reset: 'Berlin' }])
    saver.resetValues()
    assert.deepEqual(saves, [{ reset: 'Berlin' }, { reset: 'Paris' }])
    assert.equal(form.elements.skip.value, 'edited')
    saver.clearValues()
    assert.deepEqual(seen, [
        [true, true, 'Berlin', 'reset'],
        [true, true, 'Berlin', 'reset'],
        [true, true, 'Paris', 'clear']
    ])
})

test('a nested reset does not trigger a second event or write', (t) => {
    const { form, init, saves } = setup(t)
    const saver = init()
    let calls = 0
    form.addEventListener('reset', () => {
        if (++calls === 1) {
            assert.equal(saver.resetValues(), null)
            assert.equal(saver.clearValues(), null)
        }
    })
    saver.resetValues()
    assert.equal(calls, 1)
    assert.equal(saves.length, 1)
})

test('clear can be vetoed independently of a reset or browser reset', (t) => {
    const { form, field, init, saves } = setup(t)
    const saver = init()
    const actions = []
    form.addEventListener('reset', (event) => {
        actions.push(event.detail?.action)
        if (event.detail?.action === 'clear') {
            event.preventDefault()
        }
    })
    field.value = 'Berlin'
    assert.equal(saver.clearValues(), null)
    assert.equal(field.value, 'Berlin')
    assert.deepEqual(saves, [])
    saver.resetValues()
    assert.equal(field.value, 'Paris')
    form.reset()
    assert.deepEqual(actions, ['clear', 'reset', undefined])
})
