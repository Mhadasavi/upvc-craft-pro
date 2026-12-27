import type { RefObject } from 'react';

export type FocusableFormElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/**
 * Smoothly scrolls a validation-failed input into center view on mobile/desktop
 * and moves keyboard focus to it without causing abrupt double-scroll jumps.
 */
export function focusInvalidField(ref: RefObject<FocusableFormElement | null>): void {
  const el = ref.current;
  if (!el) return;
  if (typeof el.focus === 'function') {
    try {
      el.focus({ preventScroll: true });
    } catch {
      el.focus();
    }
  }
  if (typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // Re-center after mobile soft keyboard opens and resizes the WebView viewport
    if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
      window.setTimeout(() => {
        if (ref.current && typeof ref.current.scrollIntoView === 'function') {
          ref.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 280);
    }
  }
}
