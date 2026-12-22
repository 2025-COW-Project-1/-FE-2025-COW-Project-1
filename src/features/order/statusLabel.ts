/**
 * 제작·배송 단계의 주문 상태 문구.
 *
 * 실시간 배송 조회가 없어 DELIVERED는 "도착"이 아니라 "보냈다/건넸다"는 뜻이다.
 * 택배는 운송장을 등록한 시점, 현장 수령은 물건을 건넨 시점에 이 상태가 된다.
 */
export function fulfillmentStageLabel(
  status?: string,
  fulfillmentMethod?: string,
): string | undefined {
  const pickup = fulfillmentMethod === 'PICKUP';
  switch (status) {
    case 'IN_PRODUCTION':
      return '제작 중';
    case 'READY_TO_SHIP':
      return pickup ? '수령 준비 완료' : '배송 준비 완료';
    case 'DELIVERED':
      if (pickup) return '수령 완료';
      return fulfillmentMethod === 'DELIVERY' ? '발송 완료' : '발송·수령 완료';
    default:
      return undefined;
  }
}
