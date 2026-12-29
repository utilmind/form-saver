/**
 * Focused-control autosave for controlled React state. DOM forms use the core controller.
 *
 * A timer starts after the first unsaved edit and is not restarted by
 * every keypress. This allows long-running edits to be persisted periodically
 * without writing storage continuously. A successful regular save cancels the
 * pending autosave timer.
 */

import { useCallback, useEffect, useRef } from 'react'

interface UseFocusedControlAutosaveOptions {
    enabled: boolean
    autosaveMs: number
    isDirty: () => boolean
    save: () => void
}

type InputControl = HTMLInputElement | HTMLTextAreaElement

interface FocusedControlAutosaveResult {
    schedule: (control: InputControl) => void
    cancel: () => void
}

export const useFocusedControlAutosave = ({
    enabled,
    autosaveMs,
    isDirty,
    save
}: UseFocusedControlAutosaveOptions): FocusedControlAutosaveResult => {
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const controlRef = useRef<InputControl | null>(null)
    const isDirtyRef = useRef(isDirty)
    const saveRef = useRef(save)

    isDirtyRef.current = isDirty
    saveRef.current = save

    const cancel = useCallback((): void => {
        if (timerRef.current !== null) {
            clearTimeout(timerRef.current)
            timerRef.current = null
        }

        controlRef.current = null
    }, [])

    const schedule = useCallback(
        (control: InputControl): void => {
            if (!enabled || !Number.isFinite(autosaveMs) || autosaveMs <= 0) {
                return
            }

            if (timerRef.current !== null && controlRef.current === control) {
                return
            }

            cancel()
            controlRef.current = control
            timerRef.current = setTimeout(() => {
                timerRef.current = null
                const scheduledControl = controlRef.current
                controlRef.current = null

                if (
                    !scheduledControl ||
                    typeof document === 'undefined' ||
                    document.activeElement !== scheduledControl ||
                    !isDirtyRef.current()
                ) {
                    return
                }

                saveRef.current()
            }, autosaveMs)
        },
        [cancel, enabled, autosaveMs]
    )

    useEffect(() => cancel, [cancel])

    return {
        schedule,
        cancel
    }
}
