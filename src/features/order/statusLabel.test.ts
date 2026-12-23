import { describe, expect, it } from 'vitest';
import { fulfillmentStageLabel } from './statusLabel';
import { buyerOrderStatusLabel } from './lookup';

describe('fulfillmentStageLabel', () => {
  it.each([
    ['IN_PRODUCTION', 'DELIVERY', '제작 중'],
    ['READY_TO_SHIP', 'DELIVERY', '배송 준비 완료'],
    ['READY_TO_SHIP', 'PICKUP', '수령 준비 완료'],
    ['DELIVERED', 'DELIVERY', '발송 완료'],
    ['DELIVERED', 'PICKUP', '수령 완료'],
    ['DELIVERED', undefined, '발송·수령 완료'],
  ])('%s + %s → %s', (status, method, label) => {
    expect(fulfillmentStageLabel(status, method)).toBe(label);
  });

  it('returns undefined for statuses outside the fulfillment stage', () => {
    expect(fulfillmentStageLabel('PAID', 'DELIVERY')).toBeUndefined();
    expect(fulfillmentStageLabel(undefined)).toBeUndefined();
  });
});

describe('buyerOrderStatusLabel', () => {
  it('keeps the existing payment-stage labels', () => {
    expect(buyerOrderStatusLabel('PENDING_DEPOSIT')).toBe('입금 대기');
    expect(buyerOrderStatusLabel('REFUNDED', 'DELIVERY')).toBe('환불 완료');
  });

  it('shows a Korean label instead of the raw enum after shipping', () => {
    expect(buyerOrderStatusLabel('DELIVERED', 'DELIVERY')).toBe('발송 완료');
    expect(buyerOrderStatusLabel('IN_PRODUCTION')).toBe('제작 중');
  });

  it('falls back to the raw value for an unknown status', () => {
    expect(buyerOrderStatusLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW');
  });
});
