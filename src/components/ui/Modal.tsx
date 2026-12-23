import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

type ModalProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  /** 처리 중처럼 닫으면 안 되는 동안 true. 바깥 클릭·Esc·닫기 버튼을 모두 막는다. */
  closeDisabled?: boolean;
  children: ReactNode;
  maxWidthClassName?: string;
};

/**
 * 내용이 있는 작업용 창. 좁은 화면에서는 아래에서 올라오고, 넓은 화면에서는 가운데에 뜬다.
 * 예/아니오만 묻는 확인은 ConfirmModal(useConfirm)을 쓴다.
 */
export default function Modal({
  open,
  title,
  onClose,
  closeDisabled = false,
  children,
  maxWidthClassName = 'sm:max-w-lg',
}: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !closeDisabled) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closeDisabled, onClose, open]);

  if (typeof document === 'undefined' || !open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:px-4">
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-black/40 backdrop-blur-[1px]"
        onClick={closeDisabled ? undefined : onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={[
          'relative flex max-h-[90dvh] w-full flex-col rounded-t-3xl border border-slate-200 bg-white shadow-xl outline-none sm:rounded-3xl',
          maxWidthClassName,
        ].join(' ')}
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
          <h2 id={titleId} className="text-lg font-bold text-slate-900">
            {title}
          </h2>
          <button
            type="button"
            aria-label="닫기"
            onClick={onClose}
            disabled={closeDisabled}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto px-5 pb-5 pt-4 sm:px-6 sm:pb-6">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
