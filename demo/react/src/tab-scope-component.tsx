import {
    collectDomFormValues,
    FormSaverScope,
    type FormSaverValues,
    removeStoredForm,
    useFormSaver,
    type UseFormSaverDomResult,
    writeStoredForm
} from 'form-saver-react'
import { type FormEvent, useCallback, useRef } from 'react'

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

interface ScopeComponentTabProps {
    registerSave: RegisterDemoTabSave
}

export const ScopeComponentTab = ({ registerSave }: ScopeComponentTabProps) => {
    const storageKey = STORAGE_KEYS['scope-component']
    const actions = useRef<Pick<UseFormSaverDomResult, 'clearValues' | 'resetValues'>>(null)
    const formRef = useRef<HTMLFormElement | null>(null)
    const { savedJson, refreshSavedJson, handleFormSaved } =
        useStorageDebug<FormSaverValues>(storageKey)

    const customForm = useFormSaver<CustomAddonSettings>({
        storageKey,
        initialValues: initialCustomAddon,
        mergeUnknownKeys: true,
        urlHash: { writeEmpty: true },
        onRestore: refreshSavedJson,
        onSave: handleFormSaved,
        onError: (error: unknown): void => {
            console.error('FormSaver scope custom bind error:', error)
        }
    })

    const handleSubmit = useCallback((event: FormEvent<HTMLFormElement>): void => {
        event.preventDefault()
    }, [])

    const saveNativeControls = useCallback((): void => {
        const form = formRef.current

        if (form) {
            writeStoredForm(storageKey, collectDomFormValues(form), {
                mergeUnknownKeys: true
            })
        }
    }, [storageKey])

    const handleSaveNow = useCallback((): void => {
        saveNativeControls()
        customForm.saveForm()
        refreshSavedJson()
    }, [customForm, refreshSavedJson, saveNativeControls])

    const handleClearValues = useCallback((): void => {
        if (!actions.current?.clearValues()) {
            return
        }
        customForm.resetValues(emptyCustomAddon)
        customForm.saveForm()
    }, [customForm])

    const handleResetValues = useCallback((): void => {
        if (!actions.current?.resetValues()) {
            return
        }
        customForm.resetValues()
        customForm.saveForm()
    }, [customForm])

    const handleClearStorage = useCallback((): void => {
        removeStoredForm(storageKey)
        customForm.clearStoredValues()
        customForm.clearUrlHashValues()
        refreshSavedJson()
    }, [customForm, refreshSavedJson, storageKey])

    useRegisterDemoTabSave(registerSave, handleSaveNow)

    return (
        <section className="tab-content">
            <div className="status-row">
                <span>
                    The scope exposes <code>clearValues()</code> and <code>resetValues()</code>{' '}
                    through <code>actionsRef</code>. Try both and compare the saved JSON.
                </span>
            </div>
            <section className="layout-grid">
                <FormSaverScope
                    asChild
                    actionsRef={actions}
                    storageKey={storageKey}
                    mergeUnknownKeys
                    urlHash={{ writeEmpty: true }}
                    onRestore={refreshSavedJson}
                    onSave={handleFormSaved}
                    onError={(error: unknown): void => {
                        console.error('FormSaverScope demo error:', error)
                    }}
                >
                    <form
                        ref={formRef}
                        className="settings-card"
                        onSubmit={handleSubmit}
                        onReset={logReset}
                    >
                        <ValueActions onClear={handleClearValues} onReset={handleResetValues} />
                        {renderNativeSettingsControls('scope')}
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
                </FormSaverScope>

                <DebugPanel
                    title="Scope component debug"
                    storageKey={storageKey}
                    restoredAt={customForm.restoredAt}
                    lastSavedAt={customForm.lastSavedAt}
                    stateLabel="Controlled add-on state"
                    currentState={customForm.values}
                    savedJson={savedJson}
                />
            </section>
        </section>
    )
}
