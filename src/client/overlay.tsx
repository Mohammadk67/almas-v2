import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from '@phosphor-icons/react';

interface OverlayContextValue {
  activeId: string | null;
  openOverlay: (id: string) => void;
  closeOverlay: () => void;
}

const OverlayContext = createContext<OverlayContextValue | null>(null);

export function OverlayProvider({ children }: { children: ReactNode }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const pushedHistoryRef = useRef(false);

  const closeOverlay = useCallback(() => {
    setActiveId(null);
    if (pushedHistoryRef.current) {
      pushedHistoryRef.current = false;
    }
  }, []);

  const openOverlay = useCallback((id: string) => {
    setActiveId(id);
    if (!pushedHistoryRef.current) {
      window.history.pushState({ almasOverlay: id }, '');
      pushedHistoryRef.current = true;
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      if (activeId !== null) {
        pushedHistoryRef.current = false;
        setActiveId(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeId !== null) {
        e.preventDefault();
        closeOverlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeId, closeOverlay]);

  return (
    <OverlayContext.Provider value={{ activeId, openOverlay, closeOverlay }}>
      {children}
    </OverlayContext.Provider>
  );
}

export function useOverlay(): OverlayContextValue {
  const ctx = useContext(OverlayContext);
  if (!ctx) throw new Error('useOverlay must be used within OverlayProvider');
  return ctx;
}

export function ManagedModal({
  id,
  title,
  children
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  const { activeId, closeOverlay } = useOverlay();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const isOpen = activeId === id;

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onCapturePointerDown = (e: PointerEvent) => {
      if (dialogRef.current && !dialogRef.current.contains(e.target as Node)) {
        e.stopPropagation();
        e.preventDefault();
        closeOverlay();
      }
    };

    document.addEventListener('pointerdown', onCapturePointerDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('pointerdown', onCapturePointerDown, true);
    };
  }, [isOpen, closeOverlay]);

  if (!isOpen) return null;

  return createPortal(
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="overlay-dialog" ref={dialogRef}>
        <div className="card-header" style={{ marginBottom: 14, paddingBottom: 10 }}>
          <div className="card-title">{title}</div>
          <button
            type="button"
            className="btn btn-outline btn-sm btn-icon"
            onClick={closeOverlay}
            aria-label="بستن"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}