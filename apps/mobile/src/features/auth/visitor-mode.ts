import { useSyncExternalStore } from 'react';

let visitorEnabled = false;
const listeners = new Set<() => void>();

export function isVisitorMode(): boolean {
  return visitorEnabled;
}

export function setVisitorMode(enabled: boolean): void {
  if (visitorEnabled === enabled) return;
  visitorEnabled = enabled;
  listeners.forEach((listener) => listener());
}

export function useVisitorMode(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => visitorEnabled,
  );
}
