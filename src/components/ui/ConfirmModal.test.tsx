import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ConfirmModal from './ConfirmModal';

afterEach(cleanup);

it('확인 문구가 정확히 일치해야 삭제할 수 있다', () => {
  const confirm = vi.fn();
  render(<ConfirmModal open danger title="공지 삭제" verificationText="중요 공지" onConfirm={confirm} onClose={vi.fn()} />);
  const input = screen.getByRole('textbox', { name: '삭제할 공지 제목' });
  expect(input).toHaveFocus();
  const button = screen.getByRole('button', { name: '확인' });
  expect(button).toBeDisabled();
  fireEvent.change(input, { target: { value: '중요 공지 ' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  fireEvent.click(button);
  expect(confirm).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: '중요 공지' } });
  fireEvent.click(button);
  expect(confirm).toHaveBeenCalledTimes(1);
});

it('닫았다 다시 열거나 대상이 바뀌면 이전 입력을 재사용하지 않는다', () => {
  const props = { danger: true, verificationText: '제목', onConfirm: vi.fn(), onClose: vi.fn() };
  const view = render(<ConfirmModal open {...props} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '제목' } });
  view.rerender(<ConfirmModal open={false} {...props} />);
  view.rerender(<ConfirmModal open {...props} />);
  expect(screen.getByRole('textbox')).toHaveValue('');
  expect(screen.getByRole('button', { name: '확인' })).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '제목' } });
  view.rerender(<ConfirmModal open {...props} verificationText="다른 제목" />);
  expect(screen.getByRole('textbox')).toHaveValue('');
});

it('기존 확인 모달 동작과 외부 비활성화 조건을 유지한다', () => {
  const confirm = vi.fn();
  const close = vi.fn();
  const view = render(<ConfirmModal open onConfirm={confirm} onClose={close} />);
  expect(screen.getByRole('button', { name: '취소' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: '확인' }));
  expect(confirm).toHaveBeenCalledOnce();
  view.rerender(<ConfirmModal open confirmDisabled onConfirm={confirm} onClose={close} />);
  fireEvent.click(screen.getByRole('button', { name: '확인' }));
  expect(confirm).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(close).toHaveBeenCalledOnce();
});

it('키보드 포커스를 모달 안에 유지하고 Escape로 취소한다', () => {
  const close = vi.fn();
  render(<ConfirmModal open verificationText="제목" onConfirm={vi.fn()} onClose={close} />);
  const input = screen.getByRole('textbox');
  fireEvent.keyDown(input, { key: 'Tab', shiftKey: true });
  expect(screen.getByRole('button', { name: '취소' })).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
  expect(input).toHaveFocus();
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(close).toHaveBeenCalledOnce();
});

it('닫힌 모달은 스크롤 잠금과 기존 포커스를 복구한다', () => {
  const view = render(<><button>삭제 열기</button><ConfirmModal open={false} onConfirm={vi.fn()} onClose={vi.fn()} /></>);
  const trigger = screen.getByRole('button', { name: '삭제 열기' });
  trigger.focus();
  view.rerender(<><button>삭제 열기</button><ConfirmModal open onConfirm={vi.fn()} onClose={vi.fn()} /></>);
  expect(document.body.style.overflow).toBe('hidden');
  view.rerender(<><button>삭제 열기</button><ConfirmModal open={false} onConfirm={vi.fn()} onClose={vi.fn()} /></>);
  expect(document.body.style.overflow).toBe('');
  expect(trigger).toHaveFocus();
});
