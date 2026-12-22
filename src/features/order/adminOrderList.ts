import type {
  AdminOrderFulfillmentMethod,
  AdminOrderListItem,
  AdminOrderStatus,
} from '../../api/admin/orders';
import { fulfillmentStageLabel } from './statusLabel';

export type AdminOrderStatusFilter = 'ALL' | AdminOrderStatus;
export type AdminOrderMethodFilter = 'ALL' | AdminOrderFulfillmentMethod;

export const ADMIN_ORDER_STATUS_TABS: Array<{
  key: AdminOrderStatusFilter;
  label: string;
}> = [
  { key: 'ALL', label: '전체' },
  { key: 'PENDING_DEPOSIT', label: '입금 확인 필요' },
  { key: 'PAID', label: '입금 확인 완료' },
  { key: 'IN_PRODUCTION', label: '제작 중' },
  { key: 'READY_TO_SHIP', label: '배송 준비 완료' },
  { key: 'DELIVERED', label: '발송·수령 완료' },
  { key: 'CANCELED', label: '취소' },
  { key: 'REFUND_REQUESTED', label: '환불 요청' },
  { key: 'REFUNDED', label: '환불 완료' },
];

const STATUS_LABELS: Record<string, string> = {
  PENDING_DEPOSIT: '입금 확인 필요',
  PAID: '입금 확인 완료',
  CANCELED: '취소',
  REFUND_REQUESTED: '환불 요청',
  REFUNDED: '환불 완료',
};

export const ADMIN_ORDER_METHOD_LABELS: Record<string, string> = {
  PICKUP: '현장 수령',
  DELIVERY: '택배 배송',
};

export function adminOrderStatusLabel(
  status?: string,
  fulfillmentMethod?: string,
) {
  if (!status) return '-';
  return (
    STATUS_LABELS[status] ??
    fulfillmentStageLabel(status, fulfillmentMethod) ??
    status
  );
}

export function adminOrderStatusBadgeClass(status?: string) {
  switch (status) {
    case 'PENDING_DEPOSIT':
      return 'bg-amber-50 text-amber-800 ring-1 ring-amber-200';
    case 'PAID':
      return 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200';
    case 'READY_TO_SHIP':
      return 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200';
    case 'DELIVERED':
      return 'bg-green-50 text-green-800 ring-1 ring-green-200';
    case 'REFUND_REQUESTED':
      return 'bg-violet-50 text-violet-800 ring-1 ring-violet-200';
    case 'CANCELED':
      return 'bg-rose-50 text-rose-800 ring-1 ring-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 ring-1 ring-slate-200';
  }
}

const digitsOnly = (value: string) => value.replace(/\D/g, '');
const compact = (value: string) => value.replace(/\s+/g, '').toLowerCase();

/**
 * 검색어가 주문의 이름·전화번호·입금자명·주문번호·순번·상품 요약·운송장 중
 * 어디에든 들어 있으면 true. 띄어쓰기와 대소문자는 무시하고, 숫자로만 된
 * 검색어는 하이픈 없이 전화번호·운송장과도 비교한다.
 */
export function matchesAdminOrderSearch(
  order: AdminOrderListItem,
  rawQuery: string,
) {
  const query = compact(rawQuery);
  if (!query) return true;

  const texts = [
    order.buyerName,
    order.depositorName,
    order.orderNo,
    order.itemSummary,
    order.trackingInformation,
    order.buyerPhone,
  ].filter((value): value is string => Boolean(value));
  if (texts.some((value) => compact(value).includes(query))) return true;

  if (!/^\d+$/.test(query)) return false;
  if (order.projectOrderNo !== undefined && String(order.projectOrderNo) === query) {
    return true;
  }
  return [order.buyerPhone, order.trackingInformation].some(
    (value) => value !== undefined && digitsOnly(value).includes(query),
  );
}

export function filterAdminOrders(
  orders: AdminOrderListItem[],
  filters: {
    status: AdminOrderStatusFilter;
    method: AdminOrderMethodFilter;
    query: string;
  },
) {
  return orders.filter(
    (order) =>
      (filters.status === 'ALL' || order.status === filters.status) &&
      (filters.method === 'ALL' || order.fulfillmentMethod === filters.method) &&
      matchesAdminOrderSearch(order, filters.query),
  );
}

/** 상태 탭 옆에 붙는 건수. 수령 방식과 검색어는 적용하고 상태만 빼고 센다. */
export function countAdminOrdersByStatus(
  orders: AdminOrderListItem[],
  filters: { method: AdminOrderMethodFilter; query: string },
) {
  const counts: Partial<Record<AdminOrderStatusFilter, number>> = { ALL: 0 };
  for (const order of filterAdminOrders(orders, { ...filters, status: 'ALL' })) {
    counts.ALL = (counts.ALL ?? 0) + 1;
    counts[order.status] = (counts[order.status] ?? 0) + 1;
  }
  return counts;
}

/** 페이지 버튼에 보일 번호. 많으면 처음·끝·현재 주변만 남기고 사이는 null(…). */
export function pageNumbers(current: number, total: number): Array<number | null> {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const wanted = new Set([1, total, current - 1, current, current + 1]);
  const pages = [...wanted].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const result: Array<number | null> = [];
  pages.forEach((page, index) => {
    if (index > 0 && page - pages[index - 1] > 1) result.push(null);
    result.push(page);
  });
  return result;
}

export function formatAdminMoney(value?: number) {
  if (typeof value !== 'number') return '-';
  return `${value.toLocaleString('ko-KR')}원`;
}

export function formatAdminDateTime(value?: string) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

/** 목록용 짧은 날짜. 예: 12/22 17:08 */
export function formatAdminShortDateTime(value?: string) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
