import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Pagination from './Pagination';

afterEach(cleanup);

it('많은 페이지를 현재 페이지 주변과 처음·마지막으로 압축한다', () => {
  render(<Pagination page={50} totalPages={100} onPageChange={vi.fn()} />);
  expect(screen.getAllByRole('button')).toHaveLength(7);
  expect(screen.getByRole('button', { name: '50페이지' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('button', { name: '1페이지' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '100페이지' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '30페이지' })).not.toBeInTheDocument();
  expect(screen.getByText('50 / 100')).toBeInTheDocument();
});

it('이동 버튼은 올바른 페이지를 전달하고 처음·마지막에서 비활성화된다', () => {
  const change = vi.fn();
  const view = render(<Pagination page={1} totalPages={25} onPageChange={change} />);
  expect(screen.getByRole('button', { name: '이전 페이지' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: '다음 페이지' }));
  expect(change).toHaveBeenLastCalledWith(2);
  fireEvent.click(screen.getByRole('button', { name: '25페이지' }));
  expect(change).toHaveBeenLastCalledWith(25);
  view.rerender(<Pagination page={25} totalPages={25} onPageChange={change} />);
  expect(screen.getByRole('button', { name: '다음 페이지' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: '이전 페이지' }));
  expect(change).toHaveBeenLastCalledWith(24);
});

it('한 페이지만 생략되는 경우 번호를 표시하고 한 페이지 이하는 숨긴다', () => {
  const view = render(<Pagination page={3} totalPages={5} onPageChange={vi.fn()} />);
  for (let page = 1; page <= 5; page++) expect(screen.getByRole('button', { name: `${page}페이지` })).toBeInTheDocument();
  expect(screen.queryByText('...')).not.toBeInTheDocument();
  view.rerender(<Pagination page={1} totalPages={1} onPageChange={vi.fn()} />);
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
});
