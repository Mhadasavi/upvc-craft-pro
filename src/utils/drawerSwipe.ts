import { useEffect, useRef, useState } from 'react';
import { hasBlockingDrawerOverlay } from './backNavigation';

export interface DrawerOpenSwipeParams {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  viewportWidth: number;
  durationMs?: number;
}

export interface DrawerCloseSwipeParams {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  durationMs?: number;
}

/**
 * Computes the generous left-edge touch start zone on mobile screens so users
 * can start swipes slightly inward (avoiding Android OS edge-back interception).
 */
export function getDrawerSwipeEdgeWidth(viewportWidth: number): number {
  return Math.min(120, Math.max(96, Math.round(viewportWidth * 0.3)));
}

/**
 * Computes the rendered mobile drawer width (w-72 capped at 82vw).
 */
export function getMobileDrawerWidth(viewportWidth: number): number {
  return Math.min(288, Math.round(viewportWidth * 0.82));
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Evaluates whether a released left-to-right swipe should settle the mobile drawer open.
 */
export function evaluateDrawerOpenSwipe({
  startX,
  startY,
  endX,
  endY,
  viewportWidth,
  durationMs = 250,
}: DrawerOpenSwipeParams): boolean {
  if (viewportWidth >= 768) return false;
  const edgeLimit = getDrawerSwipeEdgeWidth(viewportWidth);
  if (startX > edgeLimit) return false;
  const dx = endX - startX;
  const dy = Math.abs(endY - startY);
  if (dx <= 0 || dx < dy * 1.25) return false;

  const drawerWidth = Math.max(180, getMobileDrawerWidth(viewportWidth));
  const progress = dx / drawerWidth;
  const velocityPxPerMs = dx / Math.max(1, durationMs);
  return progress >= 0.34 || (dx >= 48 && velocityPxPerMs >= 0.3);
}

/**
 * Evaluates whether a released right-to-left swipe should settle an open drawer closed.
 */
export function evaluateDrawerCloseSwipe({
  startX,
  startY,
  endX,
  endY,
  durationMs = 250,
}: DrawerCloseSwipeParams): boolean {
  const dx = endX - startX;
  const dy = Math.abs(endY - startY);
  if (dx >= 0 || Math.abs(dx) < dy * 1.25) return false;

  const velocityPxPerMs = Math.abs(dx) / Math.max(1, durationMs);
  return Math.abs(dx) >= 84 || (Math.abs(dx) >= 48 && velocityPxPerMs >= 0.3);
}

/**
 * Skips swipe interception when touch begins inside text inputs, signature canvases,
 * modals, or horizontally scrollable tables/carousels.
 */
export function shouldIgnoreDrawerSwipeTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }

  let current: HTMLElement | null = target;
  while (current) {
    const tag = current.tagName;
    if (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      tag === 'CANVAS' ||
      tag === 'OPTION'
    ) {
      return true;
    }

    if (
      current.dataset.noDrawerSwipe === 'true' ||
      current.getAttribute('role') === 'dialog' ||
      current.getAttribute('aria-modal') === 'true'
    ) {
      return true;
    }

    if (typeof window !== 'undefined' && current.scrollWidth > current.clientWidth + 4) {
      const style = window.getComputedStyle(current);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
        return true;
      }
    }

    current = current.parentElement;
  }

  return false;
}

function hasAnyVisibleDialog(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.querySelector('[role="dialog"], [aria-modal="true"]'));
}

/**
 * Tracks finger position live (returning dragProgress 0..1 while swiping) so the
 * mobile Sidebar glides pixel-for-pixel with the user's finger before easing open/closed.
 */
export function useDrawerEdgeSwipe(options: {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}): number | null {
  const { isOpen, onOpen, onClose } = options;
  const [dragProgress, setDragProgress] = useState<number | null>(null);

  const isOpenRef = useRef(isOpen);
  const onOpenRef = useRef(onOpen);
  const onCloseRef = useRef(onClose);

  isOpenRef.current = isOpen;
  onOpenRef.current = onOpen;
  onCloseRef.current = onClose;

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let active = false;
    let mode: 'opening' | 'closing' = 'opening';
    let axisLock: 'none' | 'horizontal' | 'vertical' = 'none';
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let lastX = 0;
    let lastY = 0;
    let lastProgress = 0;

    const reset = () => {
      active = false;
      axisLock = 'none';
      setDragProgress(null);
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (window.innerWidth >= 768 || e.touches.length !== 1) {
        reset();
        return;
      }
      const touch = e.touches[0];

      if (!isOpenRef.current) {
        if (hasBlockingDrawerOverlay() || hasAnyVisibleDialog()) {
          reset();
          return;
        }
        if (shouldIgnoreDrawerSwipeTarget(e.target)) {
          reset();
          return;
        }
        if (touch.clientX > getDrawerSwipeEdgeWidth(window.innerWidth)) {
          reset();
          return;
        }
        mode = 'opening';
        lastProgress = 0;
      } else {
        mode = 'closing';
        lastProgress = 1;
      }

      active = true;
      axisLock = 'none';
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = Date.now();
      lastX = touch.clientX;
      lastY = touch.clientY;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!active || e.touches.length !== 1) return;
      const touch = e.touches[0];
      lastX = touch.clientX;
      lastY = touch.clientY;

      const dx = lastX - startX;
      const dy = Math.abs(lastY - startY);

      if (axisLock === 'none') {
        if (Math.abs(dx) < 8 && dy < 8) return;
        if (dy > Math.abs(dx) * 1.4) {
          axisLock = 'vertical';
          active = false;
          setDragProgress(null);
          return;
        }
        if (mode === 'opening' && dx <= 0) {
          active = false;
          setDragProgress(null);
          return;
        }
        axisLock = 'horizontal';
      }

      if (axisLock !== 'horizontal') return;

      const drawerWidth = Math.max(180, getMobileDrawerWidth(window.innerWidth));
      const progress =
        mode === 'opening' ? clamp01(dx / drawerWidth) : clamp01(1 + dx / drawerWidth);
      lastProgress = progress;
      setDragProgress(progress);
    };

    const handleTouchEnd = () => {
      if (!active) {
        reset();
        return;
      }
      const wasHorizontal = axisLock === 'horizontal';
      const durationMs = Math.max(1, Date.now() - startTime);
      const dx = lastX - startX;
      const velocityPxPerMs = Math.abs(dx) / durationMs;

      reset();
      if (!wasHorizontal) return;

      if (mode === 'opening') {
        if (
          !hasBlockingDrawerOverlay() &&
          !hasAnyVisibleDialog() &&
          (lastProgress >= 0.34 || (dx >= 48 && velocityPxPerMs >= 0.3))
        ) {
          onOpenRef.current();
        }
      } else {
        if (lastProgress <= 0.66 || (dx <= -48 && velocityPxPerMs >= 0.3)) {
          onCloseRef.current();
        }
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', reset, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', reset);
    };
  }, []);

  return dragProgress;
}
