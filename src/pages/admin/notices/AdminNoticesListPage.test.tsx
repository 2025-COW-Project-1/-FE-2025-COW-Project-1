import type { PropsWithChildren } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AdminNoticesListPage from './AdminNoticesListPage';
import ConfirmProvider from '../../../components/confirm/ConfirmProvider';
import { adminNoticesApi } from '../../../api/admin/notices';

vi.mock('../../../api/admin/notices', () => ({ adminNoticesApi: { list: vi.fn(), delete: vi.fn() } }));
vi.mock('../../../components/ui/Reveal', () => ({ default: ({ children }: PropsWithChildren) => <div>{children}</div> }));
vi.mock('../../../components/toast/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
const notice = { id: 1, title: '중요 공지', content: '내용' };
beforeEach(() => { vi.resetAllMocks(); vi.mocked(adminNoticesApi.list).mockResolvedValue([notice]); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function showPage() {
  return render(<MemoryRouter><ConfirmProvider><AdminNoticesListPage /></ConfirmProvider></MemoryRouter>);
}

it('제목 확인을 한 모달에서 완료한 경우에만 삭제 요청을 보낸다', async () => {
  const prompt = vi.spyOn(window, 'prompt');
  showPage();
  fireEvent.click(await screen.findByRole('button', { name: '삭제' }));
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: '삭제' })).toBeDisabled();
  expect(adminNoticesApi.delete).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole('textbox', { name: '삭제할 공지 제목' }), { target: { value: '중요 공지' } });
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '삭제' }));
  await waitFor(() => expect(adminNoticesApi.delete).toHaveBeenCalledWith('1'));
  expect(adminNoticesApi.delete).toHaveBeenCalledOnce();
  expect(prompt).not.toHaveBeenCalled();
});

it('입력을 마쳐도 취소하면 삭제하지 않는다', async () => {
  showPage();
  fireEvent.click(await screen.findByRole('button', { name: '삭제' }));
  fireEvent.change(screen.getByRole('textbox', { name: '삭제할 공지 제목' }), { target: { value: '중요 공지' } });
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(adminNoticesApi.delete).not.toHaveBeenCalled();
});

it('목록 요청 실패 후 다시 시도하면 목록이 복구된다', async () => {
  vi.mocked(adminNoticesApi.list).mockRejectedValueOnce(new Error('offline'));
  showPage();
  expect(screen.getByRole('status', { name: '공지사항 불러오는 중' })).toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
  expect(await screen.findByText('중요 공지')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(adminNoticesApi.list).toHaveBeenCalledTimes(2);
});
