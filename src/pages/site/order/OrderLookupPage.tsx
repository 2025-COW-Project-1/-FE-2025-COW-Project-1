import { useEffect, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import {
  ordersApi,
  type OrderDetailResponse,
  type OrderFindSummary,
} from '../../../api/site/orders';
import OrderDetailCard from '../../../components/order/OrderDetailCard';
import Reveal from '../../../components/ui/Reveal';
import {
  FIND_CODE_LOCK_SECONDS,
  LOOKUP_LOCK_SECONDS,
  ORDER_STATUS_LABELS,
  getFindCodeSendError,
  getFindVerifyError,
  getLookupError,
  getRetryAfterSeconds,
  isFindTokenExpired,
  isValidEmail,
  maskEmail,
  normalizeOrderNo,
  toLockTarget,
  normalizePhoneLast4,
  readOrderNoFromHash,
  validateLookupForm,
} from '../../../features/order/lookup';
import { formatYmd } from '../../../utils/common/date';

type View = 'form' | 'find' | 'list' | 'detail';

/**
 * 주문번호 찾기 인증 결과. 토큰은 이 컴포넌트의 메모리에만 두고
 * localStorage·sessionStorage·URL 어디에도 넣지 않는다.
 */
type FindSession = {
  email: string;
  token: string;
  orders: OrderFindSummary[];
};

const INPUT_CLASS =
  'mt-2 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-primary/60 focus:ring-4 focus:ring-primary/10';
const LABEL_CLASS = 'block text-sm font-semibold text-slate-700';
const PRIMARY_BUTTON_CLASS =
  'inline-flex h-11 items-center justify-center rounded-2xl bg-primary px-5 text-sm font-semibold text-white transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60';
const OUTLINE_BUTTON_CLASS =
  'inline-flex h-11 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60';
const SUB_LINK_CLASS =
  'text-sm font-medium text-slate-500 underline-offset-4 hover:text-slate-700 hover:underline';
const CARD_CLASS = 'rounded-3xl border border-slate-200 bg-white p-6 shadow-sm';

function statusChipClass(status?: string) {
  switch (status) {
    case 'PENDING_DEPOSIT':
      return 'bg-amber-50 text-amber-700';
    case 'PAID':
      return 'bg-emerald-50 text-emerald-700';
    case 'CANCELED':
      return 'bg-rose-50 text-rose-700';
    default:
      return 'bg-slate-100 text-slate-600';
  }
}

/** 잠금이 풀리는 시각까지 true. 풀리면 다시 렌더링한다. */
function useLock() {
  const [lockedUntil, setLockedUntil] = useState(0);

  useEffect(() => {
    if (!lockedUntil) return;
    const timer = window.setTimeout(
      () => setLockedUntil(0),
      Math.max(0, lockedUntil - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [lockedUntil]);

  return {
    locked: lockedUntil > 0,
    lockFor: (seconds: number) => setLockedUntil(Date.now() + seconds * 1000),
  };
}

type TargetLock = { until: number; message: string };

/**
 * 대상(주문번호·이메일)별 잠금. 서버가 "IP + 대상"으로 잠그므로
 * 다른 값을 입력하면 바로 다시 시도할 수 있어야 한다.
 */
function useTargetLock() {
  const [locks, setLocks] = useState<Record<string, TargetLock>>({});

  useEffect(() => {
    const untils = Object.values(locks).map((lock) => lock.until);
    if (untils.length === 0) return;
    const timer = window.setTimeout(
      () =>
        setLocks((current) => {
          const now = Date.now();
          return Object.fromEntries(
            Object.entries(current).filter(([, lock]) => lock.until > now),
          );
        }),
      Math.max(0, Math.min(...untils) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [locks]);

  return {
    /** 이 대상이 잠겨 있으면 안내 문구, 아니면 null */
    messageFor: (target: string): string | null =>
      locks[target]?.message ?? null,
    lockFor: (target: string, seconds: number, message: string) =>
      setLocks((current) => ({
        ...current,
        [target]: { until: Date.now() + seconds * 1000, message },
      })),
  };
}

export default function OrderLookupPage() {
  const location = useLocation();
  const [view, setView] = useState<View>('form');

  // 조회 폼
  const [buyerName, setBuyerName] = useState('');
  const [phoneLast4, setPhoneLast4] = useState('');
  const [orderNo, setOrderNo] = useState(() =>
    readOrderNoFromHash(location.hash),
  );
  const [lookupError, setLookupError] = useState<string | null>(null);
  const lookupLock = useTargetLock();
  const lookupLockMessage = lookupLock.messageFor(toLockTarget(orderNo));

  // 주문번호 찾기
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [findNotice, setFindNotice] = useState<string | null>(null);
  const [findError, setFindError] = useState<string | null>(null);
  const [session, setSession] = useState<FindSession | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const sendLock = useLock();
  const verifyLock = useTargetLock();
  const verifyLockMessage = verifyLock.messageFor(toLockTarget(email));

  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState<OrderDetailResponse | null>(null);

  const show = (next: View) => {
    setView(next);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  };

  const submitLookup = async (event: FormEvent) => {
    event.preventDefault();
    const form = { buyerName, orderNo, phoneLast4 };
    const invalid = validateLookupForm(form);
    if (invalid) {
      setLookupError(invalid);
      return;
    }

    setBusy(true);
    setLookupError(null);
    try {
      const result = await ordersApi.lookupOrder({
        buyerName: buyerName.trim(),
        orderNo: normalizeOrderNo(orderNo),
        phoneLast4,
      });
      setOrder(result);
      show('detail');
    } catch (error) {
      const wait = getRetryAfterSeconds(error, LOOKUP_LOCK_SECONDS);
      if (wait !== null) {
        lookupLock.lockFor(toLockTarget(orderNo), wait, getLookupError(error));
      } else {
        setLookupError(getLookupError(error));
      }
    } finally {
      setBusy(false);
    }
  };

  const sendCode = async () => {
    if (!isValidEmail(email)) {
      setFindNotice(null);
      setFindError('이메일을 다시 확인해 주세요.');
      return;
    }

    setBusy(true);
    setFindError(null);
    setFindNotice(null);
    try {
      await ordersApi.sendFindCode(email.trim());
      setCodeSent(true);
      setCode('');
      setFindNotice('인증 코드를 보냈어요.');
    } catch (error) {
      const wait = getRetryAfterSeconds(error, FIND_CODE_LOCK_SECONDS);
      if (wait !== null) sendLock.lockFor(wait);
      setFindError(getFindCodeSendError(error));
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async (event: FormEvent) => {
    event.preventDefault();
    if (!code.trim()) {
      setFindNotice(null);
      setFindError('인증 코드를 입력해 주세요.');
      return;
    }

    setBusy(true);
    setFindError(null);
    setFindNotice(null);
    try {
      const result = await ordersApi.verifyFindCode(email.trim(), code.trim());
      setSession({
        email: email.trim(),
        token: result.accessToken,
        orders: result.orders,
      });
      setCode('');
      setCodeSent(false);
      setListError(null);
      show('list');
    } catch (error) {
      const wait = getRetryAfterSeconds(error, LOOKUP_LOCK_SECONDS);
      if (wait !== null) {
        verifyLock.lockFor(
          toLockTarget(email),
          wait,
          getFindVerifyError(error),
        );
      } else {
        setFindError(getFindVerifyError(error));
      }
    } finally {
      setBusy(false);
    }
  };

  /** 토큰 만료(서버 401)면 이메일 인증부터 다시 한다. */
  const restartFind = (message: string | null) => {
    setSession(null);
    setOrder(null);
    setCode('');
    setCodeSent(false);
    setFindNotice(null);
    setFindError(message);
    show('find');
  };

  const openFoundOrder = async (target: OrderFindSummary) => {
    if (!session) return;

    setBusy(true);
    setListError(null);
    try {
      const result = await ordersApi.getOrderByFindToken(
        target.orderNo,
        session.token,
      );
      setOrder(result);
      show('detail');
    } catch (error) {
      if (isFindTokenExpired(error)) {
        restartFind('인증이 만료됐어요. 다시 인증해 주세요.');
        return;
      }
      setListError(getLookupError(error));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setSession(null);
    setOrder(null);
    setBuyerName('');
    setPhoneLast4('');
    setOrderNo('');
    setEmail('');
    setCode('');
    setCodeSent(false);
    setLookupError(null);
    setFindError(null);
    setFindNotice(null);
    setListError(null);
    show('form');
  };

  if (view === 'detail' && order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <Reveal>
          <section className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-heading text-3xl text-primary">주문 정보</h1>
            <div className="flex flex-wrap gap-2">
              {session && (
                <button
                  type="button"
                  onClick={() => show('list')}
                  className={OUTLINE_BUTTON_CLASS}
                >
                  주문 내역
                </button>
              )}
              <button
                type="button"
                onClick={reset}
                className={OUTLINE_BUTTON_CLASS}
              >
                다른 주문 조회
              </button>
            </div>
          </section>
        </Reveal>
        <Reveal className="mt-6">
          <OrderDetailCard order={order} />
        </Reveal>
      </div>
    );
  }

  if (view === 'list' && session) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <Reveal>
          <h1 className="font-heading text-3xl text-primary">주문 내역</h1>
          <p className="mt-2 text-sm text-slate-600">
            {maskEmail(session.email)} · {session.orders.length}건
          </p>
        </Reveal>

        <Reveal delayMs={100} className={`mt-8 ${CARD_CLASS}`}>
          {session.orders.length === 0 ? (
            <p className="text-sm text-slate-600">주문 내역이 없어요.</p>
          ) : (
            <ul className="space-y-2">
              {session.orders.map((item) => (
                <li key={item.orderNo}>
                  <button
                    type="button"
                    onClick={() => void openFoundOrder(item)}
                    disabled={busy}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-left transition hover:border-primary/40 hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-slate-900">
                        {item.itemSummary || '주문 상품'}
                      </span>
                      <span className="mt-1 block text-xs text-slate-500 break-all">
                        {item.orderNo}
                        {item.orderedAt && ` · ${formatYmd(item.orderedAt)}`}
                      </span>
                    </span>
                    {item.status && (
                      <span
                        className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${statusChipClass(item.status)}`}
                      >
                        {ORDER_STATUS_LABELS[item.status] ?? item.status}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {listError && (
            <p className="mt-4 text-sm font-semibold text-rose-600" role="alert">
              {listError}
            </p>
          )}

          <div className="mt-5">
            {session.orders.length === 0 ? (
              <button
                type="button"
                onClick={() => restartFind(null)}
                className={OUTLINE_BUTTON_CLASS}
              >
                다른 이메일로 찾기
              </button>
            ) : (
              <button type="button" onClick={reset} className={SUB_LINK_CLASS}>
                다른 주문 조회
              </button>
            )}
          </div>
        </Reveal>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <Reveal>
        <h1 className="font-heading text-3xl text-primary">주문 조회</h1>
        <p className="mt-2 text-sm text-slate-600">
          주문 상태와 배송 정보를 확인할 수 있어요.
        </p>
      </Reveal>

      {view === 'find' ? (
        <Reveal delayMs={100} className={`mt-8 ${CARD_CLASS}`}>
          <h2 className="text-lg font-bold text-slate-900">주문번호 찾기</h2>
          <p className="mt-2 text-sm text-slate-600">
            주문할 때 쓴 이메일로 인증 코드를 보내드려요.
          </p>

          <div className="mt-5 flex flex-wrap items-end gap-2">
            <label className={`${LABEL_CLASS} min-w-[200px] flex-1`}>
              이메일
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  // 이메일이 바뀌면 받은 코드는 쓸 수 없다.
                  setCodeSent(false);
                  setCode('');
                  setFindNotice(null);
                }}
                className={INPUT_CLASS}
                placeholder="이메일"
              />
            </label>
            <button
              type="button"
              onClick={() => void sendCode()}
              disabled={busy || sendLock.locked}
              className={codeSent ? OUTLINE_BUTTON_CLASS : PRIMARY_BUTTON_CLASS}
            >
              {codeSent ? '재발송' : '인증 코드 받기'}
            </button>
          </div>

          {codeSent && (
            <form
              onSubmit={(event) => void verifyCode(event)}
              className="mt-4 flex flex-wrap items-end gap-2"
              noValidate
            >
              <label className={`${LABEL_CLASS} min-w-[160px] flex-1`}>
                인증 코드
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(event) =>
                    setCode(event.target.value.replace(/\D/g, ''))
                  }
                  className={INPUT_CLASS}
                  placeholder="6자리"
                />
              </label>
              <button
                type="submit"
                disabled={busy || verifyLockMessage !== null}
                className={PRIMARY_BUTTON_CLASS}
              >
                확인
              </button>
            </form>
          )}

          {findNotice && (
            <p className="mt-4 text-sm font-semibold text-slate-600" role="status">
              {findNotice}
            </p>
          )}
          {(findError ?? (codeSent ? verifyLockMessage : null)) && (
            <p className="mt-4 text-sm font-semibold text-rose-600" role="alert">
              {findError ?? verifyLockMessage}
            </p>
          )}

          <div className="mt-6">
            <button
              type="button"
              onClick={() => {
                setFindError(null);
                setFindNotice(null);
                show('form');
              }}
              className={SUB_LINK_CLASS}
            >
              주문번호로 조회
            </button>
          </div>
        </Reveal>
      ) : (
        <Reveal delayMs={100} className={`mt-8 ${CARD_CLASS}`}>
          <form onSubmit={(event) => void submitLookup(event)} noValidate>
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <label className={LABEL_CLASS}>
                  주문자 이름
                  <input
                    type="text"
                    autoComplete="name"
                    maxLength={100}
                    value={buyerName}
                    onChange={(event) => setBuyerName(event.target.value)}
                    className={INPUT_CLASS}
                    placeholder="이름"
                  />
                </label>
                <label className={LABEL_CLASS}>
                  전화번호 뒷 4자리
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={4}
                    value={phoneLast4}
                    onChange={(event) =>
                      setPhoneLast4(normalizePhoneLast4(event.target.value))
                    }
                    className={INPUT_CLASS}
                    placeholder="0000"
                  />
                </label>
              </div>
              {/* 메일 링크로 들어오면 주문번호가 채워져 있으니 모바일에서는 맨 위에 둔다. */}
              <div className="order-first sm:order-none">
                <label className={LABEL_CLASS}>
                  주문번호
                  <input
                    type="text"
                    autoCapitalize="off"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={50}
                    value={orderNo}
                    onChange={(event) => setOrderNo(event.target.value)}
                    className={INPUT_CLASS}
                  />
                </label>
                <p className="mt-2 text-xs text-slate-500">
                  주문 안내 메일에 적혀 있어요.
                </p>
              </div>
            </div>

            {(lookupLockMessage ?? lookupError) && (
              <p
                className="mt-4 text-sm font-semibold text-rose-600"
                role="alert"
              >
                {lookupLockMessage ?? lookupError}
              </p>
            )}

            <div className="mt-6 flex flex-col-reverse items-center gap-4 sm:flex-row sm:justify-between">
              <button
                type="button"
                onClick={() => {
                  setLookupError(null);
                  show('find');
                }}
                className={SUB_LINK_CLASS}
              >
                주문번호를 모르시나요?
              </button>
              <button
                type="submit"
                disabled={busy || lookupLockMessage !== null}
                className={`${PRIMARY_BUTTON_CLASS} w-full sm:w-auto sm:min-w-[120px]`}
              >
                {busy ? '조회 중...' : '조회하기'}
              </button>
            </div>
          </form>
        </Reveal>
      )}
    </div>
  );
}
