import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../core/client';
import { ordersApi } from './orders';

vi.mock('../core/client', () => ({
  api: vi.fn(),
  withApiBase: (path: string) => path,
}));

const detail = {
  order: {
    orderNo: '20261222a1b2c3',
    status: 'CANCELED',
    finalAmount: 27000,
    cancelReason: '입금 기한 경과',
  },
  buyer: { name: '홍길동' },
  fulfillment: {
    method: 'DELIVERY',
    receiverName: '홍길동',
    trackingInformation: 'CJ대한통운 1234',
  },
  items: [{ projectItemId: 1, itemNameSnapshot: '머그컵', quantity: 2 }],
};

describe('ordersApi 주문 조회', () => {
  beforeEach(() => vi.resetAllMocks());

  it('이름·주문번호·전화번호 뒷 4자리로 조회하고 상세를 정규화한다', async () => {
    vi.mocked(api).mockResolvedValue(detail);

    const result = await ordersApi.lookupOrder({
      buyerName: '홍길동',
      orderNo: '20261222a1b2c3',
      phoneLast4: '5678',
    });

    expect(api).toHaveBeenCalledWith('/orders/lookup', {
      method: 'POST',
      body: { buyerName: '홍길동', orderNo: '20261222a1b2c3', phoneLast4: '5678' },
    });
    expect(result.orderNo).toBe('20261222a1b2c3');
    expect(result.cancelReason).toBe('입금 기한 경과');
    expect(result.fulfillment?.trackingInformation).toBe('CJ대한통운 1234');
    expect(result.items[0].itemName).toBe('머그컵');
  });

  it('주문번호 찾기 코드를 이메일만으로 요청한다', async () => {
    await ordersApi.sendFindCode('hong@example.com');

    expect(api).toHaveBeenCalledWith('/orders/find/email-code', {
      method: 'POST',
      body: { email: 'hong@example.com' },
    });
  });

  it('코드 확인 응답에서 토큰과 주문 목록을 꺼낸다', async () => {
    vi.mocked(api).mockResolvedValue({
      accessToken: 'find-token',
      expiresInSeconds: 600,
      orders: [
        {
          orderNo: '20261210k7m3q9',
          orderedAt: [2026, 12, 10, 10, 0, 0],
          status: 'PAID',
          itemSummary: '머그컵 외 1건',
        },
        { status: 'PAID' },
      ],
    });

    const result = await ordersApi.verifyFindCode('hong@example.com', '123456');

    expect(api).toHaveBeenCalledWith('/orders/find/verify', {
      method: 'POST',
      body: { email: 'hong@example.com', code: '123456' },
    });
    expect(result.accessToken).toBe('find-token');
    expect(result.expiresInSeconds).toBe(600);
    // 주문번호가 없는 항목은 열 수 없으므로 버린다.
    expect(result.orders).toEqual([
      {
        orderNo: '20261210k7m3q9',
        orderedAt: '2026-12-10T10:00:00',
        status: 'PAID',
        itemSummary: '머그컵 외 1건',
      },
    ]);
  });

  it('주문이 없으면 빈 목록을 돌려준다', async () => {
    vi.mocked(api).mockResolvedValue({ accessToken: 't', expiresInSeconds: 600 });

    const result = await ordersApi.verifyFindCode('hong@example.com', '123456');

    expect(result.orders).toEqual([]);
  });

  it('찾기 토큰은 쿼리가 아니라 X-Order-Find-Token 헤더로 보낸다', async () => {
    vi.mocked(api).mockResolvedValue(detail);

    await ordersApi.getOrderByFindToken('P38-21/1', 'find-token');

    expect(api).toHaveBeenCalledWith('/orders/find/P38-21%2F1', {
      headers: { 'X-Order-Find-Token': 'find-token' },
    });
  });
});
