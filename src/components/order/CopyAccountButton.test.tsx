import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CopyAccountButton from './CopyAccountButton';

const { success, error, writeText } = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), writeText: vi.fn() }));
vi.mock('../toast/useToast', () => ({ useToast: () => ({ success, error }) }));
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal('navigator', { clipboard: { writeText } });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('계좌번호만 복사하고 2초 동안 성공 표시를 유지한다', async () => {
  writeText.mockResolvedValue(undefined);
  render(<CopyAccountButton accountNumber="123-456" />);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '계좌번호 복사' })));
  expect(writeText).toHaveBeenCalledWith('123-456');
  expect(screen.getByRole('button', { name: '계좌번호 복사 완료' })).toBeInTheDocument();
  expect(success).toHaveBeenCalledTimes(1);
  act(() => vi.advanceTimersByTime(2000));
  expect(screen.getByRole('button', { name: '계좌번호 복사' })).toBeInTheDocument();
});

it('실패 시 성공 표시 없이 안내하고 다시 시도할 수 있다', async () => {
  writeText.mockRejectedValue(new Error('denied'));
  render(<CopyAccountButton accountNumber="123" />);
  await act(async () => fireEvent.click(screen.getByRole('button')));
  expect(error).toHaveBeenCalledTimes(1);
  expect(success).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: '계좌번호 복사' })).toBeEnabled();
});

it('다른 계좌번호로 바뀌면 이전 성공 표시를 사용하지 않는다', async () => {
  writeText.mockResolvedValue(undefined);
  const view = render(<CopyAccountButton accountNumber="123" />);
  await act(async () => fireEvent.click(screen.getByRole('button')));
  view.rerender(<CopyAccountButton accountNumber="456" />);
  expect(screen.getByRole('button', { name: '계좌번호 복사' })).toBeInTheDocument();
});

it('진행 중 중복 클릭을 막고 화면을 떠난 뒤 응답은 표시하지 않는다', async () => {
  let resolve!: () => void;
  writeText.mockReturnValue(new Promise<void>(done => { resolve = done; }));
  const view = render(<CopyAccountButton accountNumber="123" />);
  fireEvent.click(screen.getByRole('button'));
  fireEvent.click(screen.getByRole('button'));
  expect(writeText).toHaveBeenCalledTimes(1);
  view.unmount();
  await act(async () => resolve());
  expect(success).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
