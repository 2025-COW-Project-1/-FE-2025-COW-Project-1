import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronLeft } from 'lucide-react';
import type { AdminOrderDetail, AdminOrderListItem } from '../../api/admin/orders';
import { nextOrderStatus } from '../../features/order/advanceStatus';
import {
  ADMIN_ORDER_METHOD_LABELS,
  adminOrderStatusBadgeClass,
  adminOrderStatusLabel,
  formatAdminDateTime,
  formatAdminMoney,
} from '../../features/order/adminOrderList';
import AdminBuyerEmailEditor from './AdminBuyerEmailEditor';
import AdminTrackingEditor from './AdminTrackingEditor';

const BUYER_TYPE_LABELS: Record<string, string> = {
  STUDENT: '재학생',
  STAFF: '교직원',
  EXTERNAL: '외부인',
  OUTSIDER: '외부인',
};

const CAMPUS_LABELS: Record<string, string> = {
  SEOUL: '인문캠(서울)',
  YONGIN: '자연캠(용인)',
};

type Props = {
  /** 프로젝트 화면이면 그 ID, 전체 프로젝트 주문 화면이면 undefined */
  projectId?: number;
  selectedOrder: AdminOrderListItem | null;
  /** 선택된 주문의 상세. 아직 못 받았으면 null */
  detail: AdminOrderDetail | null;
  loading: boolean;
  /** 상태 변경 등이 진행 중이라 버튼을 막아야 할 때 */
  busy: boolean;
  onClose: () => void;
  onAdvance: () => void;
  onConfirmPaid: () => void;
  onCancelOrRefundRequest: () => void;
  onConfirmRefund: () => void;
  onEmailSaved: () => void | Promise<void>;
  onTrackingSaved: (trackingInformation: string | null) => void;
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-slate-200 pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-[13px] font-bold text-primary">{title}</h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Rows({ rows }: { rows: Array<{ label: string; value?: ReactNode }> }) {
  const shown = rows.filter(
    (row) => row.value !== undefined && row.value !== null && row.value !== '',
  );
  if (shown.length === 0) return null;
  return (
    <dl className="grid grid-cols-[5.25rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
      {shown.map((row) => (
        <div key={row.label} className="contents">
          <dt className="text-slate-600">{row.label}</dt>
          <dd className="min-w-0 break-words text-slate-900">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const joinText = (...parts: Array<string | undefined>) =>
  parts.filter((part): part is string => Boolean(part?.trim())).join(' · ');

function DetailBody({
  projectId,
  listItem,
  detail,
  status,
  busy,
  onEmailSaved,
  onTrackingSaved,
}: {
  projectId?: number;
  listItem: AdminOrderListItem;
  detail: AdminOrderDetail;
  status?: string;
  busy: boolean;
  onEmailSaved: () => void | Promise<void>;
  onTrackingSaved: (trackingInformation: string | null) => void;
}) {
  const [emailEditing, setEmailEditing] = useState(false);
  // 환불 요청 주문은 환불 계좌를 바로 봐야 하므로 추가 정보를 펼쳐 둔다.
  const [extraOpen, setExtraOpen] = useState(status === 'REFUND_REQUESTED');
  const { order, buyer, fulfillment, items } = detail;
  const orderId = listItem.orderId;
  const depositDeadline = order?.depositDeadline ?? listItem.depositDeadline;
  const delivery = fulfillment?.method === 'DELIVERY';

  const history = [
    order?.canceledAt && `취소 시각: ${formatAdminDateTime(order.canceledAt)}`,
    order?.refundRequestedAt && `환불 요청 시각: ${formatAdminDateTime(order.refundRequestedAt)}`,
    order?.refundedAt && `환불 완료 시각: ${formatAdminDateTime(order.refundedAt)}`,
    order?.cancelReason &&
      `${status === 'REFUND_REQUESTED' || status === 'REFUNDED' ? '환불 사유' : '취소 사유'}: ${order.cancelReason}`,
  ].filter((line): line is string => Boolean(line));

  const address = [
    fulfillment?.postalCode ? `(${fulfillment.postalCode})` : undefined,
    fulfillment?.addressLine1,
    fulfillment?.addressLine2,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="space-y-4">
      {history.length > 0 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {history.map((line) => (
            <p key={line} className="break-words">{line}</p>
          ))}
        </div>
      )}

      <Section title={`주문 상품 ${items.length}종`}>
        {items.length === 0 ? (
          <p className="text-sm text-slate-600">주문 상품이 없습니다.</p>
        ) : (
          <ol className="space-y-2">
            {items.map((item, index) => (
              <li
                key={`${item.projectItemId ?? 'item'}-${index}`}
                className="flex gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"
              >
                <span aria-hidden="true" className="mt-0.5 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3 text-sm font-bold text-slate-900">
                    <span className="min-w-0 break-words">{item.itemName ?? `상품 #${item.projectItemId ?? '-'}`}</span>
                    <span className="shrink-0 tabular-nums">{formatAdminMoney(item.lineAmount)}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {item.options.length === 0 ? (
                      <span className="text-xs text-slate-600">옵션 없음</span>
                    ) : (
                      item.options.map((option, optionIndex) => (
                        <span
                          key={`${option.groupName ?? ''}-${option.valueName ?? ''}-${optionIndex}`}
                          className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-900"
                        >
                          {[option.groupName, option.valueName].filter(Boolean).join(' ')}
                        </span>
                      ))
                    )}
                    <span className="ml-auto text-[13px] font-bold text-primary">
                      수량 {item.quantity ?? '-'}
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
        <dl className="mt-3 space-y-1 text-sm">
          <div className="flex justify-between text-slate-600">
            <dt>상품 합계</dt><dd className="tabular-nums">{formatAdminMoney(order?.totalAmount)}</dd>
          </div>
          <div className="flex justify-between text-slate-600">
            <dt>배송비</dt><dd className="tabular-nums">{formatAdminMoney(order?.shippingFee)}</dd>
          </div>
          <div className="flex justify-between font-bold text-slate-900">
            <dt>최종 결제금액</dt><dd className="tabular-nums">{formatAdminMoney(order?.finalAmount)}</dd>
          </div>
        </dl>
      </Section>

      <Section title="입금">
        <Rows rows={[
          { label: '입금자명', value: order?.depositorName ?? listItem.depositorName ?? '-' },
          { label: '입금 마감', value: depositDeadline ? formatAdminDateTime(depositDeadline) : undefined },
        ]} />
      </Section>

      <Section title="수령 · 배송">
        {fulfillment ? (
          <Rows rows={[
            { label: '수령 방식', value: fulfillment.method ? (ADMIN_ORDER_METHOD_LABELS[fulfillment.method] ?? fulfillment.method) : undefined },
            { label: '받는 분', value: joinText(fulfillment.receiverName, fulfillment.receiverPhone) },
            { label: '주소', value: address },
            { label: '배송 메모', value: fulfillment.deliveryMemo },
            { label: '정보 확인', value: fulfillment.infoConfirmed === undefined ? undefined : fulfillment.infoConfirmed ? '확인 완료' : '미확인' },
            ...(delivery && projectId === undefined
              ? [{ label: '운송장', value: fulfillment.trackingInformation || '미등록' }]
              : []),
          ]} />
        ) : (
          <p className="text-sm text-slate-600">수령 정보가 없습니다.</p>
        )}
        {projectId !== undefined && delivery && (
          <AdminTrackingEditor
            key={`${projectId}-${orderId}`}
            projectId={projectId}
            orderId={orderId}
            initialValue={fulfillment?.trackingInformation ?? null}
            disabled={busy}
            onSaved={onTrackingSaved}
          />
        )}
      </Section>

      <Section title="구매자">
        {buyer ? (
          <>
            <Rows rows={[
              { label: '이름', value: buyer.name },
              { label: '연락처', value: buyer.phone },
              {
                label: '이메일',
                value: (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 break-all">{buyer.email ?? '-'}</span>
                    <button
                      type="button"
                      aria-expanded={emailEditing}
                      onClick={() => setEmailEditing((open) => !open)}
                      className="rounded-md border border-slate-300 px-2 py-0.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {emailEditing ? '닫기' : '수정'}
                    </button>
                  </span>
                ),
              },
            ]} />
            {emailEditing && (
              <AdminBuyerEmailEditor
                key={`${orderId}-${buyer.email ?? ''}`}
                orderId={orderId}
                initialEmail={buyer.email ?? ''}
                disabled={busy}
                onSaved={onEmailSaved}
              />
            )}
          </>
        ) : (
          <p className="text-sm text-slate-600">구매자 정보가 없습니다.</p>
        )}
      </Section>

      {buyer && (
        <section className="border-t border-slate-200 pt-3">
          <button
            type="button"
            aria-expanded={extraOpen}
            onClick={() => setExtraOpen((open) => !open)}
            className="flex min-h-9 w-full items-center justify-between gap-2 text-left text-[13px] font-bold text-primary"
          >
            추가 정보 (학적 · 환불 계좌 · 유입 경로)
            <ChevronDown size={16} aria-hidden="true" className={extraOpen ? 'rotate-180 transition' : 'transition'} />
          </button>
          {extraOpen && (
            <div className="mt-2">
              <Rows rows={[
                { label: '구매자 구분', value: buyer.buyerType ? (BUYER_TYPE_LABELS[buyer.buyerType] ?? buyer.buyerType) : undefined },
                { label: '캠퍼스', value: buyer.campus ? (CAMPUS_LABELS[buyer.campus] ?? buyer.campus) : undefined },
                { label: '학과/부서', value: buyer.departmentOrMajor },
                { label: '학번', value: buyer.studentNo },
                { label: '환불 계좌', value: joinText(buyer.refundBank, buyer.refundAccount) },
                { label: '유입 경로', value: buyer.referralSource },
              ]} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default function AdminOrderDetailPanel({
  projectId,
  selectedOrder,
  detail,
  loading,
  busy,
  onClose,
  onAdvance,
  onConfirmPaid,
  onCancelOrRefundRequest,
  onConfirmRefund,
  onEmailSaved,
  onTrackingSaved,
}: Props) {
  const status = detail?.order?.status ?? selectedOrder?.status;
  const method = detail?.fulfillment?.method ?? selectedOrder?.fulfillmentMethod;
  const next = nextOrderStatus(status);
  const buyerName = detail?.buyer?.name ?? selectedOrder?.buyerName ?? '주문';
  const orderNo = detail?.order?.orderNo ?? selectedOrder?.orderNo;
  const projectOrderNo = detail?.order?.projectOrderNo ?? selectedOrder?.projectOrderNo;
  const createdAt = detail?.order?.createdAt ?? selectedOrder?.createdAt;

  const primaryButton = 'h-11 flex-1 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-40';
  const quietButton = 'h-11 rounded-lg border border-rose-200 px-4 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40';

  const actions = selectedOrder && detail ? (
    <>
      {projectId !== undefined && status !== 'PENDING_DEPOSIT' && next && (
        <button type="button" onClick={onAdvance} disabled={busy} className={primaryButton}>
          {adminOrderStatusLabel(next, method)} 처리
        </button>
      )}
      {status === 'PENDING_DEPOSIT' && (
        <>
          <button type="button" onClick={projectId === undefined ? onConfirmPaid : onAdvance} disabled={busy} className={primaryButton}>
            입금 확인
          </button>
          <button type="button" onClick={onCancelOrRefundRequest} disabled={busy} className={quietButton}>
            주문 취소
          </button>
        </>
      )}
      {status === 'PAID' && (
        <button type="button" onClick={onCancelOrRefundRequest} disabled={busy} className={quietButton}>
          환불 요청 처리
        </button>
      )}
      {status === 'REFUND_REQUESTED' && (
        <button type="button" onClick={onConfirmRefund} disabled={busy} className={primaryButton}>
          환불 완료 확정
        </button>
      )}
    </>
  ) : null;
  const hasActions = Boolean(
    actions &&
      ((projectId !== undefined && status !== 'PENDING_DEPOSIT' && next) ||
        status === 'PENDING_DEPOSIT' ||
        status === 'PAID' ||
        status === 'REFUND_REQUESTED'),
  );

  return (
    <section
      aria-label="주문 상세"
      className="flex h-full min-h-0 flex-col bg-white lg:rounded-3xl lg:border lg:border-slate-200 lg:shadow-sm"
    >
      <div className="shrink-0 border-b border-slate-200 px-4 pb-3 pt-2 lg:px-5 lg:pt-5">
        <button
          type="button"
          onClick={onClose}
          className="-ml-1 flex min-h-11 items-center gap-1 text-sm font-semibold text-primary lg:hidden"
        >
          <ChevronLeft size={18} aria-hidden="true" />목록으로
        </button>
        {selectedOrder ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="min-w-0 break-words text-lg font-bold text-slate-900">
                {projectId !== undefined && projectOrderNo !== undefined ? `${projectOrderNo}번 · ` : ''}
                {buyerName}
              </h2>
              <span className={['shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold', adminOrderStatusBadgeClass(status)].join(' ')}>
                {adminOrderStatusLabel(status, method)}
              </span>
            </div>
            <p className="mt-1 break-all text-xs text-slate-600">
              주문번호 {orderNo ?? `#${selectedOrder.orderId}`} · {formatAdminDateTime(createdAt)}
            </p>
          </>
        ) : (
          <h2 className="text-lg font-bold text-slate-900">주문 상세</h2>
        )}
      </div>

      {hasActions && (
        <div className="order-last flex shrink-0 flex-wrap gap-2 border-t border-slate-200 px-4 py-3 lg:order-none lg:border-b lg:border-t-0 lg:px-5">
          {actions}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 lg:px-5">
        {!selectedOrder ? (
          <p className="text-sm text-slate-600">목록에서 주문을 선택해주세요.</p>
        ) : loading ? (
          <p className="text-sm text-slate-600">상세를 불러오는 중...</p>
        ) : !detail ? (
          <p role="alert" className="text-sm text-rose-700">주문 상세를 불러오지 못했습니다.</p>
        ) : (
          <DetailBody
            key={`${selectedOrder.orderId}-${status ?? ''}`}
            projectId={projectId}
            listItem={selectedOrder}
            detail={detail}
            status={status}
            busy={busy}
            onEmailSaved={onEmailSaved}
            onTrackingSaved={onTrackingSaved}
          />
        )}
      </div>
    </section>
  );
}
