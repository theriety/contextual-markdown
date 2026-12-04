import { isRecord } from './record';

/**
 * validates paired body codecs before either processing direction starts
 * @param adapters optional ordered semantic registration record
 * @throws {TypeError} when a registration is incomplete or malformed
 */
export function validateAdapters(adapters: unknown): void {
  if (adapters === undefined) {
    return;
  }
  if (!isRecord(adapters)) {
    throw new TypeError('Adapters must be a semantic type record.');
  }
  for (const [type, adapter] of Object.entries(adapters)) {
    if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(type) || !isRecord(adapter)) {
      throw new TypeError('Invalid adapter registration.');
    }
    if (
      adapter.kind !== undefined &&
      (typeof adapter.kind !== 'string' ||
        !/^[A-Za-z][A-Za-z0-9_-]*$/.test(adapter.kind))
    ) {
      throw new TypeError('Invalid adapter namespace.');
    }
    if (
      adapter.custom !== undefined &&
      (!isRecord(adapter.custom) ||
        typeof adapter.custom.parse !== 'function' ||
        typeof adapter.custom.stringify !== 'function')
    ) {
      throw new TypeError(
        'Custom adapters require paired parse and stringify methods.',
      );
    }
  }
}
