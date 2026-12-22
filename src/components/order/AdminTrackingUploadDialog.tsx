import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import {
  adminOrdersApi,
  type TrackingUploadResult,
} from '../../api/admin/orders';
import { ApiError } from '../../api/core/client';
import Modal from '../ui/Modal';

type Props = {
  open: boolean;
  onClose: () => void;
  projectId: number;
  /** 한 건이라도 저장됐을 때 불린다. 주문 목록을 다시 불러오는 데 쓴다. */
  onUploaded: () => void;
};

function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) return '관리자 로그인을 확인해주세요.';
    if (error.status === 404) return '프로젝트를 찾을 수 없습니다.';
    if (error.message) return error.message;
  }
  return error instanceof Error && error.message
    ? error.message
    : '업로드에 실패했습니다. 다시 시도해주세요.';
}

export default function AdminTrackingUploadDialog({ open, onClose, projectId, onUploaded }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<TrackingUploadResult | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lock = useRef(false);

  const reset = () => {
    setFile(null);
    setError('');
    setResult(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const close = () => {
    if (pending) return;
    reset();
    onClose();
  };

  const upload = async () => {
    if (lock.current || !file) return;
    lock.current = true;
    setPending(true);
    setError('');
    try {
      const uploaded = await adminOrdersApi.uploadTrackingFile(projectId, file);
      setResult(uploaded);
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
      if (uploaded.successCount > 0) onUploaded();
    } catch (err) {
      setError(errorMessage(err));
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
    } finally {
      lock.current = false;
      setPending(false);
    }
  };

  const secondaryButton = 'h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-40';
  const primaryButton = 'inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-40';

  return (
    <Modal open={open} title="운송장 일괄 등록" onClose={close} closeDisabled={pending}
      maxWidthClassName="sm:max-w-xl">
      <input
        ref={inputRef}
        type="file"
        aria-label="운송장 엑셀 파일"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          setFile(event.target.files?.[0] ?? null);
          setError('');
          setResult(null);
        }}
      />

      {result ? (
        <div role="status">
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
            <div className="flex items-baseline gap-1.5"><dt>등록</dt>
              <dd className="text-2xl font-bold text-emerald-700">{result.successCount}</dd><span>건</span></div>
            <div className="flex items-baseline gap-1.5"><dt>실패</dt>
              <dd className={['text-2xl font-bold', result.failureCount > 0 ? 'text-amber-700' : 'text-slate-900'].join(' ')}>{result.failureCount}</dd><span>건</span></div>
            <div className="flex items-baseline gap-1.5"><dt>운송장이 비어 건너뜀</dt>
              <dd className="text-2xl font-bold text-slate-900">{result.skippedCount}</dd><span>건</span></div>
          </dl>
          {result.failures.length > 0 ? (
            <>
              <p className="mt-3 text-xs leading-relaxed text-slate-600">
                아래 행은 등록되지 않았습니다. 엑셀에서 고친 뒤 같은 파일을 다시 올리면 됩니다.
              </p>
              <div className="mt-3 max-h-64 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-600">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-semibold">행</th>
                      <th scope="col" className="px-3 py-2 font-semibold">주문번호</th>
                      <th scope="col" className="px-3 py-2 font-semibold">사유</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.failures.map((failure) => (
                      <tr key={failure.rowNumber} className="border-t border-slate-100">
                        <td className="px-3 py-2 tabular-nums">{failure.rowNumber}</td>
                        <td className="break-all px-3 py-2">{failure.orderNo ?? '-'}</td>
                        <td className="px-3 py-2 text-slate-700">{failure.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : result.successCount === 0 ? (
            <p className="mt-3 text-sm text-slate-600">등록할 운송장이 없었습니다. 파일의 ‘운송장’ 칸을 확인해주세요.</p>
          ) : null}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={reset} className={secondaryButton}>다른 파일 올리기</button>
            <button type="button" onClick={close} className={primaryButton}>확인</button>
          </div>
        </div>
      ) : file ? (
        <div>
          <p className="break-all rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-900">{file.name}</p>
          <p className="mt-3 text-sm leading-relaxed text-slate-700">
            이 파일로 등록할까요? 운송장이 저장되고, 배송 준비 완료 주문은 <strong>발송 완료</strong>로 바뀝니다.
            상태 변경은 되돌릴 수 없습니다.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={reset} disabled={pending} className={secondaryButton}>취소</button>
            <button type="button" onClick={() => void upload()} disabled={pending} className={primaryButton}>
              <Upload size={16} aria-hidden="true" />{pending ? '등록 중...' : '등록'}
            </button>
          </div>
        </div>
      ) : (
        <div>
          <ol className="list-decimal space-y-1 pl-5 text-sm leading-relaxed text-slate-700">
            <li>‘주문 목록 다운로드’로 받은 엑셀 파일을 엽니다.</li>
            <li>맨 끝 ‘운송장’ 칸에 번호를 채웁니다. 비워 둔 행은 건너뜁니다.</li>
            <li>그 파일을 그대로 선택합니다.</li>
          </ol>
          {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={close} className={secondaryButton}>닫기</button>
            <button type="button" onClick={() => inputRef.current?.click()} className={primaryButton}>
              <Upload size={16} aria-hidden="true" />엑셀 파일 선택
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
