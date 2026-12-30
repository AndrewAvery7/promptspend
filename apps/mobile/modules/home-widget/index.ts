import { requireOptionalNativeModule } from 'expo';

/** Null on the website preview, in tests, and in a store build made before the widgets. */
const native = requireOptionalNativeModule<{ show: (data: string) => void }>('HomeWidget');

export const hasHomeWidgets = native !== null;

/** Keeps what the widgets show on this phone, and redraws them. */
export function showOnHomeWidgets(data: string): void {
  native?.show(data);
}
