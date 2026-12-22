import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/core/client';
import {
  formatWaitTime,
  getFindCodeSendError,
  getFindVerifyError,
  getLookupError,
  getRetryAfterSeconds,
  isFindTokenExpired,
  maskEmail,
  normalizePhoneLast4,
  readOrderNoFromHash,
  toLockTarget,
  validateLookupForm,
} from './lookup';

describe('readOrderNoFromHash', () => {
  it('메일 링크의 #orderNo= 값을 꺼낸다', () => {
    expect(readOrderNoFromHash('#orderNo=20261222a1b2c3')).toBe(
      '20261222a1b2c3',
    );
  });

  it('인코딩된 예전 형식 주문번호도 복원한다', () => {
    expect(readOrderNoFromHash('#orderNo=P38-21-09041530-482731')).toBe(
      'P38-21-09041530-482731',
    );
    expect(readOrderNoFromHash('#orderNo=%20abc%20123')).toBe('abc123');
  });

  it('해시가 없거나 orderNo가 없으면 빈 문자열이다', () => {
    expect(readOrderNoFromHash('')).toBe('');
    expect(readOrderNoFromHash('#')).toBe('');
    expect(readOrderNoFromHash('#token=abc')).toBe('');
  });
});

describe('normalizePhoneLast4', () => {
  it('숫자만 남기고 4자리로 자른다', () => {
    expect(normalizePhoneLast4('12a3-45')).toBe('1234');
    expect(normalizePhoneLast4('ab')).toBe('');
  });
});

describe('validateLookupForm', () => {
  const valid = {
    buyerName: '홍길동',
    orderNo: '20261222a1b2c3',
    phoneLast4: '5678',
  };

  it('새 형식과 예전 형식 주문번호를 모두 통과시킨다', () => {
    expect(validateLookupForm(valid)).toBeNull();
    expect(
      validateLookupForm({ ...valid, orderNo: 'P38-21-09041530-482731' }),
    ).toBeNull();
    expect(validateLookupForm({ ...valid, orderNo: ' 20261222A1B2C3 ' })).toBeNull();
  });

  it('이름이 비면 막는다', () => {
    expect(validateLookupForm({ ...valid, buyerName: '  ' })).toContain('이름');
  });

  it('전화번호 뒷자리가 숫자 4자리가 아니면 막는다', () => {
    expect(validateLookupForm({ ...valid, phoneLast4: '567' })).toContain(
      '4자리',
    );
    expect(validateLookupForm({ ...valid, phoneLast4: '56a8' })).toContain(
      '4자리',
    );
  });

  it('주문번호가 비었거나 쓸 수 없는 글자가 있으면 막는다', () => {
    expect(validateLookupForm({ ...valid, orderNo: '' })).toContain('주문번호');
    expect(validateLookupForm({ ...valid, orderNo: '주문번호#1' })).toContain(
      '주문번호',
    );
    expect(validateLookupForm({ ...valid, orderNo: 'a'.repeat(51) })).toContain(
      '주문번호',
    );
  });
});

describe('formatWaitTime', () => {
  it('초·분·시간 단위로 올림해 보여 준다', () => {
    expect(formatWaitTime(45)).toBe('45초');
    expect(formatWaitTime(180)).toBe('3분');
    expect(formatWaitTime(61)).toBe('2분');
    expect(formatWaitTime(3600)).toBe('1시간');
  });
});

describe('getRetryAfterSeconds', () => {
  it('429가 아니면 null이다', () => {
    expect(getRetryAfterSeconds(new ApiError(404, null), 180)).toBeNull();
    expect(getRetryAfterSeconds(new Error('network'), 180)).toBeNull();
  });

  it('Retry-After가 있으면 그 값을, 없으면 기본값을 쓴다', () => {
    expect(getRetryAfterSeconds(new ApiError(429, null, undefined, 60), 180)).toBe(60);
    expect(getRetryAfterSeconds(new ApiError(429, null), 180)).toBe(180);
  });
});

describe('getLookupError', () => {
  it('404는 무엇이 틀렸는지 말하지 않는다', () => {
    expect(getLookupError(new ApiError(404, null, '서버 문구'))).toBe(
      '일치하는 주문이 없어요.',
    );
  });

  it('429는 언제 다시 시도할 수 있는지 알려 준다', () => {
    expect(getLookupError(new ApiError(429, null, undefined, 180))).toContain(
      '3분 뒤',
    );
    expect(getLookupError(new ApiError(429, null))).toContain('3분 뒤');
  });

  it('422는 입력 확인을 안내한다', () => {
    expect(getLookupError(new ApiError(422, null))).toContain('다시 확인');
  });

  it('그 밖의 오류는 서버 문구를 그대로 노출하지 않는다', () => {
    expect(getLookupError(new ApiError(500, null, 'NullPointerException'))).toBe(
      '조회하지 못했어요. 잠시 후 다시 시도해 주세요.',
    );
  });
});

describe('주문번호 찾기 오류 문구', () => {
  it('코드 발송 429는 1시간 기준으로 안내한다', () => {
    expect(getFindCodeSendError(new ApiError(429, null))).toContain('1시간 뒤');
  });

  it('코드 확인 401은 코드가 틀렸거나 만료됐다고 안내한다', () => {
    expect(getFindVerifyError(new ApiError(401, null))).toBe(
      '인증 코드가 맞지 않거나 만료됐어요.',
    );
  });

  it('코드 확인 429는 남은 시간을 안내한다', () => {
    expect(getFindVerifyError(new ApiError(429, null, undefined, 120))).toContain(
      '2분 뒤',
    );
  });

  it('찾기 토큰 401만 만료로 본다', () => {
    expect(isFindTokenExpired(new ApiError(401, null))).toBe(true);
    expect(isFindTokenExpired(new ApiError(404, null))).toBe(false);
  });
});

describe('maskEmail', () => {
  it('아이디 앞 두 글자만 남긴다', () => {
    expect(maskEmail('hong@example.com')).toBe('ho***@example.com');
    expect(maskEmail('a@mju.ac.kr')).toBe('a***@mju.ac.kr');
  });
});

describe('toLockTarget', () => {
  it('공백을 없애고 소문자로 맞춘다', () => {
    expect(toLockTarget(' 20261222A7K3Q9 ')).toBe('20261222a7k3q9');
    expect(toLockTarget('Hong@Example.com')).toBe('hong@example.com');
  });
});
