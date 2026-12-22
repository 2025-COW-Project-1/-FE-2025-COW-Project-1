import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AdminTrackingUploadDialog from './AdminTrackingUploadDialog';
import { adminOrdersApi } from '../../api/admin/orders';

vi.mock('../../api/admin/orders', () => ({ adminOrdersApi: { uploadTrackingFile: vi.fn() } }));
beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

const file = () => new File(['x'], 'orders.xlsx');
const choose = (value: File) =>
  fireEvent.change(screen.getByLabelText('운송장 엑셀 파일'), { target: { files: [value] } });
const open = (props: { projectId?: number; onUploaded?: () => void; onClose?: () => void } = {}) =>
  render(
    <AdminTrackingUploadDialog
      open
      projectId={props.projectId ?? 1}
      onUploaded={props.onUploaded ?? vi.fn()}
      onClose={props.onClose ?? vi.fn()}
    />,
  );

it('renders nothing while closed', () => {
  render(<AdminTrackingUploadDialog open={false} projectId={1} onUploaded={vi.fn()} onClose={vi.fn()} />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('asks for confirmation before uploading the chosen file', () => {
  open();
  expect(screen.getByRole('button', { name: '엑셀 파일 선택' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '등록' })).not.toBeInTheDocument();

  choose(file());

  expect(screen.getByText('orders.xlsx')).toBeInTheDocument();
  expect(screen.getByText(/되돌릴 수 없습니다/)).toBeInTheDocument();
  expect(adminOrdersApi.uploadTrackingFile).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(screen.getByRole('button', { name: '엑셀 파일 선택' })).toBeInTheDocument();
  expect(adminOrdersApi.uploadTrackingFile).not.toHaveBeenCalled();
});

it('shows the counts and failed rows, and refreshes the order list', async () => {
  vi.mocked(adminOrdersApi.uploadTrackingFile).mockResolvedValue({
    successCount: 2,
    skippedCount: 1,
    failureCount: 1,
    failures: [{ rowNumber: 5, orderNo: 'ord-11', reason: 'INVALID_STATUS', message: '배송 준비 완료 상태의 주문만 발송 처리할 수 있습니다.' }],
  });
  const uploaded = vi.fn();
  open({ projectId: 7, onUploaded: uploaded });
  const chosen = file();
  choose(chosen);
  fireEvent.click(screen.getByRole('button', { name: '등록' }));

  const status = await screen.findByRole('status');
  expect(status).toHaveTextContent('등록2건');
  expect(status).toHaveTextContent('실패1건');
  expect(status).toHaveTextContent('건너뜀1건');
  expect(screen.getByText('ord-11')).toBeInTheDocument();
  expect(screen.getByText('배송 준비 완료 상태의 주문만 발송 처리할 수 있습니다.')).toBeInTheDocument();
  expect(adminOrdersApi.uploadTrackingFile).toHaveBeenCalledWith(7, chosen);
  expect(uploaded).toHaveBeenCalledTimes(1);
});

it('does not refresh the list when nothing was saved', async () => {
  vi.mocked(adminOrdersApi.uploadTrackingFile).mockResolvedValue({
    successCount: 0, skippedCount: 0, failureCount: 1,
    failures: [{ rowNumber: 2, orderNo: 'ord-99', reason: 'ORDER_NOT_FOUND', message: '이 프로젝트에서 주문번호를 찾을 수 없습니다.' }],
  });
  const uploaded = vi.fn();
  open({ onUploaded: uploaded });
  choose(file());
  fireEvent.click(screen.getByRole('button', { name: '등록' }));

  await screen.findByText('ord-99');
  expect(uploaded).not.toHaveBeenCalled();
});

it('returns to the file step with the error when the upload fails', async () => {
  vi.mocked(adminOrdersApi.uploadTrackingFile).mockRejectedValue(new Error("첫 줄에 '주문번호'와 '운송장' 칸이 있어야 합니다."));
  const uploaded = vi.fn();
  open({ onUploaded: uploaded });
  choose(file());
  fireEvent.click(screen.getByRole('button', { name: '등록' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('주문번호');
  expect(screen.getByRole('button', { name: '엑셀 파일 선택' })).toBeEnabled();
  expect(uploaded).not.toHaveBeenCalled();
});

it('clears the result when closed', async () => {
  vi.mocked(adminOrdersApi.uploadTrackingFile).mockResolvedValue({
    successCount: 1, skippedCount: 0, failureCount: 0, failures: [],
  });
  const closed = vi.fn();
  open({ onClose: closed });
  choose(file());
  fireEvent.click(screen.getByRole('button', { name: '등록' }));
  await screen.findByRole('status');

  fireEvent.click(screen.getByRole('button', { name: '확인' }));

  expect(closed).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});
