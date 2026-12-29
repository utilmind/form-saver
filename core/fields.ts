// Field names are data, even when they match properties of Object.prototype.
export const hasField = (values: object, key: PropertyKey): boolean =>
    Object.prototype.hasOwnProperty.call(values, key)

export const fieldNames = <T extends object>(values: T): Array<Extract<keyof T, string>> =>
    Object.keys(values) as Array<Extract<keyof T, string>>

export const getField = <T extends object, K extends keyof T>(
    values: T,
    key: K
): T[K] | undefined => (hasField(values, key) ? values[key] : undefined)

export function setField<T extends object, K extends keyof T>(
    values: T,
    key: K,
    value: T[K]
): void {
    if (key === '__proto__') {
        // Bypass the inherited setter while keeping ordinary, mutable public objects.
        Object.defineProperty(values, key, {
            value,
            writable: true,
            enumerable: true,
            configurable: true
        })
    } else {
        values[key] = value
    }
}
