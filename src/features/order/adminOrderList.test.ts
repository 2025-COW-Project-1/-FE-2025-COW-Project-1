import { describe, expect, it } from 'vitest';
import type { AdminOrderListItem } from '../../api/admin/orders';
import {
  countAdminOrdersByStatus,
  filterAdminOrders,
  matchesAdminOrderSearch,
  pageNumbers,
} from './adminOrderList';

const order = (patch: Partial<AdminOrderListItem>): AdminOrderListItem => ({
  orderId: 1,
  status: 'READY_TO_SHIP',
  fulfillmentMethod: 'DELIVERY',
  ...patch,
});

describe('matchesAdminOrderSearch', () => {
  const target = order({
    orderNo: '20261222a7k3q9',
    projectOrderNo: 91,
    buyerName: '홍길동',
    depositorName: '홍부모',
    buyerPhone: '010-1234-5678',
    itemSummary: '후리스(차콜/L) x1, 스티커 x2',
    trackingInformation: 'CJ대한통운 1234-5678-9012',
  });

  it.each([
    ['', '빈 검색어'],
    ['홍길', '구매자 이름 일부'],
    ['홍부모', '입금자명'],
    ['A7K3', '주문번호 (대소문자 무시)'],
    ['5678', '전화번호 뒤 4자리'],
    ['01012345678', '하이픈 없는 전화번호'],
    ['91', '프로젝트 순번'],
    ['차콜/L', '상품 옵션'],
    ['후리스 (차콜', '띄어쓰기가 달라도'],
    ['123456789012', '하이픈 없는 운송장'],
  ])('matches %s — %s', (query) => {
    expect(matchesAdminOrderSearch(target, query)).toBe(true);
  });

  it.each(['김철수', '9999', '네이비', '92'])('does not match %s', (query) => {
    expect(matchesAdminOrderSearch(target, query)).toBe(false);
  });
});

describe('filterAdminOrders / countAdminOrdersByStatus', () => {
  const orders = [
    order({ orderId: 1, buyerName: '홍길동', status: 'READY_TO_SHIP' }),
    order({ orderId: 2, buyerName: '홍길순', status: 'PAID', fulfillmentMethod: 'PICKUP' }),
    order({ orderId: 3, buyerName: '김민지', status: 'READY_TO_SHIP' }),
  ];

  it('applies status, method and search together', () => {
    const result = filterAdminOrders(orders, { status: 'READY_TO_SHIP', method: 'DELIVERY', query: '홍' });
    expect(result.map((item) => item.orderId)).toEqual([1]);
  });

  it('counts per status after method and search, ignoring the status tab', () => {
    expect(countAdminOrdersByStatus(orders, { method: 'ALL', query: '홍' })).toEqual({
      ALL: 2,
      READY_TO_SHIP: 1,
      PAID: 1,
    });
    expect(countAdminOrdersByStatus(orders, { method: 'PICKUP', query: '' })).toEqual({ ALL: 1, PAID: 1 });
  });
});

describe('pageNumbers', () => {
  it('lists every page when there are few', () => {
    expect(pageNumbers(2, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it('keeps first, last and neighbours with gaps when there are many', () => {
    expect(pageNumbers(1, 19)).toEqual([1, 2, null, 19]);
    expect(pageNumbers(10, 19)).toEqual([1, null, 9, 10, 11, null, 19]);
    expect(pageNumbers(19, 19)).toEqual([1, null, 18, 19]);
  });
});
