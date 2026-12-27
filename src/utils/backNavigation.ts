import { useEffect, useRef } from 'react';
import type { NavTab } from '../components/layout/Sidebar';

// Module-level LIFO overlay dismissal stack (drawers, bottom sheets, modals, popovers)
interface BackOverlayEntry {
  id: number;
  dismiss: () => void;
  blocksDrawerSwipe: boolean;
}

export interface RegisterBackDismissOptions {
  blocksDrawerSwipe?: boolean;
}

let nextOverlayEntryId = 1;
const activeOverlayStack: BackOverlayEntry[] = [];

export const DOUBLE_BACK_EXIT_WINDOW_MS = 2000;

/**
 * Registers an open modal/drawer/sheet handler on the LIFO Android Back stack.
 * Returns a cleanup callback that unregisters the handler.
 */
export function registerBackDismissHandler(
  dismiss: () => void,
  options?: RegisterBackDismissOptions
): () => void {
  const id = nextOverlayEntryId++;
  const blocksDrawerSwipe = options?.blocksDrawerSwipe !== false;
  activeOverlayStack.push({ id, dismiss, blocksDrawerSwipe });
  return () => {
    const idx = activeOverlayStack.findIndex((entry) => entry.id === id);
    if (idx !== -1) {
      activeOverlayStack.splice(idx, 1);
    }
  };
}

/**
 * Dismisses the topmost active overlay/modal/drawer if any exists.
 * Returns true if an overlay handled the back press.
 */
export function dismissTopOverlayIfAny(): boolean {
  if (activeOverlayStack.length === 0) {
    return false;
  }
  const top = activeOverlayStack[activeOverlayStack.length - 1];
  top.dismiss();
  return true;
}

/**
 * Returns true if any modal, sheet, popover, or mobile drawer is currently registered as open.
 */
export function hasActiveBackOverlay(): boolean {
  return activeOverlayStack.length > 0;
}

/**
 * Returns true only for overlays (modals/sheets/menus/drawer) that should prevent
 * opening the navigation drawer by swiping from the left edge. Step-history handlers
 * opt out via `blocksDrawerSwipe: false` so users can still swipe open navigation on
 * multi-step quotation and invoice pages.
 */
export function hasBlockingDrawerOverlay(): boolean {
  return activeOverlayStack.some((entry) => entry.blocksDrawerSwipe);
}

/** Test-only helper to clear any lingering overlay handlers between assertions. */
export function _resetBackOverlayStackForTest(): void {
  activeOverlayStack.length = 0;
}

/**
 * React hook to automatically register an open overlay/modal/sheet for hardware Back dismissal.
 */
export function useRegisterBackDismiss(
  isOpen: boolean,
  onDismiss: () => void,
  options?: RegisterBackDismissOptions
): void {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const blocksDrawerSwipe = options?.blocksDrawerSwipe !== false;

  useEffect(() => {
    if (!isOpen) return;
    return registerBackDismissHandler(() => onDismissRef.current(), { blocksDrawerSwipe });
  }, [isOpen, blocksDrawerSwipe]);
}

let activeScrollLockCount = 0;
let savedHtmlOverflow = '';
let savedBodyOverflow = '';
let savedBodyOverscroll = '';

/**
 * Reference-counted page scroll lock for open modals/sheets.
 * Locks both <html> and <body> (preventing mobile/Android swipe-scroll behind backdrops)
 * and restores prior styles cleanly only when the last open modal closes.
 */
export function useBodyScrollLock(isLocked: boolean): void {
  useEffect(() => {
    if (!isLocked || typeof document === 'undefined') return;
    const html = document.documentElement;
    const body = document.body;
    if (activeScrollLockCount === 0) {
      savedHtmlOverflow = html.style.overflow;
      savedBodyOverflow = body.style.overflow;
      savedBodyOverscroll = body.style.overscrollBehavior;
      html.style.overflow = 'hidden';
      body.style.overflow = 'hidden';
      body.style.overscrollBehavior = 'contain';
    }
    activeScrollLockCount++;
    return () => {
      activeScrollLockCount = Math.max(0, activeScrollLockCount - 1);
      if (activeScrollLockCount === 0) {
        html.style.overflow = savedHtmlOverflow;
        body.style.overflow = savedBodyOverflow;
        body.style.overscrollBehavior = savedBodyOverscroll;
      }
    };
  }, [isLocked]);
}

/**
 * Pushes a caller tab onto the route back stack for normal non-commit navigation.
 * Navigating to 'dashboard' clears the history stack so Dashboard stays the root hub.
 */
export function pushTabToHistory(
  history: readonly NavTab[],
  fromTab: NavTab,
  toTab: NavTab
): NavTab[] {
  if (fromTab === toTab) {
    return [...history];
  }
  if (toTab === 'dashboard') {
    return [];
  }
  const last = history[history.length - 1];
  if (last === fromTab) {
    return [...history];
  }
  return [...history, fromTab].slice(-20);
}

/**
 * Updates back history after a terminal save/issue commit (e.g., saving a Quotation -> 'quotations',
 * saving/issuing an Invoice -> 'invoices'). Pops the creation/editing form out of history so
 * pressing Back from the post-save directory goes cleanly to Dashboard (Home), NEVER back into
 * a cleared creation form.
 */
export function replaceHistoryAfterCommit(
  _history: readonly NavTab[],
  targetTab: 'quotations' | 'invoices'
): NavTab[] {
  // Root hub ('dashboard') backs the post-commit target directory cleanly.
  return targetTab ? ['dashboard'] : [];
}

/**
 * Resolves the next destination tab when Android Back is pressed on a non-overlay screen.
 */
export function resolveBackTab(
  history: readonly NavTab[],
  currentTab: NavTab
): {
  nextTab: NavTab;
  nextHistory: NavTab[];
  atRootDashboard: boolean;
} {
  if (currentTab === 'dashboard') {
    return { nextTab: 'dashboard', nextHistory: [], atRootDashboard: true };
  }

  const trimmed = [...history];
  while (trimmed.length > 0 && trimmed[trimmed.length - 1] === currentTab) {
    trimmed.pop();
  }

  if (trimmed.length === 0) {
    return { nextTab: 'dashboard', nextHistory: [], atRootDashboard: false };
  }

  const previous = trimmed.pop()!;
  return {
    nextTab: previous,
    nextHistory: previous === 'dashboard' ? [] : trimmed,
    atRootDashboard: false,
  };
}

/**
 * Evaluates double-Back exit behavior on Dashboard within DOUBLE_BACK_EXIT_WINDOW_MS.
 */
export function evaluateDashboardExit(
  lastBackTimestamp: number,
  nowTimestamp: number
): { shouldExit: boolean; nextLastBackTimestamp: number } {
  if (lastBackTimestamp > 0 && nowTimestamp - lastBackTimestamp <= DOUBLE_BACK_EXIT_WINDOW_MS) {
    return { shouldExit: true, nextLastBackTimestamp: 0 };
  }
  return { shouldExit: false, nextLastBackTimestamp: nowTimestamp };
}
