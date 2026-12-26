import { useId, useState } from 'react';
import Modal from '../../components/ui/Modal';
import {
  resolveStockAdjust,
  type StockAdjustChange,
  type StockAdjustDirection,
} from '../../utils/admin/stockAdjust';

type StockAdjustModalProps = {
  /** 창 제목. 예: 재고 조정, 펀딩 수량 조정 */
  title: string;
  /** 조정 대상 이름. 예: 명지공방 머그컵, 색상 · 화이트 */
  targetLabel: string;
  /** 현재 수량. null이면 무제한. */
  current: number | null;
  /** 무제한 전환을 쓸 수 있는지 (옵션 재고만 true). */
  allowUnlimited?: boolean;
  onClose: () => void;
  /** 실패하면 Error를 던진다. 메시지는 창 안에 표시된다. */
  onSubmit: (change: StockAdjustChange) => Promise<void>;
};

const DIRECTION_OPTIONS: { label: string; value: StockAdjustDirection }[] = [
  { label: '늘리기', value: 'increase' },
  { label: '줄이기', value: 'decrease' },
];

function formatQuantity(value: number | null | undefined) {
  if (value === undefined) return '-';
  return value === null ? '무제한' : `${value}개`;
}

/**
 * 재고·펀딩 수량 조정 창. 값을 덮어쓰지 않고 늘리거나 줄일 수량만 받는다.
 * 여는 쪽에서 대상이 바뀔 때마다 key를 바꿔 입력을 초기화한다.
 */
export default function StockAdjustModal({
  title,
  targetLabel,
  current,
  allowUnlimited = false,
  onClose,
  onSubmit,
}: StockAdjustModalProps) {
  const quantityId = useId();
  const errorId = useId();
  const [direction, setDirection] = useState<StockAdjustDirection>('increase');
  const [quantityText, setQuantityText] = useState('');
  const [unlimited, setUnlimited] = useState(current === null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const result = resolveStockAdjust({ current, direction, quantityText, unlimited });
  const isUnlimitedNow = current === null;
  const errorMessage = result.error ?? submitError;
  const showDirection = !isUnlimitedNow && !unlimited;

  const handleSubmit = async () => {
    if (!result.change || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit(result.change);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : '수량을 반영하지 못했어요. 다시 시도해주세요',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open
      title={title}
      onClose={onClose}
      closeDisabled={submitting}
      maxWidthClassName="sm:max-w-md"
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}
      >
        <p className="text-sm text-slate-600">{targetLabel}</p>

        {showDirection && (
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="조정 방향">
            {DIRECTION_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={direction === option.value}
                onClick={() => {
                  setDirection(option.value);
                  setSubmitError(null);
                }}
                className={[
                  'rounded-2xl border px-4 py-3 text-sm font-bold transition',
                  direction === option.value
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                ].join(' ')}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}

        {!unlimited && (
          <div>
            <label htmlFor={quantityId} className="text-sm font-bold text-slate-700">
              {isUnlimitedNow ? '시작 수량' : '변경 수량'}
            </label>
            <input
              id={quantityId}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={quantityText}
              placeholder="숫자만 입력"
              aria-invalid={errorMessage ? true : undefined}
              aria-describedby={errorMessage ? errorId : undefined}
              onChange={(event) => {
                setQuantityText(event.target.value.replace(/[^\d]/g, ''));
                setSubmitError(null);
              }}
              className={[
                'mt-2 w-full rounded-2xl border bg-white px-4 py-3 text-sm outline-none transition focus:ring-4',
                errorMessage
                  ? 'border-rose-300 focus:border-rose-400 focus:ring-rose-100'
                  : 'border-slate-200 focus:border-primary/60 focus:ring-primary/10',
              ].join(' ')}
            />
          </div>
        )}

        {errorMessage && (
          <p id={errorId} role="alert" className="text-sm font-semibold text-rose-700">
            {errorMessage}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3.5">
          <span className="text-sm text-slate-500">
            현재 {formatQuantity(current)} → 변경 후
          </span>
          <span className="text-base font-bold text-primary">
            {formatQuantity(result.after)}
          </span>
        </div>

        {allowUnlimited && (
          <label className="flex min-h-11 items-center gap-2.5 rounded-2xl border border-slate-200 px-4 text-sm font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={unlimited}
              onChange={(event) => {
                setUnlimited(event.target.checked);
                setSubmitError(null);
              }}
              className="h-4 w-4 accent-primary"
            />
            재고 제한 없이 판매 (무제한)
          </label>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            취소
          </button>
          <button
            type="submit"
            disabled={!result.change || submitting}
            className="h-11 rounded-xl bg-primary px-5 text-sm font-bold text-white transition hover:opacity-95 disabled:cursor-not-allowed disabled:bg-slate-400"
          >
            {submitting ? '반영 중...' : '반영'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
