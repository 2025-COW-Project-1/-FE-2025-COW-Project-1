import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import StockAdjustModal from './StockAdjustModal';

function renderModal(props: Partial<Parameters<typeof StockAdjustModal>[0]> = {}) {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  render(
    <StockAdjustModal
      title="재고 조정"
      targetLabel="명지공방 머그컵"
      current={12}
      onClose={() => {}}
      onSubmit={onSubmit}
      {...props}
    />,
  );
  return { onSubmit: (props.onSubmit as typeof onSubmit | undefined) ?? onSubmit };
}

it('줄이기로 입력한 수량을 음수 증감량으로 반영한다', async () => {
  const { onSubmit } = renderModal();

  fireEvent.click(screen.getByRole('button', { name: '줄이기' }));
  fireEvent.change(screen.getByLabelText('변경 수량'), { target: { value: '3' } });

  expect(screen.getByText('9개')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '반영' }));

  await waitFor(() =>
    expect(onSubmit).toHaveBeenCalledWith({ kind: 'delta', delta: -3 }),
  );
});

it('현재 수량보다 많이 줄이면 오류를 보여주고 반영을 막는다', () => {
  const { onSubmit } = renderModal({ current: 3 });

  fireEvent.click(screen.getByRole('button', { name: '줄이기' }));
  fireEvent.change(screen.getByLabelText('변경 수량'), { target: { value: '5' } });

  expect(screen.getByRole('alert')).toHaveTextContent('3개 이하로 입력해주세요');
  expect(screen.getByRole('button', { name: '반영' })).toBeDisabled();
  expect(onSubmit).not.toHaveBeenCalled();
});

it('반영에 실패하면 창을 닫지 않고 실패 사유를 보여준다', async () => {
  const onSubmit = vi.fn().mockRejectedValue(new Error('그 사이 수량이 바뀌었어요'));
  renderModal({ onSubmit });

  fireEvent.change(screen.getByLabelText('변경 수량'), { target: { value: '5' } });
  fireEvent.click(screen.getByRole('button', { name: '반영' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('그 사이 수량이 바뀌었어요');
  expect(screen.getByRole('button', { name: '반영' })).toBeEnabled();
});

it('무제한 옵션의 체크를 풀고 시작 수량을 넣으면 수량 제한으로 반영한다', async () => {
  const { onSubmit } = renderModal({ current: null, allowUnlimited: true });

  expect(screen.getByRole('button', { name: '반영' })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.change(screen.getByLabelText('시작 수량'), { target: { value: '7' } });
  fireEvent.click(screen.getByRole('button', { name: '반영' }));

  await waitFor(() =>
    expect(onSubmit).toHaveBeenCalledWith({ kind: 'limit', quantity: 7 }),
  );
});
