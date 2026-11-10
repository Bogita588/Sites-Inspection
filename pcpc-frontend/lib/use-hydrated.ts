import { useSyncExternalStore } from 'react';

const subscribeNever = (): (() => void) => () => {};

/**
 * False while the server-rendered page is still waking up in the browser, true once React is in
 * control. Forms stay disabled until then, so nothing typed on a slow phone connection is lost,
 * and a half-loaded form can never submit natively (which would put the password in the URL).
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribeNever, () => true, () => false);
}
