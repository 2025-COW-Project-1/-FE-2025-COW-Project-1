import { useEffect, useRef, useState } from 'react';
import { Check, Copy, LoaderCircle } from 'lucide-react';
import { useToast } from '../toast/useToast';

export default function CopyAccountButton({ accountNumber, className = 'inline-flex' }: { accountNumber: string; className?: string }) {
  const toast = useToast();
  const [copiedValue, setCopiedValue] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const active = useRef(true);
  const copied = copiedValue === accountNumber;
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; clearTimeout(timer.current); };
  }, []);

  async function copy() {
    if (pending || !accountNumber) return;
    setPending(true);
    setCopiedValue(null);
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(accountNumber);
      if (!active.current) return;
      setCopiedValue(accountNumber);
      timer.current = setTimeout(() => setCopiedValue(null), 2000);
      toast.success('계좌번호를 복사했어요.');
    } catch {
      if (active.current) toast.error('복사에 실패했어요. 직접 입력해주세요.');
    } finally {
      if (active.current) setPending(false);
    }
  }

  const label = copied ? '계좌번호 복사 완료' : '계좌번호 복사';
  return (
    <button type="button" onClick={() => void copy()} disabled={pending || !accountNumber}
      aria-label={label} title={label}
      className={`size-11 shrink-0 items-center justify-center rounded-lg border bg-white transition disabled:opacity-50 ${copied ? 'border-emerald-300 text-emerald-700' : 'border-slate-200 text-slate-700 hover:bg-slate-50'} ${className}`}>
      {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        : copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
      <span role="status" className="sr-only">{copied ? '계좌번호를 복사했어요.' : ''}</span>
    </button>
  );
}
