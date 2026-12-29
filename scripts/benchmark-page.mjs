/* global document, window, performance, localStorage, HTMLInputElement, Event */
import { createElement, useLayoutEffect } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'

import { useFormSaver, useFormSaverDom } from '../react/dist/index.js'

window.benchmark = async ({ mode, count, urlHash }) => {
    const jquery = mode === 'jquery'
    const names = Array.from({ length: count }, (_, i) => 'field' + i)
    const values = Object.fromEntries(names.map((name) => [name, 'Saved ' + name]))
    const initialValues = Object.fromEntries(names.map((name) => [name, '']))
    const options = {
        storageKey: 'bench',
        saveEvent: 'input',
        debounceMs: 0,
        autosaveMs: 0,
        urlHash
    }
    const savedAt = Date.now()
    const draft = jquery ? { ...values, _fs_ts: savedAt } : { values, meta: { savedAt } }
    localStorage.setItem(options.storageKey, JSON.stringify(draft))

    const { promise, resolve } = Promise.withResolvers()
    const ready = () => resolve(performance.now())

    function ControlledForm() {
        const saver = useFormSaver({ ...options, initialValues })
        return createElement(Fields, { saver })
    }

    function DomForm() {
        const saver = useFormSaverDom(options)
        return createElement(Fields, { saver })
    }

    function Fields({ saver }) {
        useLayoutEffect(() => {
            if (saver.restoredAt) {
                ready()
            }
        }, [saver.restoredAt])

        return createElement(
            'form',
            { ref: saver.ref },
            names.map((name) =>
                createElement('input', { key: name, name, ...saver.bind?.text(name) })
            )
        )
    }

    const host = document.createElement('div')
    document.body.append(host)
    const start = performance.now()
    if (jquery || mode === 'lite' || mode === 'full') {
        host.innerHTML =
            '<form>' + names.map((name) => '<input name="' + name + '">').join('') + '</form>'
        if (jquery) {
            window.jQuery(host.firstChild).initFormSaver({ ...options, noUseHash: !urlHash })
        } else {
            window.FormSaver.init(host.firstChild, options)
        }
        ready()
    } else {
        const root = createRoot(host)
        flushSync(() =>
            root.render(createElement(mode === 'controlled' ? ControlledForm : DomForm))
        )
    }
    const mount = (await promise) - start
    const fields = host.firstChild.elements
    if (names.some((name) => fields[name].value !== values[name])) {
        throw new Error('Incomplete restore in ' + mode)
    }

    // Bypass React's per-element value tracker as a real user edit would.
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    const field = fields[0]
    field.focus()

    function edit(i) {
        set.call(field, 'Edited ' + i)
        field.dispatchEvent(new Event('input', { bubbles: true }))
    }

    function verify(i) {
        const hash = window.location.hash.slice(1)
        if (
            urlHash ? new globalThis.URLSearchParams(hash).get(field.name) !== 'Edited ' + i : hash
        ) {
            throw new Error('Incorrect URL in ' + mode)
        }
        const data = JSON.parse(localStorage.getItem(options.storageKey))
        const stored = jquery ? data : data.values
        if (
            stored[field.name] !== 'Edited ' + i ||
            names.slice(1).some((name) => stored[name] !== values[name])
        ) {
            throw new Error('Incorrect save in ' + mode)
        }
    }

    for (let i = 0; i < 10; ++i) {
        edit(i)
        verify(i)
    }

    const iterations = 20
    const before = performance.now()
    for (let i = 0; i < iterations; ++i) {
        edit(i)
    }
    const save = (performance.now() - before) / iterations
    verify(iterations - 1)
    return { mount, save }
}
