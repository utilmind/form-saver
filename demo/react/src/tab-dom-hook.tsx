import { type FormSaverValues, useFormSaver, useFormSaverDom } from 'form-saver-react'
import { type FormEvent, useCallback } from 'react'

import {
    CustomAddon,
    type CustomAddonSettings,
    DebugPanel,
    emptyCustomAddon,
    initialCustomAddon,
    logReset,
    type RegisterDemoTabSave,
    renderNativeSettingsControls,
    STORAGE_KEYS,
    useRegisterDemoTabSave,
    useStorageDebug,
    ValueActions
} from './demo-shared'

interface DomHookTabProps {
    registerSave: RegisterDemoTabSave
}

export const DomHookTab = ({ registerSave }: DomHookTabProps) => {
    const storageKey = STORAGE_KEYS['dom-hook']
    const { savedJson, refreshSavedJson, handleFormSaved } =
        useStorageDebug<FormSaverValues>(storageKey)

    const domForm = useFormSaverDom<HTMLFormElement>({
        storageKey,
        mergeUnknownKeys: true,
        urlHash: { writeEmpty: true },
        onRestore: refreshSavedJson,
        onSave: handleFormSaved,
        onError: (error: unknown): void => {
            console.error('FormSaver DOM hook demo error:', error)
        }
    })

    const customForm = useFormSaver<CustomAddonSettings>({
        storageKey,
        initialValues: initialCustomAddon,
        mergeUnknownKeys: true,
        urlHash: { writeEmpty: true },
        onRestore: refreshSavedJson,
        onSave: handleFormSaved,
        onError: (error: unknown): void => {
            console.error('FormSaver DOM hook custom bind error:', error)
        }
    })

    const handleSubmit = useCallback((event: FormEvent<HTMLFormElement>): void => {
        event.preventDefault()
    }, [])

    const handleSaveNow = useCallback((): void => {
        domForm.saveForm()
        customForm.saveForm()
        refreshSavedJson()
    }, [customForm, domForm, refreshSavedJson])

    const handleClearValues = useCallback((): void => {
        if (!domForm.clearValues()) {
            return
        }
        customForm.resetValues(emptyCustomAddon)
        customForm.saveForm()
    }, [customForm, domForm])

    const handleResetValues = useCallback((): void => {
        if (!domForm.resetValues()) {
            return
        }
        customForm.resetValues()
        customForm.saveForm()
    }, [customForm, domForm])

    const handleClearStorage = useCallback((): void => {
        // Cancel pending writes from both hooks sharing this draft.
        customForm.clearStoredValues()
        domForm.clearStoredValues()
        domForm.clearUrlHashValues()
        refreshSavedJson()
    }, [customForm, domForm, refreshSavedJson])

    useRegisterDemoTabSave(registerSave, handleSaveNow)

    return (
        <section className="tab-content">
            <div className="status-row">
                <span>
                    Use <code>clearValues()</code> to empty the native fields, then{' '}
                    <code>resetValues()</code> to restore City guide and the default selections.
                    Both actions save the result.
                </span>
            </div>
            <section className="layout-grid">
                <form
                    ref={domForm.ref}
                    className="settings-card"
                    onSubmit={handleSubmit}
                    onReset={logReset}
                >
                    <ValueActions onClear={handleClearValues} onReset={handleResetValues} />
                    {renderNativeSettingsControls('dom-hook')}
                    <CustomAddon form={customForm} />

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
                    title="DOM hook debug"
                    storageKey={storageKey}
                    restoredAt={domForm.restoredAt || customForm.restoredAt}
                    lastSavedAt={domForm.lastSavedAt || customForm.lastSavedAt}
                    stateLabel="Controlled add-on state"
                    currentState={customForm.values}
                    savedJson={savedJson}
                />
            </section>
        </section>
    )
}
