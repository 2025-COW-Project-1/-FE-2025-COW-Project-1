import { ChevronLeft, ChevronRight } from 'lucide-react';

type PaginationProps = {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
};

export default function Pagination({ page, totalPages, onPageChange }: PaginationProps) {
  if (totalPages <= 1) return null;
  const pages = [...new Set([1, totalPages, page - 1, page, page + 1])]
    .filter((value) => value >= 1 && value <= totalPages)
    .sort((a, b) => a - b);
  const items = pages.flatMap<number | string>((value, index) => {
    const previous = pages[index - 1];
    if (previous === undefined || value - previous === 1) return [value];
    return [value - previous === 2 ? previous + 1 : `gap-${value}`, value];
  });
  const buttonClass = 'inline-flex size-11 shrink-0 items-center justify-center rounded-lg border text-xs font-semibold hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40 sm:size-9';

  return (
    <nav aria-label="주문 목록 페이지" className="mt-3 flex items-center justify-center gap-1">
      <button type="button" aria-label="이전 페이지" title="이전 페이지" disabled={page <= 1}
        className={`${buttonClass} border-slate-200 text-slate-700`} onClick={() => onPageChange(page - 1)}>
        <ChevronLeft className="size-4" aria-hidden="true" />
      </button>
      <span className="w-24 text-center text-sm tabular-nums text-slate-600 sm:hidden" aria-live="polite">
        {page} / {totalPages}
      </span>
      <div className="hidden items-center gap-1 sm:flex">
        {items.map((item) => typeof item === 'string' ? (
          <span key={item} className="inline-flex size-9 items-center justify-center text-slate-400" aria-hidden="true">...</span>
        ) : (
          <button key={item} type="button" aria-label={`${item}페이지`} aria-current={item === page ? 'page' : undefined}
            className={`${buttonClass} ${item === page ? 'border-primary bg-primary text-white hover:bg-primary' : 'border-slate-200 text-slate-700'}`}
            onClick={() => onPageChange(item)}>{item}</button>
        ))}
      </div>
      <button type="button" aria-label="다음 페이지" title="다음 페이지" disabled={page >= totalPages}
        className={`${buttonClass} border-slate-200 text-slate-700`} onClick={() => onPageChange(page + 1)}>
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </nav>
  );
}
