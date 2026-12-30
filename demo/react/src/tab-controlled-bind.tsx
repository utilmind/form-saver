import { useFormSaver } from 'form-saver-react'
import { type ChangeEvent, useCallback, useMemo } from 'react'

import {
    DebugPanel,
    type DemoSettings,
    emptySettings,
    initialSettings,
    type RegisterDemoTabSave,
    STORAGE_KEYS,
    useRegisterDemoTabSave,
    useStorageDebug,
    ValueActions
} from './demo-shared'

interface ControlledBindTabProps {
    registerSave: RegisterDemoTabSave
}

export const ControlledBindTab = ({ registerSave }: ControlledBindTabProps) => {
    const storageKey = STORAGE_KEYS['controlled-bind']
    const { savedJson, refreshSavedJson, handleFormSaved } =
        useStorageDebug<DemoSettings>(storageKey)

    const form = useFormSaver<DemoSettings>({
        storageKey,
        initialValues: initialSettings,
        mergeUnknownKeys: true,
        urlHash: { writeEmpty: true },
        onRestore: refreshSavedJson,
        onSave: handleFormSaved,
        onError: (error: unknown): void => {
            console.error('FormSaver controlled demo error:', error)
        }
    })

    const statusText = useMemo((): string => {
        if (!form.hasRestored) {
            return 'Restoring saved controlled values...'
        }

        return 'Controlled fields use resetValues(emptySettings) to clear and resetValues() to restore defaults. Both actions save the result.'
    }, [form.hasRestored])

    const handleResultsPerPageChange = useCallback(
        (event: ChangeEvent<HTMLInputElement>): void => {
            const nextValue = event.target.valueAsNumber

            form.setValue('resultsPerPage', Number.isFinite(nextValue) ? nextValue : '')
        },
        [form]
    )

    const handleClearValues = useCallback((): void => {
        form.resetValues(emptySettings)
        form.saveForm()
    }, [form])

    const handleResetValues = useCallback((): void => {
        form.resetValues()
        form.saveForm()
    }, [form])

    const handleClearStorage = useCallback((): void => {
        form.clearStoredValues()
        form.clearUrlHashValues()
        refreshSavedJson()
    }, [form, refreshSavedJson])

    const handleSaveNow = useCallback((): void => {
        form.saveForm()
        refreshSavedJson()
    }, [form, refreshSavedJson])

    useRegisterDemoTabSave(registerSave, handleSaveNow)

    return (
        <section className="tab-content">
            <div className="status-row">
                <span>{statusText}</span>
            </div>
            <section className="layout-grid">
                <form
                    className="settings-card"
                    onSubmit={(event) => {
                        event.preventDefault()
                    }}
                >
                    <ValueActions onClear={handleClearValues} onReset={handleResetValues} />
                    <div className="form-row">
                        <label htmlFor="searchQuery">Search query</label>
                        <input
                            id="searchQuery"
                            type="text"
                            placeholder="Type something..."
                            {...form.bind.text('searchQuery')}
                        />
                    </div>

                    <div className="form-row checkbox-row">
                        <label>
                            <input type="checkbox" {...form.bind.checkbox('emailNotifications')} />
                            Enable email notifications
                        </label>
                    </div>

                    <fieldset className="form-row radio-group">
                        <legend>Mode</legend>
                        <label>
                            <input type="radio" {...form.bind.radio('mode', 'basic')} />
                            Basic
                        </label>
                        <label>
                            <input type="radio" {...form.bind.radio('mode', 'advanced')} />
                            Advanced
                        </label>
                        <label>
                            <input type="radio" {...form.bind.radio('mode', 'expert')} />
                            Expert
                        </label>
                    </fieldset>

                    <div className="form-row">
                        <label htmlFor="density">Density</label>
                        <select id="density" {...form.bind.select('density')}>
                            <option value="" hidden></option>
                            <option value="comfortable">Comfortable</option>
                            <option value="compact">Compact</option>
                            <option value="dense">Dense</option>
                        </select>
                    </div>

                    <div className="form-row">
                        <label htmlFor="tags">Tags</label>
                        <select id="tags" size={4} {...form.bind.multiSelect('tags')}>
                            <option value="alpha">Alpha</option>
                            <option value="beta">Beta</option>
                            <option value="gamma">Gamma</option>
                            <option value="delta">Delta</option>
                        </select>
                        <small>Hold Ctrl/Cmd to select multiple values.</small>
                    </div>

                    <div className="form-row">
                        <label htmlFor="resultsPerPage">Results per page</label>
                        <input
                            id="resultsPerPage"
                            type="number"
                            min="1"
                            max="100"
                            value={form.values.resultsPerPage}
                            onChange={handleResultsPerPageChange}
                        />
                    </div>

                    <div className="form-row">
                        <label htmlFor="notes">Notes</label>
                        <textarea
                            id="notes"
                            rows={5}
                            placeholder="Write a note..."
                            {...form.bind.textarea('notes')}
                        />
                    </div>

                    <div className="button-row">
                        <button type="button" onClick={handleSaveNow}>
                            Save now
                        </button>
                        <button
                            type="button"
                            className="danger-button"
                            onClick={handleClearStorage}
                        >
                            Delete saved data
                        </button>
                    </div>
                    <small>Deleting saved data leaves the fields unchanged.</small>
                </form>

                <DebugPanel
                    title="Controlled debug"
                    storageKey={storageKey}
                    restoredAt={form.restoredAt}
                    lastSavedAt={form.lastSavedAt}
                    stateLabel="Current React state"
                    currentState={form.values}
                    savedJson={savedJson}
                />
            </section>
        </section>
    )
}
