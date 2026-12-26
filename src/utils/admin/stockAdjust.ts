export type StockAdjustDirection = 'increase' | 'decrease';

/** 서버로 보낼 변경 내용. limit은 무제한 옵션에 수량 제한을 거는 경우다. */
export type StockAdjustChange =
  | { kind: 'delta'; delta: number }
  | { kind: 'unlimited' }
  | { kind: 'limit'; quantity: number };

export type StockAdjustInput = {
  /** 현재 수량. null이면 무제한. */
  current: number | null;
  direction: StockAdjustDirection;
  quantityText: string;
  /** 무제한으로 판매 체크 여부 (옵션 재고에서만 쓴다). */
  unlimited: boolean;
};

export type StockAdjustResult = {
  /** 반영 가능한 변경. 아직 반영할 수 없으면 null. */
  change: StockAdjustChange | null;
  /** 변경 후 수량. null이면 무제한. 계산할 수 없으면 undefined. */
  after: number | null | undefined;
  error: string | null;
};

const MAX_QUANTITY = 1_000_000;

function parseQuantity(text: string): number | null {
  const digits = text.replace(/[^\d]/g, '');
  if (!digits) return null;
  const value = Number(digits);
  return Number.isSafeInteger(value) ? value : null;
}

/** 조정 창의 입력으로 서버에 보낼 변경과 미리보기 값을 계산한다. */
export function resolveStockAdjust(input: StockAdjustInput): StockAdjustResult {
  const { current, direction, quantityText, unlimited } = input;

  if (unlimited) {
    return {
      change: current === null ? null : { kind: 'unlimited' },
      after: null,
      error: null,
    };
  }

  const quantity = parseQuantity(quantityText);

  if (current === null) {
    // 무제한 → 수량 제한: 입력한 수량이 곧 시작 재고가 된다 (0도 가능).
    if (quantity === null) return { change: null, after: undefined, error: null };
    if (quantity > MAX_QUANTITY) {
      return { change: null, after: undefined, error: '수량이 너무 커요. 다시 확인해주세요' };
    }
    return { change: { kind: 'limit', quantity }, after: quantity, error: null };
  }

  if (quantity === null || quantity === 0) {
    return { change: null, after: current, error: null };
  }
  if (quantity > MAX_QUANTITY) {
    return { change: null, after: undefined, error: '수량이 너무 커요. 다시 확인해주세요' };
  }

  if (direction === 'decrease') {
    if (quantity > current) {
      return {
        change: null,
        after: undefined,
        error: `현재 수량보다 많이 줄일 수 없어요. ${current}개 이하로 입력해주세요`,
      };
    }
    return {
      change: { kind: 'delta', delta: -quantity },
      after: current - quantity,
      error: null,
    };
  }

  return {
    change: { kind: 'delta', delta: quantity },
    after: current + quantity,
    error: null,
  };
}
