import { ApiError } from '../../api/core/client';
import { fulfillmentStageLabel } from './statusLabel';

/** 서버가 Retry-After를 주지 않을 때 쓰는 기본 잠금 시간(초). 서버 설정과 맞춘 값이다. */
export const LOOKUP_LOCK_SECONDS = 180;
export const FIND_CODE_LOCK_SECONDS = 3600;

export const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING_DEPOSIT: '입금 대기',
  PAID: '입금 완료',
  CANCELED: '주문 취소',
  REFUND_REQUESTED: '환불 요청',
  REFUNDED: '환불 완료',
};

/** 구매자 화면의 주문 상태 문구. 모르는 상태는 원래 값을 그대로 돌려준다. */
export function buyerOrderStatusLabel(
  status: string,
  fulfillmentMethod?: string,
): string {
  return (
    ORDER_STATUS_LABELS[status] ??
    fulfillmentStageLabel(status, fulfillmentMethod) ??
    status
  );
}

export type LookupForm = {
  buyerName: string;
  orderNo: string;
  phoneLast4: string;
};

/** 메일의 조회 링크(`/lookup#orderNo=...`)에서 주문번호를 꺼낸다. */
export function readOrderNoFromHash(hash: string): string {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw) return '';
  return normalizeOrderNo(new URLSearchParams(raw).get('orderNo') ?? '');
}

/** 주문번호는 공백 없이 보낸다. 대소문자는 서버가 가리지 않는다. */
export function normalizeOrderNo(value: string): string {
  return value.replace(/\s+/g, '');
}

/**
 * 잠금 대상 비교용 값. 서버가 대상을 공백 제거 + 소문자로 맞춰 비교하므로 같은 규칙을 쓴다.
 */
export function toLockTarget(value: string): string {
  return value.replace(/\s+/g, '').toLowerCase();
}

export function normalizePhoneLast4(value: string): string {
  return value.replace(/\D/g, '').slice(0, 4);
}

/**
 * 새 주문번호(`20261222a1b2c3`)와 예전 주문번호(`P38-21-...`)를 모두 받는다.
 * 그래서 형식은 영문·숫자·하이픈인지만 본다.
 */
export function validateLookupForm(form: LookupForm): string | null {
  if (!form.buyerName.trim()) return '주문자 이름을 입력해 주세요.';
  if (!/^\d{4}$/.test(form.phoneLast4)) {
    return '전화번호 뒷 4자리를 숫자로 입력해 주세요.';
  }
  const orderNo = normalizeOrderNo(form.orderNo);
  if (!orderNo) return '주문번호를 입력해 주세요.';
  if (orderNo.length > 50 || !/^[A-Za-z0-9-]+$/.test(orderNo)) {
    return '주문번호를 다시 확인해 주세요.';
  }
  return null;
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** 180 → "3분", 45 → "45초", 3600 → "1시간" */
export function formatWaitTime(seconds: number): string {
  if (seconds >= 3600) return `${Math.ceil(seconds / 3600)}시간`;
  if (seconds >= 60) return `${Math.ceil(seconds / 60)}분`;
  return `${Math.max(1, Math.ceil(seconds))}초`;
}

/** 429면 다시 시도할 수 있을 때까지 남은 초, 아니면 null. */
export function getRetryAfterSeconds(
  error: unknown,
  fallbackSeconds: number,
): number | null {
  if (!(error instanceof ApiError) || error.status !== 429) return null;
  return error.retryAfterSeconds ?? fallbackSeconds;
}

const GENERIC_ERROR = '조회하지 못했어요. 잠시 후 다시 시도해 주세요.';

export function getLookupError(error: unknown): string {
  const wait = getRetryAfterSeconds(error, LOOKUP_LOCK_SECONDS);
  if (wait !== null) {
    return `여러 번 틀려 조회가 잠겼어요. ${formatWaitTime(wait)} 뒤 다시 시도해 주세요.`;
  }
  if (error instanceof ApiError) {
    if (error.status === 404) return '일치하는 주문이 없어요.';
    if (error.status === 400 || error.status === 422) {
      return '입력한 내용을 다시 확인해 주세요.';
    }
  }
  return GENERIC_ERROR;
}

export function getFindCodeSendError(error: unknown): string {
  const wait = getRetryAfterSeconds(error, FIND_CODE_LOCK_SECONDS);
  if (wait !== null) {
    return `인증 코드를 너무 많이 요청했어요. ${formatWaitTime(wait)} 뒤 다시 시도해 주세요.`;
  }
  if (
    error instanceof ApiError &&
    (error.status === 400 || error.status === 422)
  ) {
    return '이메일을 다시 확인해 주세요.';
  }
  return '인증 코드를 보내지 못했어요. 잠시 후 다시 시도해 주세요.';
}

export function getFindVerifyError(error: unknown): string {
  const wait = getRetryAfterSeconds(error, LOOKUP_LOCK_SECONDS);
  if (wait !== null) {
    return `여러 번 틀려 인증이 잠겼어요. ${formatWaitTime(wait)} 뒤 다시 시도해 주세요.`;
  }
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return '인증 코드가 맞지 않거나 만료됐어요.';
    }
    if (error.status === 400 || error.status === 422) {
      return '인증 코드를 다시 확인해 주세요.';
    }
  }
  return '인증하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

/** 찾기 토큰이 만료됐거나 없어 다시 인증해야 하는 경우. */
export function isFindTokenExpired(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

/** hong@example.com → ho***@example.com */
export function maskEmail(email: string): string {
  const [local, domain] = email.trim().split('@');
  if (!local || !domain) return email.trim();
  return `${local.slice(0, 2)}***@${domain}`;
}
