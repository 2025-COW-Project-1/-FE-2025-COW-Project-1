import { useRef, useState } from 'react';
import { Download } from 'lucide-react';
import type { AdminOrderStatus } from '../../api/admin/orders';
import {
  adminOrderExportApi,
  exportQuery,
  type FulfillmentMethod,
} from '../../api/admin/orderExport';
import { ApiError } from '../../api/core/client';
import Modal from '../ui/Modal';

type Props = {
  open: boolean;
  onClose: () => void;
  projectId?: number;
  /** 지금 보고 있는 상태 탭. 지정되면 파일에도 같은 상태만 담긴다. */
  status?: AdminOrderStatus;
  statusLabel?: string;
};

function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) return '관리자 로그인을 확인해주세요.';
    if (error.status === 404) return '프로젝트 또는 주문 데이터를 찾을 수 없습니다.';
    if (error.status === 400 || error.status === 422) return '다운로드 조건을 확인해주세요.';
  }
  return error instanceof Error ? error.message : '다운로드에 실패했습니다. 다시 시도해주세요.';
}

function saveFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export default function AdminOrderExportDialog({
  open,
  onClose,
  projectId,
  status,
  statusLabel,
}: Props) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [fulfillmentMethod, setFulfillmentMethod] = useState<FulfillmentMethod | ''>('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  const allOrders = projectId === undefined;

  const download = async () => {
    if (lock.current) return;
    const filters = {
      startDate,
      endDate,
      status,
      fulfillmentMethod: fulfillmentMethod || undefined,
    };
    try {
      exportQuery(filters, allOrders);
    } catch (err) {
      setError(errorMessage(err));
      return;
    }
    lock.current = true;
    setPending(true);
    setError('');
    setMessage('');
    try {
      const result = allOrders
        ? await adminOrderExportApi.all(filters)
        : await adminOrderExportApi.project(projectId, filters);
      saveFile(result.blob, result.fileName);
      setMessage('주문 파일 다운로드를 시작했습니다.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      lock.current = false;
      setPending(false);
    }
  };

  const fieldClassName = 'h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 font-normal';

  return (
    <Modal open={open} title="주문 목록 다운로드" onClose={onClose} closeDisabled={pending}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold">시작일
          <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)}
            className={fieldClassName} />
        </label>
        <label className="grid gap-1 text-sm font-semibold">종료일
          <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)}
            className={fieldClassName} />
        </label>
        <label className="grid gap-1 text-sm font-semibold sm:col-span-2">수령 방식
          <select value={fulfillmentMethod} onChange={(event) => setFulfillmentMethod(event.target.value as FulfillmentMethod | '')}
            className={fieldClassName}>
            <option value="">전체</option>
            <option value="PICKUP">현장 수령</option>
            <option value="DELIVERY">택배 배송</option>
          </select>
        </label>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-slate-600">
        {allOrders
          ? '전체 프로젝트 주문은 시작일과 종료일을 모두 입력해야 합니다.'
          : '날짜를 모두 비우면 이 프로젝트의 모든 주문을 받습니다.'}
        {status && statusLabel ? ` 지금 보고 있는 ‘${statusLabel}’ 상태의 주문만 파일에 담깁니다.` : ''}
      </p>
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      {message && <p role="status" className="mt-3 text-sm text-emerald-700">{message}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={pending}
          className="h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-40">닫기</button>
        <button type="button" onClick={() => void download()} disabled={pending}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-40">
          <Download size={16} aria-hidden="true" />{pending ? '파일 준비 중...' : 'XLSX 다운로드'}
        </button>
      </div>
    </Modal>
  );
}
