import { describe, expect, it } from 'vitest';
import { resolveStockAdjust } from './stockAdjust';

const base = {
  current: 12,
  direction: 'increase' as const,
  quantityText: '',
  unlimited: false,
};

describe('resolveStockAdjust', () => {
  it('늘리기는 입력 수량을 양수 증감량으로 만든다', () => {
    expect(resolveStockAdjust({ ...base, quantityText: '5' })).toEqual({
      change: { kind: 'delta', delta: 5 },
      after: 17,
      error: null,
    });
  });

  it('줄이기는 입력 수량을 음수 증감량으로 만든다', () => {
    expect(
      resolveStockAdjust({ ...base, direction: 'decrease', quantityText: '12' }),
    ).toEqual({ change: { kind: 'delta', delta: -12 }, after: 0, error: null });
  });

  it('현재 수량보다 많이 줄이면 반영을 막고 한도를 알려준다', () => {
    const result = resolveStockAdjust({
      ...base,
      current: 3,
      direction: 'decrease',
      quantityText: '5',
    });

    expect(result.change).toBeNull();
    expect(result.error).toContain('3개 이하');
  });

  it('수량이 비었거나 0이면 오류 없이 반영만 막는다', () => {
    expect(resolveStockAdjust(base)).toEqual({ change: null, after: 12, error: null });
    expect(resolveStockAdjust({ ...base, quantityText: '0' }).change).toBeNull();
  });

  it('숫자가 아닌 글자는 무시한다', () => {
    expect(resolveStockAdjust({ ...base, quantityText: '1,0개' }).change).toEqual({
      kind: 'delta',
      delta: 10,
    });
  });

  it('무제한으로 체크하면 수량과 무관하게 무제한 전환을 보낸다', () => {
    expect(
      resolveStockAdjust({ ...base, quantityText: '5', unlimited: true }),
    ).toEqual({ change: { kind: 'unlimited' }, after: null, error: null });
  });

  it('이미 무제한인 옵션을 무제한으로 두면 보낼 변경이 없다', () => {
    expect(
      resolveStockAdjust({ ...base, current: null, unlimited: true }).change,
    ).toBeNull();
  });

  it('무제한 옵션의 체크를 풀면 입력 수량이 시작 재고가 된다', () => {
    expect(
      resolveStockAdjust({ ...base, current: null, quantityText: '0' }),
    ).toEqual({ change: { kind: 'limit', quantity: 0 }, after: 0, error: null });
    expect(
      resolveStockAdjust({ ...base, current: null, quantityText: '' }).change,
    ).toBeNull();
  });
});
