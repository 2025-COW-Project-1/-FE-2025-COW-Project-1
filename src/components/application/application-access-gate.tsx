import { useEffect, useState, type FormEvent } from 'react';
import { LockKeyhole } from 'lucide-react';
import { Outlet } from 'react-router-dom';
import { unlockApplicationAccess } from '../../api/admin/application-access';
import {
  APPLICATION_ACCESS_CHANGED_EVENT,
  clearApplicationAccess,
  getApplicationAccess,
  setApplicationAccess,
} from '../../utils/auth/application-access';

export default function ApplicationAccessGate() {
  const [grant, setGrant] = useState(getApplicationAccess);

  useEffect(() => {
    const sync = () => setGrant(getApplicationAccess());
    window.addEventListener(APPLICATION_ACCESS_CHANGED_EVENT, sync);
    return () =>
      window.removeEventListener(APPLICATION_ACCESS_CHANGED_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!grant) return;
    const checkExpiry = () => {
      if (!getApplicationAccess()) clearApplicationAccess();
    };
    const timer = window.setTimeout(
      clearApplicationAccess,
      Math.max(0, Date.parse(grant.expiresAt) - Date.now()),
    );
    document.addEventListener('visibilitychange', checkExpiry);
    window.addEventListener('focus', checkExpiry);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', checkExpiry);
      window.removeEventListener('focus', checkExpiry);
    };
  }, [grant]);

  if (!grant) return <ApplicationUnlockForm />;

  return (
    <>
      <div className="print-hidden mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 text-sm text-slate-600">
        <p>지원서 열람 중 · 인증 후 10분이 지나면 자동으로 잠겨요.</p>
        <button
          type="button"
          onClick={clearApplicationAccess}
          className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 font-medium hover:bg-slate-100"
        >
          다시 잠그기
        </button>
      </div>
      <Outlet />
    </>
  );
}

function ApplicationUnlockForm() {
  const [pin, setPin] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !/^[0-9]{6}$/.test(pin)) return;
    setPending(true);
    setError(null);
    const submittedPin = pin;
    setPin('');
    try {
      const access = await unlockApplicationAccess(submittedPin);
      setApplicationAccess(access);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : '잠금을 해제하지 못했어요. 다시 시도해 주세요.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mx-auto my-12 max-w-md px-4">
      <form
        onSubmit={submit}
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <LockKeyhole className="size-8 text-slate-600" aria-hidden="true" />
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-slate-900">지원서 잠금 해제</h1>
          <p className="text-sm leading-relaxed text-slate-600">
            지원서 전용 비밀번호를 입력해 주세요. 잠금을 해제하면 10분 동안
            열람할 수 있어요.
          </p>
        </div>
        <div className="space-y-2">
          <label
            htmlFor="application-access-pin"
            className="block text-sm font-medium"
          >
            지원서 비밀번호
          </label>
          <p id="application-access-hint" className="text-xs text-slate-500">숫자 6자리</p>
          <input
            id="application-access-pin"
            type="password"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            autoComplete="off"
            required
            value={pin}
            disabled={pending}
            onChange={(event) =>
              setPin(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))
            }
            aria-describedby={`application-access-hint${error ? ' application-access-error' : ''}`}
            className="w-full rounded-lg border border-slate-300 px-4 py-3 text-center text-xl tracking-widest outline-none focus:border-slate-700"
          />
        </div>
        {error && (
          <p
            id="application-access-error"
            role="alert"
            className="text-sm text-rose-600"
          >
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending || pin.length !== 6}
          className="w-full rounded-lg bg-slate-900 px-4 py-3 font-semibold text-white disabled:opacity-50"
        >
          {pending ? '확인 중...' : '잠금 해제'}
        </button>
      </form>
    </section>
  );
}
