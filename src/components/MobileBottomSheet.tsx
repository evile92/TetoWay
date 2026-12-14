import { ChevronDown, ChevronUp, Compass, Route } from 'lucide-react';
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
  TouchEvent as ReactTouchEvent,
} from 'react';
import { useEffect, useRef, useState } from 'react';
import { TRANSLATIONS } from '../i18n';
import type { AppMode, Lang, SheetSnap } from '../types/transit';
import { ContactFooter } from './ContactFooter';
import { OfflineMapButton } from './OfflineMapButton';

interface MobileBottomSheetProps {
  lang: Lang;
  mode: AppMode;
  onChangeMode: (mode: AppMode) => void;
  snap: SheetSnap;
  onChangeSnap: (snap: SheetSnap) => void;
  offlineSupported: boolean;
  isOfflineCached: boolean;
  onOpenOfflineModal: () => void;
  onOpenReport: () => void;
  rideHeader?: ReactNode;
  children: ReactNode;
}

function getSnapTransform(snap: SheetSnap): string {
  if (snap === 'expanded') return 'translate3d(0, 0, 0)';
  if (snap === 'half') return 'translate3d(0, 36dvh, 0)';
  return 'translate3d(0, calc(84dvh - 76px), 0)';
}

function findScrollableAncestor(
  target: EventTarget | null,
  boundary: HTMLElement,
): HTMLElement | 'form' | null {
  let el: Element | null = target instanceof Element ? target : null;
  while (el && el !== boundary) {
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return 'form';
    }
    if (el instanceof HTMLElement && el.scrollHeight > el.clientHeight + 2) {
      const overflowY = window.getComputedStyle(el).overflowY;
      if (overflowY === 'auto' || overflowY === 'scroll') {
        return el;
      }
    }
    el = el.parentElement;
  }
  return null;
}

export function MobileBottomSheet({
  lang,
  mode,
  onChangeMode,
  snap,
  onChangeSnap,
  offlineSupported,
  isOfflineCached,
  onOpenOfflineModal,
  onOpenReport,
  rideHeader,
  children,
}: MobileBottomSheetProps) {
  const t = TRANSLATIONS[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const dragStartY = useRef<number | null>(null);
  const dragBaseYRef = useRef<number>(0);
  const dragPointerId = useRef<number | null>(null);
  const isDraggingRef = useRef(false);
  const suppressNextClickRef = useRef(false);
  const bodyTouchStartY = useRef<number | null>(null);
  const bodyTouchStartX = useRef<number | null>(null);
  const bodyScrollElRef = useRef<HTMLElement | null>(null);
  const [delayedExpanded, setDelayedExpanded] = useState(snap === 'expanded');
  const useCompactPadding = snap !== 'expanded' && !delayedExpanded;

  useEffect(() => {
    const isExpanded = snap === 'expanded';
    if (isExpanded === delayedExpanded) return;
    const id = window.setTimeout(
      () => setDelayedExpanded(isExpanded),
      isExpanded ? 0 : 210,
    );
    return () => window.clearTimeout(id);
  }, [snap, delayedExpanded]);

  function getMaxCollapsedY(): number {
    const sheetHeight = sheetRef.current?.offsetHeight ?? Math.round(window.innerHeight * 0.84);
    return Math.max(0, sheetHeight - 76);
  }

  function releaseCapture(e: ReactPointerEvent<HTMLDivElement>) {
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore pointer capture release errors
    }
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    dragStartY.current = e.clientY;
    dragBaseYRef.current =
      snap === 'expanded'
        ? 0
        : snap === 'half'
          ? Math.round(window.innerHeight * 0.36)
          : getMaxCollapsedY();
    dragPointerId.current = e.pointerId;
    isDraggingRef.current = false;
    suppressNextClickRef.current = false;
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (dragStartY.current === null || e.pointerId !== dragPointerId.current) return;
    const deltaY = e.clientY - dragStartY.current;

    if (!isDraggingRef.current) {
      if (Math.abs(deltaY) < 8) return;
      isDraggingRef.current = true;
      suppressNextClickRef.current = true;
      if (sheetRef.current) {
        sheetRef.current.style.transition = 'none';
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore pointer capture errors on unsupported synthetic events
      }
    }

    if (sheetRef.current) {
      const maxY = getMaxCollapsedY();
      const nextY = Math.min(maxY, Math.max(0, dragBaseYRef.current + deltaY));
      sheetRef.current.style.transform = `translate3d(0, ${nextY}px, 0)`;
    }
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (dragStartY.current === null || e.pointerId !== dragPointerId.current) return;
    releaseCapture(e);
    const deltaY = e.clientY - dragStartY.current;
    const wasDragging = isDraggingRef.current;

    dragStartY.current = null;
    dragPointerId.current = null;
    isDraggingRef.current = false;

    let targetSnap: SheetSnap = snap;
    if (wasDragging && Math.abs(deltaY) >= 20) {
      const fullJumpThreshold = window.innerHeight * 0.45;
      if (deltaY < -fullJumpThreshold && snap === 'collapsed') {
        targetSnap = 'expanded';
      } else if (deltaY < -20) {
        if (snap === 'collapsed') targetSnap = 'half';
        else if (snap === 'half') targetSnap = 'expanded';
      } else if (deltaY > fullJumpThreshold && snap === 'expanded') {
        targetSnap = 'collapsed';
      } else if (deltaY > 20) {
        if (snap === 'expanded') targetSnap = 'half';
        else if (snap === 'half') targetSnap = 'collapsed';
      }
    }

    if (sheetRef.current) {
      sheetRef.current.style.transition = '';
      sheetRef.current.style.transform = getSnapTransform(targetSnap);
    }

    if (targetSnap !== snap) {
      onChangeSnap(targetSnap);
    }
  }

  function handlePointerCancel(e: ReactPointerEvent<HTMLDivElement>) {
    releaseCapture(e);
    dragStartY.current = null;
    dragPointerId.current = null;
    isDraggingRef.current = false;
    suppressNextClickRef.current = false;
    if (sheetRef.current) {
      sheetRef.current.style.transition = '';
      sheetRef.current.style.transform = getSnapTransform(snap);
    }
  }

  function handleHeaderClickCapture(e: ReactMouseEvent<HTMLDivElement>) {
    if (!suppressNextClickRef.current) return;
    suppressNextClickRef.current = false;
    e.preventDefault();
    e.stopPropagation();
  }

  function handleBodyTouchStart(e: ReactTouchEvent<HTMLDivElement>) {
    if (e.touches.length !== 1) {
      bodyTouchStartY.current = null;
      bodyTouchStartX.current = null;
      bodyScrollElRef.current = null;
      return;
    }
    const scrollable = findScrollableAncestor(e.target, e.currentTarget);
    if (scrollable === 'form' || (scrollable !== null && scrollable.scrollTop > 2)) {
      bodyTouchStartY.current = null;
      bodyTouchStartX.current = null;
      bodyScrollElRef.current = null;
      return;
    }
    bodyScrollElRef.current = scrollable;
    bodyTouchStartY.current = e.touches[0].clientY;
    bodyTouchStartX.current = e.touches[0].clientX;
  }

  function handleBodyTouchEnd(e: ReactTouchEvent<HTMLDivElement>) {
    if (
      bodyTouchStartY.current === null ||
      bodyTouchStartX.current === null ||
      e.changedTouches.length === 0
    ) {
      return;
    }
    const scrollEl = bodyScrollElRef.current;
    const deltaY = e.changedTouches[0].clientY - bodyTouchStartY.current;
    const deltaX = e.changedTouches[0].clientX - bodyTouchStartX.current;
    bodyTouchStartY.current = null;
    bodyTouchStartX.current = null;
    bodyScrollElRef.current = null;

    if (Math.abs(deltaY) <= Math.abs(deltaX) * 1.2) return;

    const fullJumpThreshold = window.innerHeight * 0.45;

    if (scrollEl !== null) {
      if (deltaY > 55 && scrollEl.scrollTop <= 2) {
        if (deltaY > fullJumpThreshold && snap === 'expanded') {
          onChangeSnap('collapsed');
        } else if (snap === 'expanded') {
          onChangeSnap('half');
        } else if (snap === 'half') {
          onChangeSnap('collapsed');
        }
      }
      return;
    }

    if (deltaY < -35 && snap === 'half') {
      onChangeSnap('expanded');
    } else if (deltaY > fullJumpThreshold && snap === 'expanded') {
      onChangeSnap('collapsed');
    } else if (deltaY > 45) {
      if (snap === 'expanded') onChangeSnap('half');
      else if (snap === 'half') onChangeSnap('collapsed');
    }
  }

  function handleBodyTouchCancel() {
    bodyTouchStartY.current = null;
    bodyTouchStartX.current = null;
    bodyScrollElRef.current = null;
  }

  function cycleSnap() {
    if (snap === 'collapsed') onChangeSnap('half');
    else if (snap === 'half') onChangeSnap('expanded');
    else onChangeSnap('collapsed');
  }

  return (
    <div
      ref={sheetRef}
      dir={dir}
      data-testid="mobile-bottom-sheet"
      style={{ transform: getSnapTransform(snap) }}
      className="md:hidden fixed bottom-0 inset-x-0 z-30 h-[84dvh] bg-white dark:bg-[#081828] border-t border-[#DCE6EE] dark:border-[#183550] rounded-t-xl shadow-lg flex flex-col will-change-transform [contain:layout_style] transition-transform duration-200 ease-out"
    >
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onClickCapture={handleHeaderClickCapture}
        className="shrink-0 px-3.5 pt-2 pb-2 border-b border-[#DCE6EE] dark:border-[#183550] touch-none"
      >
        <div className="flex justify-center mb-1.5">
          <div className="w-9 h-1 rounded-full bg-[#C4D6E2] dark:bg-[#1B3B59]" />
        </div>

        <div className="flex items-center justify-between gap-2">
          {rideHeader ? (
            <div className="min-w-0 flex-1">{rideHeader}</div>
          ) : mode === 'editor' ? (
            <div className="text-xs font-semibold text-amber-700 dark:text-amber-300 px-1">
              {t.editor.bannerTitle}
            </div>
          ) : (
            <div className="inline-flex items-center bg-[#F2F7FA] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => {
                  onChangeMode('explorer');
                  if (snap === 'collapsed') onChangeSnap('half');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'explorer'
                    ? 'bg-white dark:bg-[#081828] text-[#041626] dark:text-[#EFF6FA] shadow-xs'
                    : 'text-[#526D82] dark:text-[#85A3BC]'
                }`}
              >
                <Compass className="w-3.5 h-3.5 text-[#0155A6] dark:text-[#34D399]" strokeWidth={1.75} />
                <span>{t.nav.explorer}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeMode('planner');
                  if (snap === 'collapsed') onChangeSnap('half');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'planner'
                    ? 'bg-white dark:bg-[#081828] text-[#041626] dark:text-[#EFF6FA] shadow-xs'
                    : 'text-[#526D82] dark:text-[#85A3BC]'
                }`}
              >
                <Route className="w-3.5 h-3.5 text-[#01A069] dark:text-[#38BDF8]" strokeWidth={1.75} />
                <span>{t.nav.planner}</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            {offlineSupported && !rideHeader && (
              <OfflineMapButton
                lang={lang}
                isCached={isOfflineCached}
                onClick={onOpenOfflineModal}
                testId="mobile-offline-map-btn"
              />
            )}

            {snap === 'half' && (
              <button
                type="button"
                onClick={() => onChangeSnap('collapsed')}
                aria-label={t.sheet.collapse}
                title={t.sheet.collapse}
                data-testid="mobile-sheet-collapse"
                className="p-1.5 rounded-lg bg-[#F2F7FA] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] text-[#526D82] dark:text-[#85A3BC] hover:text-[#041626] dark:hover:text-[#EFF6FA] cursor-pointer"
              >
                <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            )}

            <button
              type="button"
              onClick={cycleSnap}
              aria-label={snap === 'expanded' ? t.sheet.collapse : t.sheet.expand}
              data-testid="mobile-sheet-toggle"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F2F7FA] dark:bg-[#0D2236] border border-[#DCE6EE] dark:border-[#183550] text-xs font-medium text-[#041626] dark:text-[#EFF6FA] cursor-pointer"
            >
              {snap === 'expanded' ? (
                <>
                  <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{t.sheet.collapse}</span>
                </>
              ) : (
                <>
                  <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{t.sheet.expand}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <div
        aria-hidden={snap === 'collapsed'}
        className={`flex-1 min-h-0 flex flex-col ${
          snap === 'collapsed' ? 'pointer-events-none' : 'pointer-events-auto'
        } ${useCompactPadding ? 'pb-[36dvh]' : ''}`}
      >
        <div
          onTouchStart={handleBodyTouchStart}
          onTouchEnd={handleBodyTouchEnd}
          onTouchCancel={handleBodyTouchCancel}
          className="flex-1 min-h-0 overflow-hidden"
        >
          {children}
        </div>
        <ContactFooter
          lang={lang}
          onOpenReport={onOpenReport}
          className="pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
        />
      </div>
    </div>
  );
}
