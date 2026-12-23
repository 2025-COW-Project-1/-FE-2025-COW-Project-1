import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Search, Upload } from 'lucide-react';
import AdminOrderDetailPanel from '../../../components/order/AdminOrderDetailPanel';
import AdminOrderExportDialog from '../../../components/order/AdminOrderExportDialog';
import AdminTrackingUploadDialog from '../../../components/order/AdminTrackingUploadDialog';
import { canAdvanceTogether, nextOrderStatus } from '../../../features/order/advanceStatus';
import {
  ADMIN_ORDER_METHOD_LABELS,
  ADMIN_ORDER_STATUS_TABS,
  adminOrderStatusBadgeClass,
  adminOrderStatusLabel,
  countAdminOrdersByStatus,
  filterAdminOrders,
  formatAdminMoney,
  formatAdminShortDateTime,
  pageNumbers,
  type AdminOrderMethodFilter,
  type AdminOrderStatusFilter,
} from '../../../features/order/adminOrderList';
import { useFillViewportHeight } from '../../../hooks/useFillViewportHeight';
import { useConfirm } from '../../../components/confirm/useConfirm';
import { useToast } from '../../../components/toast/useToast';
import { ApiError } from '../../../api/core/client';
import {
  adminOrdersApi,
  type AdminOrderDetail,
  type AdminOrderListItem,
} from '../../../api/admin/orders';

const ORDERS_PER_PAGE = 20;

function toErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

function toAdminActionErrorMessage(
  error: unknown,
  action: 'confirm-paid' | 'cancel' | 'confirm-refund',
): string {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return '관리자 권한이 없어 요청을 처리할 수 없어요. 다시 로그인해주세요.';
    }
    if (error.status === 404) {
      return '주문을 찾을 수 없어요. 목록을 새로고침 후 다시 시도해주세요.';
    }
    if (error.status === 409) {
      return '현재 주문 상태에서는 해당 처리를 할 수 없어요. 최신 상태를 확인해주세요.';
    }
    if (error.status === 500 && action === 'cancel') {
      return '서버 내부 오류가 발생했어요. 메일 발송 또는 상태 변경 중 오류일 수 있어요.';
    }
  }

  const fallback =
    action === 'confirm-paid'
      ? '입금 확인 처리에 실패했어요.'
      : action === 'confirm-refund'
        ? '환불 완료 처리에 실패했어요.'
        : '처리에 실패했어요.';
  return toErrorMessage(error, fallback);
}

/** 프로젝트 화면에서는 프로젝트 안 순번, 전체 화면에서는 주문번호를 보여준다. */
function orderLabel(item: AdminOrderListItem, projectScoped: boolean) {
  if (projectScoped && item.projectOrderNo !== undefined) return String(item.projectOrderNo);
  return item.orderNo ?? `#${item.orderId}`;
}

export default function AdminOrdersPage({ projectId }: {
  /** 없으면 전체 프로젝트 주문 */
  projectId?: number;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const projectScoped = projectId !== undefined;
  const panelsRef = useRef<HTMLDivElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const panelsHeight = useFillViewportHeight(panelsRef);
  const [filter, setFilter] = useState<AdminOrderStatusFilter>('ALL');
  const [methodFilter, setMethodFilter] = useState<AdminOrderMethodFilter>('ALL');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState<AdminOrderListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState<AdminOrderDetail | null>(null);
  const [detailOrderId, setDetailOrderId] = useState<number | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [checkedIds, setCheckedIds] = useState<number[]>([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const actionLock = useRef(false);
  const listRequest = useRef(0);
  const detailRequest = useRef(0);

  const statistics = useQuery({
    queryKey: ['admin-project-order-statistics', projectId],
    queryFn: () => adminOrdersApi.statistics(projectId!),
    enabled: projectScoped,
  });
  const refreshStatistics = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-project-order-statistics'] });
  };

  // 상태·수령 방식·검색은 화면에서 거르므로 목록은 조건 없이 전부 받아 온다.
  const loadOrders = useCallback(async () => {
    const request = ++listRequest.current;
    setLoading(true);
    setError(null);
    try {
      const list = projectId === undefined
        ? await adminOrdersApi.list()
        : await adminOrdersApi.listByProject(projectId);
      if (request !== listRequest.current) return;
      setOrders(list);
      setCheckedIds((ids) => ids.filter((id) => list.some((item) => item.orderId === id)));
      if (list.length === 0) {
        setSelectedOrderId(null);
        setDetail(null);
        setDetailOrderId(null);
        return;
      }
      setSelectedOrderId((prev) => {
        if (prev && list.some((item) => item.orderId === prev)) return prev;
        return list[0].orderId;
      });
    } catch (err) {
      if (request !== listRequest.current) return;
      console.error(err);
      setError(toErrorMessage(err, '주문 목록을 불러오지 못했어요.'));
      setOrders([]);
      setCheckedIds([]);
      setSelectedOrderId(null);
      setDetail(null);
      setDetailOrderId(null);
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  }, [projectId]);

  const loadDetail = useCallback(
    async (orderId: number) => {
      const request = ++detailRequest.current;
      setDetailLoading(true);
      try {
        const data = await adminOrdersApi.getById(orderId);
        if (request !== detailRequest.current) return;
        setDetail(data);
        setDetailOrderId(orderId);
      } catch (err) {
        if (request !== detailRequest.current) return;
        console.error(err);
        toast.error(toErrorMessage(err, '주문 상세를 불러오지 못했어요.'));
        setDetail(null);
      } finally {
        if (request === detailRequest.current) setDetailLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    // 주문 목록 로드: 외부 데이터(서버)와 동기화하는 표준 패턴이라 예외 처리한다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadOrders();
    // Invalidate all outstanding requests, including manual refreshes after this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { listRequest.current++; };
  }, [loadOrders]);

  useEffect(() => {
    if (!selectedOrderId) return;
    // 선택된 주문 상세 로드: 외부 데이터(서버)와 동기화하는 표준 패턴이라 예외 처리한다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDetail(selectedOrderId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { detailRequest.current++; };
  }, [selectedOrderId, loadDetail]);

  const filteredOrders = useMemo(
    () => filterAdminOrders(orders, { status: filter, method: methodFilter, query }),
    [orders, filter, methodFilter, query],
  );
  const statusCounts = useMemo(
    () => countAdminOrdersByStatus(orders, { method: methodFilter, query }),
    [orders, methodFilter, query],
  );
  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / ORDERS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * ORDERS_PER_PAGE;
  const pageOrders = filteredOrders.slice(pageStart, pageStart + ORDERS_PER_PAGE);

  const selectedOrder = orders.find((item) => item.orderId === selectedOrderId) ?? null;
  const selectedDetail = detail && detailOrderId === selectedOrderId ? detail : null;
  const selectedStatus = selectedDetail?.order?.status ?? selectedOrder?.status;
  const checkedOrders = orders.filter((order) => checkedIds.includes(order.orderId));
  const busy = actionLoading || loading;
  const selectionAllowed = (item: AdminOrderListItem) => checkedIds.includes(item.orderId) ||
    canAdvanceTogether([...checkedOrders.map((order) => order.status), item.status]);
  const toggleChecked = (item: AdminOrderListItem) => {
    if (busy || !selectionAllowed(item)) return;
    setCheckedIds((ids) => ids.includes(item.orderId) ? ids.filter((id) => id !== item.orderId) : [...ids, item.orderId]);
  };

  const resetListPosition = () => {
    setPage(1);
    if (listScrollRef.current) listScrollRef.current.scrollTop = 0;
  };

  const handleAdvance = async (bulk: boolean) => {
    if (projectId === undefined || actionLock.current || busy || detailLoading) return;
    const ids = bulk ? checkedIds : selectedOrderId ? [selectedOrderId] : [];
    const statuses = bulk ? checkedOrders.map((order) => order.status) : selectedStatus ? [selectedStatus] : [];
    if (!canAdvanceTogether(statuses) || ids.length !== statuses.length) return;
    actionLock.current = true;
    setActionLoading(true);
    try {
      const ok = await confirm.open({
        title: `${ids.length}건 주문 상태 진행`,
        description: `${adminOrderStatusLabel(statuses[0])} → ${adminOrderStatusLabel(nextOrderStatus(statuses[0]))}\n다른 프로젝트 상품이 포함된 경우 해당 주문 전체의 상태가 함께 변경됩니다. 일괄 처리는 한 건이라도 실패하면 전체 취소됩니다.`,
        confirmText: '상태 변경', cancelText: '닫기',
      });
      if (!ok) return;
      try {
        if (bulk) await adminOrdersApi.advanceStatuses(projectId, ids);
        else await adminOrdersApi.advanceStatus(projectId, ids[0]);
        toast.success(`${ids.length}건의 주문 상태를 변경했습니다.`);
      } catch (err) {
        toast.error(err instanceof ApiError && err.status === 409
          ? '주문 상태 충돌 또는 재고 부족으로 처리하지 못했습니다. 최신 상태를 확인해주세요.'
          : '처리 결과를 확인하지 못했습니다. 최신 주문 상태를 확인한 후 다시 시도해주세요.');
      }
      setCheckedIds([]);
      refreshStatistics();
      await loadOrders();
      if (selectedOrderId) await loadDetail(selectedOrderId);
    } finally {
      actionLock.current = false;
      setActionLoading(false);
    }
  };

  const handleConfirmPaid = async () => {
    if (!selectedOrderId) return;
    if (selectedStatus !== 'PENDING_DEPOSIT') {
      toast.error('입금 확인은 입금 확인 필요 상태에서만 처리할 수 있어요.');
      return;
    }

    const ok = await confirm.open({
      title: '입금 확인 처리',
      description: '이 주문을 입금 확인 완료 상태로 변경할까요?',
      confirmText: '확정',
      cancelText: '취소',
    });
    if (!ok) return;

    setActionLoading(true);
    try {
      await adminOrdersApi.confirmPaid(selectedOrderId);
      refreshStatistics();
      toast.success('입금 확인 완료 처리했습니다.');
      await loadOrders();
      await loadDetail(selectedOrderId);
    } catch (err) {
      console.error(err);
      toast.error(toAdminActionErrorMessage(err, 'confirm-paid'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelOrRefundRequest = async () => {
    if (!selectedOrderId) return;
    if (selectedStatus !== 'PENDING_DEPOSIT' && selectedStatus !== 'PAID') {
      toast.error('현재 주문 상태에서는 취소/환불요청 처리가 불가능해요.');
      return;
    }

    const ok = await confirm.open({
      title: selectedStatus === 'PAID' ? '환불 요청 처리' : '주문 취소',
      description:
        selectedStatus === 'PAID'
          ? '이 주문을 환불 요청 상태로 변경할까요?'
          : '이 주문을 취소 상태로 변경할까요?',
      confirmText: '처리',
      cancelText: '닫기',
    });
    if (!ok) return;

    const reason = window.prompt('취소/환불 사유를 입력하세요. (선택)');

    setActionLoading(true);
    try {
      await adminOrdersApi.cancelOrRequestRefund(
        selectedOrderId,
        reason?.trim() || undefined,
      );
      refreshStatistics();
      toast.success('요청을 처리했습니다.');
      await loadOrders();
      await loadDetail(selectedOrderId);
    } catch (err) {
      console.error(err);
      toast.error(toAdminActionErrorMessage(err, 'cancel'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmRefund = async () => {
    if (!selectedOrderId) return;
    if (selectedStatus !== 'REFUND_REQUESTED') {
      toast.error('환불 완료는 환불 요청 상태에서만 처리할 수 있어요.');
      return;
    }

    const ok = await confirm.open({
      title: '환불 완료 처리',
      description: '이 주문을 환불 완료 상태로 변경할까요?',
      confirmText: '확정',
      cancelText: '취소',
    });
    if (!ok) return;

    setActionLoading(true);
    try {
      await adminOrdersApi.confirmRefund(selectedOrderId);
      refreshStatistics();
      toast.success('환불 완료 처리했습니다.');
      await loadOrders();
      await loadDetail(selectedOrderId);
    } catch (err) {
      console.error(err);
      toast.error(toAdminActionErrorMessage(err, 'confirm-refund'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleOrderSelect = (orderId: number) => {
    if (actionLoading) return;
    setDetailOpen(true);
    if (orderId === selectedOrderId) return;
    setDetail(null);
    setDetailOrderId(null);
    setSelectedOrderId(orderId);
  };

  const handleTrackingSaved = (trackingInformation: string | null) => {
    setDetail((current) => current?.fulfillment
      ? { ...current, fulfillment: { ...current.fulfillment, trackingInformation } }
      : current);
    setOrders((list) => list.map((item) => item.orderId === selectedOrderId
      ? { ...item, trackingInformation: trackingInformation ?? undefined }
      : item));
    // 편집기 안의 완료 문구는 값이 갱신되면서 바로 지워지므로 토스트로 알린다.
    toast.success(trackingInformation ? '운송장 정보를 저장했습니다.' : '운송장 정보를 삭제했습니다.');
  };

  const handleUploaded = () => {
    refreshStatistics();
    void loadOrders();
    if (selectedOrderId) void loadDetail(selectedOrderId);
  };

  const activeTab = ADMIN_ORDER_STATUS_TABS.find((tab) => tab.key === filter);
  const filtering = filter !== 'ALL' || methodFilter !== 'ALL' || query.trim() !== '';
  const nextCheckedLabel = adminOrderStatusLabel(nextOrderStatus(checkedOrders[0]?.status));
  const fieldClassName = 'h-11 rounded-lg border border-slate-300 bg-white text-sm';

  return (
    <div
      ref={panelsRef}
      style={panelsHeight ? { height: panelsHeight } : undefined}
      className="mt-4 grid min-h-0 grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_23rem]"
    >
      <section
        aria-label="주문 목록"
        className="flex min-h-0 min-w-0 flex-col rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 lg:h-full"
      >
        <div className="flex shrink-0 flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900">주문 목록</h2>
            {projectScoped ? (
              statistics.isPending ? (
                <p className="mt-1 text-sm text-slate-600">통계를 불러오는 중...</p>
              ) : statistics.isError ? (
                <p role="alert" className="mt-1 text-sm text-rose-700">
                  통계를 불러오지 못했습니다.
                  <button type="button" className="ml-2 underline" onClick={() => void statistics.refetch()}>다시 시도</button>
                </p>
              ) : (
                <p
                  className="mt-1 text-sm text-slate-600"
                  title="통계는 상태 필터·검색과 무관합니다. 입금 대기·취소·환불 완료는 제외되며 환불 요청은 포함됩니다."
                >
                  집계 대상 주문{' '}
                  <strong className="text-slate-900">{statistics.data?.orderCount.toLocaleString('ko-KR')}건</strong>
                  {' · '}상품 주문금액{' '}
                  <strong className="text-slate-900">{statistics.data?.totalOrderAmount.toLocaleString('ko-KR')}원</strong>{' '}
                  <span className="text-xs">(배송비·입금 대기·취소·환불 완료 제외)</span>
                </p>
              )
            ) : (
              <p className="mt-1 text-sm text-slate-600">전체 프로젝트의 주문입니다.</p>
            )}
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <button type="button" onClick={() => setExportOpen(true)}
              className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2 text-[13px] font-semibold text-slate-900 hover:bg-slate-50 sm:px-4 sm:text-sm">
              <Download size={16} aria-hidden="true" />주문 목록 다운로드
            </button>
            {projectScoped && (
              <button type="button" onClick={() => setUploadOpen(true)}
                className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-primary px-2 text-[13px] font-semibold text-white sm:px-4 sm:text-sm">
                <Upload size={16} aria-hidden="true" />운송장 일괄 등록
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 flex shrink-0 flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-40 sm:max-w-md">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              aria-label="주문 검색"
              value={query}
              onChange={(event) => { setQuery(event.target.value); resetListPosition(); }}
              placeholder="이름, 전화번호, 입금자명, 주문번호"
              className={`${fieldClassName} w-full pl-9 pr-3`}
            />
          </div>
          <select
            aria-label="수령 방식"
            value={methodFilter}
            onChange={(event) => { setMethodFilter(event.target.value as AdminOrderMethodFilter); resetListPosition(); }}
            className={`${fieldClassName} px-2`}
          >
            <option value="ALL">수령 방식 전체</option>
            <option value="PICKUP">현장 수령</option>
            <option value="DELIVERY">택배 배송</option>
          </select>
        </div>

        <div role="group" aria-label="주문 상태" className="no-scrollbar mt-2 flex shrink-0 gap-4 overflow-x-auto border-b border-slate-200">
          {ADMIN_ORDER_STATUS_TABS.map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                aria-pressed={active}
                disabled={actionLoading}
                onClick={() => { setFilter(tab.key); setCheckedIds([]); resetListPosition(); }}
                className={[
                  '-mb-px flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-0.5 text-sm transition',
                  active
                    ? 'border-primary font-bold text-primary'
                    : 'border-transparent font-medium text-slate-600 hover:text-slate-900',
                ].join(' ')}
              >
                {tab.label}
                <span className="text-xs tabular-nums">{statusCounts[tab.key] ?? 0}</span>
              </button>
            );
          })}
        </div>

        {projectScoped && checkedIds.length > 0 && (
          <div className="mt-3 flex shrink-0 flex-wrap items-center gap-3 rounded-xl bg-primary/5 px-3 py-2 text-sm">
            <span className="font-semibold">{checkedIds.length}/200건 선택</span>
            <button type="button" onClick={() => setCheckedIds([])} disabled={actionLoading} className="underline disabled:opacity-40">선택 해제</button>
            <button type="button" onClick={() => void handleAdvance(true)}
              disabled={busy || detailLoading || !canAdvanceTogether(checkedOrders.map((order) => order.status))}
              className="ml-auto h-10 rounded-lg bg-primary px-3 font-semibold text-white disabled:opacity-40">
              {actionLoading ? '처리 중...' : `선택 주문 ${nextCheckedLabel} 처리`}
            </button>
          </div>
        )}

        <div ref={listScrollRef} className="mt-2 min-h-0 flex-1 overflow-auto overscroll-contain">
          {loading && orders.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-600">목록을 불러오는 중...</p>
          ) : error ? (
            <p role="alert" className="py-10 text-center text-sm font-semibold text-rose-700">{error}</p>
          ) : orders.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-600">주문이 없습니다.</p>
          ) : filteredOrders.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-600">조건에 맞는 주문이 없습니다.</p>
          ) : (
            <>
              <ul className="space-y-2 md:hidden">
                {pageOrders.map((item) => {
                  const selected = selectedOrderId === item.orderId;
                  const label = orderLabel(item, projectScoped);
                  return (
                    <li key={item.orderId} className="flex items-stretch gap-2">
                      {projectScoped && (
                        <label className="flex w-9 shrink-0 items-center justify-center">
                          <input type="checkbox" aria-label={`${label} ${item.buyerName ?? ''} 선택`}
                            className="h-5 w-5"
                            checked={checkedIds.includes(item.orderId)}
                            disabled={busy || !selectionAllowed(item)}
                            onChange={() => toggleChecked(item)} />
                        </label>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOrderSelect(item.orderId)}
                        className={[
                          'min-w-0 flex-1 rounded-2xl border px-3.5 py-3 text-left transition',
                          selected ? 'border-primary bg-primary/5' : 'border-slate-200 bg-white',
                        ].join(' ')}
                      >
                        <span className="flex items-center gap-2">
                          <span className="shrink-0 break-all text-[13px] font-semibold tabular-nums text-slate-600">{label}</span>
                          <span className="min-w-0 truncate text-[15px] font-bold text-slate-900">{item.buyerName ?? '-'}</span>
                          <span className={['ml-auto shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold', adminOrderStatusBadgeClass(item.status)].join(' ')}>
                            {adminOrderStatusLabel(item.status, item.fulfillmentMethod)}
                          </span>
                        </span>
                        {item.itemSummary && (
                          <span className="mt-1 block truncate text-[13px] text-slate-700">{item.itemSummary}</span>
                        )}
                        <span className="mt-1 flex gap-2 text-[13px] text-slate-600">
                          <span className="font-semibold tabular-nums text-slate-900">{formatAdminMoney(item.finalAmount)}</span>
                          <span>{item.fulfillmentMethod ? (ADMIN_ORDER_METHOD_LABELS[item.fulfillmentMethod] ?? item.fulfillmentMethod) : '-'}</span>
                          <span className="ml-auto tabular-nums">{formatAdminShortDateTime(item.createdAt)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <table className="hidden w-full text-sm md:table">
                <thead className="sticky top-0 z-10 bg-white">
                  <tr className="text-left text-xs font-semibold text-slate-600">
                    {projectScoped && <th scope="col" className="w-10 px-2 py-2"><span className="sr-only">선택</span></th>}
                    <th scope="col" className="px-2 py-2">{projectScoped ? '번호' : '주문번호'}</th>
                    <th scope="col" className="px-2 py-2">구매자</th>
                    <th scope="col" className="px-2 py-2">상태</th>
                    <th scope="col" className="hidden px-2 py-2 xl:table-cell">상품</th>
                    <th scope="col" className="px-2 py-2">수령 방식</th>
                    <th scope="col" className="px-2 py-2 text-right">금액</th>
                    <th scope="col" className="px-2 py-2">주문일</th>
                  </tr>
                </thead>
                <tbody>
                  {pageOrders.map((item) => {
                    const selected = selectedOrderId === item.orderId;
                    const label = orderLabel(item, projectScoped);
                    return (
                      <tr
                        key={item.orderId}
                        onClick={() => handleOrderSelect(item.orderId)}
                        aria-selected={selected}
                        className={[
                          'cursor-pointer border-t border-slate-100 transition',
                          selected ? 'bg-primary/5' : 'hover:bg-slate-50',
                        ].join(' ')}
                      >
                        {projectScoped && (
                          <td className="px-2 py-2" onClick={(event) => event.stopPropagation()}>
                            <input type="checkbox" aria-label={`${label} ${item.buyerName ?? ''} 선택`}
                              checked={checkedIds.includes(item.orderId)}
                              disabled={busy || !selectionAllowed(item)}
                              onChange={() => toggleChecked(item)} />
                          </td>
                        )}
                        <td className="whitespace-nowrap px-2 py-2.5 font-semibold tabular-nums text-slate-600">
                          <button type="button" onClick={(event) => { event.stopPropagation(); handleOrderSelect(item.orderId); }}
                            className="text-left hover:underline" aria-label={`${label} ${item.buyerName ?? ''} 주문 상세 보기`}>
                            {label}
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5 font-semibold text-slate-900">{item.buyerName ?? '-'}</td>
                        <td className="whitespace-nowrap px-2 py-2.5">
                          <span className={['rounded-full px-2.5 py-0.5 text-xs font-semibold', adminOrderStatusBadgeClass(item.status)].join(' ')}>
                            {adminOrderStatusLabel(item.status, item.fulfillmentMethod)}
                          </span>
                        </td>
                        <td className="hidden max-w-[14rem] truncate px-2 py-2.5 text-slate-700 xl:table-cell" title={item.itemSummary}>
                          {item.itemSummary || '-'}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-slate-700">
                          {item.fulfillmentMethod ? (ADMIN_ORDER_METHOD_LABELS[item.fulfillmentMethod] ?? item.fulfillmentMethod) : '-'}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums text-slate-900">{formatAdminMoney(item.finalAmount)}</td>
                        <td className="whitespace-nowrap px-2 py-2.5 tabular-nums text-slate-600">{formatAdminShortDateTime(item.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </div>

        {filteredOrders.length > 0 && (
          <div className="mt-3 grid shrink-0 grid-cols-1 items-center gap-2 border-t border-slate-100 pt-3 sm:grid-cols-[1fr_auto_1fr]">
            <p className="text-center text-[13px] text-slate-600 sm:text-left">
              {filtering ? `${activeTab?.label ?? ''} ${filteredOrders.length}건 중 ` : `${filteredOrders.length}건 중 `}
              {pageStart + 1}–{pageStart + pageOrders.length}
            </p>
            {totalPages > 1 && (
              <nav aria-label="주문 목록 페이지" className="flex flex-wrap items-center justify-center gap-1">
                <button type="button" onClick={() => { setPage(currentPage - 1); if (listScrollRef.current) listScrollRef.current.scrollTop = 0; }}
                  disabled={currentPage === 1}
                  className="h-10 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 disabled:opacity-40">이전</button>
                {pageNumbers(currentPage, totalPages).map((number, index) => number === null ? (
                  <span key={`gap-${index}`} aria-hidden="true" className="px-1 text-slate-500">…</span>
                ) : (
                  <button key={number} type="button"
                    aria-current={number === currentPage ? 'page' : undefined}
                    onClick={() => { setPage(number); if (listScrollRef.current) listScrollRef.current.scrollTop = 0; }}
                    className={[
                      'h-10 min-w-10 rounded-lg border px-2 text-[13px] font-semibold transition',
                      number === currentPage
                        ? 'border-primary bg-primary text-white'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50',
                    ].join(' ')}>
                    {number}
                  </button>
                ))}
                <button type="button" onClick={() => { setPage(currentPage + 1); if (listScrollRef.current) listScrollRef.current.scrollTop = 0; }}
                  disabled={currentPage === totalPages}
                  className="h-10 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 disabled:opacity-40">다음</button>
              </nav>
            )}
          </div>
        )}
      </section>

      <div className={[
        detailOpen ? 'fixed inset-0 z-[60]' : 'hidden',
        'lg:static lg:z-auto lg:block lg:h-full lg:min-h-0',
      ].join(' ')}>
        <AdminOrderDetailPanel
          projectId={projectId}
          selectedOrder={selectedOrder}
          detail={selectedDetail}
          loading={detailLoading}
          busy={busy || detailLoading}
          onClose={() => setDetailOpen(false)}
          onAdvance={() => void handleAdvance(false)}
          onConfirmPaid={() => void handleConfirmPaid()}
          onCancelOrRefundRequest={() => void handleCancelOrRefundRequest()}
          onConfirmRefund={() => void handleConfirmRefund()}
          onEmailSaved={async () => {
            if (selectedOrderId) await loadDetail(selectedOrderId);
            toast.success('주문자 이메일을 정정하고 새 조회 링크를 발송했어요.');
          }}
          onTrackingSaved={handleTrackingSaved}
        />
      </div>

      <AdminOrderExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        projectId={projectId}
        status={filter === 'ALL' ? undefined : filter}
        statusLabel={activeTab?.label}
      />
      {projectScoped && (
        <AdminTrackingUploadDialog
          open={uploadOpen}
          onClose={() => setUploadOpen(false)}
          projectId={projectId}
          onUploaded={handleUploaded}
        />
      )}
    </div>
  );
}
