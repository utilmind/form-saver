import {
    type ControllerOptions,
    createDomController,
    type Destination,
    type DomController,
    type DomControls,
    type Draft
} from '../../core/domController.js'
import { resetDomControls } from '../../core/domControls.js'

export type { ControllerOptions, Draft } from '../../core/domController.js'

export interface FormSaverLite extends DomController {
    resetValues: () => Draft | null
    clearValues: () => Draft | null
    clearStoredValues: () => void
}

export function createInitializer<Options extends ControllerOptions, Extra extends object>(
    connect: (
        root: HTMLElement,
        options: Options,
        controls: DomControls
    ) => Destination & { methods: Extra; clear?: () => void }
) {
    type Saver = FormSaverLite & Extra
    const instances = new WeakMap<HTMLElement, Saver>()

    return function initFormSaver(target: HTMLElement | string, options: Options): Saver {
        const root =
            typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target
        if (!root) {
            throw new Error('FormSaver root not found')
        }
        const existing = instances.get(root)
        if (existing) {
            return existing
        }

        const saver = createDomController(root, options, (controls) => {
            const destination = connect(root, options, controls)
            let destroyed = false

            const reset = (clear: boolean) => {
                if (destroyed) {
                    return null
                }
                resetDomControls(root, options, clear)
                return controls.saveForm()
            }

            return {
                save: destination.save,
                load: destination.load,
                methods: {
                    ...destination.methods,
                    resetValues: () => reset(false),
                    clearValues: () => reset(true),
                    clearStoredValues() {
                        if (!destroyed && destination.clear) {
                            controls.cancel()
                            destination.clear()
                        }
                    }
                },
                dispose() {
                    destroyed = true
                    destination.dispose?.()
                    instances.delete(root)
                }
            }
        })
        instances.set(root, saver)
        try {
            if (options.restoreOnInit !== false) {
                saver.loadForm()
            }
        } catch (error) {
            saver.destroy()
            throw error
        }
        return saver
    }
}
