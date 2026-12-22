import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info, TriangleAlert } from 'lucide-react';

type ConfirmModalProps = {
  open: boolean;
  title?: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  confirmDisabled?: boolean;
  verificationText?: string;
  onConfirm: () => void;
  onClose: () => void;
};

export default function ConfirmModal({ open, ...props }: ConfirmModalProps) {
  if (typeof document === 'undefined' || !open) return null;
  return <ConfirmDialog key={`${props.title}:${props.verificationText}`} {...props} />;
}

function ConfirmDialog({
  title = '확인',
  description,
  confirmText = '확인',
  cancelText = '취소',
  danger = false,
  confirmDisabled = false,
  verificationText,
  onConfirm,
  onClose,
}: Omit<ConfirmModalProps, 'open'>) {
  const id = useId();
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [verificationValue, setVerificationValue] = useState('');
  const blocked = confirmDisabled || (verificationText !== undefined && verificationValue !== verificationText);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab') {
        const controls = Array.from(dialogRef.current?.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button') ?? [])
          .filter((control) => !control.disabled);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    (inputRef.current ?? cancelButtonRef.current)?.focus();
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-black/40 backdrop-blur-[1px] transition-opacity"
        onClick={danger ? undefined : onClose}
      />
      <div
        role="dialog"
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-description` : undefined}
        className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl transition"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div
            className={[
              'mt-1 inline-flex h-9 w-9 items-center justify-center rounded-full',
              danger ? 'bg-rose-100 text-rose-600' : 'bg-sky-100 text-sky-600',
            ].join(' ')}
            aria-hidden="true"
          >
            {danger ? <TriangleAlert className="size-5" /> : <Info className="size-5" />}
          </div>
          <div>
            <div id={`${id}-title`} className="text-lg font-bold text-slate-900">
              {title}
            </div>
            {description && <p id={`${id}-description`} className="mt-2 whitespace-pre-line break-words text-sm text-slate-600">{description}</p>}
          </div>
        </div>
        {verificationText !== undefined && (
          <div className="mt-5 space-y-2">
            <label htmlFor={`${id}-verification`} className="block text-sm font-semibold text-slate-700">삭제할 공지 제목</label>
            <p id={`${id}-verification-hint`} className="break-words text-sm text-slate-600">{verificationText}</p>
            <input id={`${id}-verification`} ref={inputRef} value={verificationValue}
              onChange={(event) => setVerificationValue(event.target.value)} autoComplete="off"
              aria-describedby={`${id}-verification-hint`} placeholder="공지 제목을 그대로 입력"
              className="h-11 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            ref={cancelButtonRef}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={() => { if (!blocked) onConfirm(); }}
            disabled={blocked}
            className={[
              'rounded-lg px-4 py-2 text-sm font-bold text-white transition',
              danger ? 'bg-rose-600' : 'bg-primary',
              blocked
                ? 'cursor-not-allowed opacity-60'
                : danger
                ? 'hover:bg-rose-500'
                : 'hover:opacity-90',
            ].join(' ')}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
