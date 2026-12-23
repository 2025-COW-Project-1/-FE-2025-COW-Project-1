import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AdminOrdersPage from './AdminOrdersPage';
import { adminOrdersApi, type AdminOrderListItem } from '../../../api/admin/orders';

vi.mock('../../../api/admin/orders', () => ({
  adminOrdersApi: {
    list: vi.fn(),
    listByProject: vi.fn(),
    statistics: vi.fn(),
    getById: vi.fn(),
  },
}));
vi.mock('../../../components/toast/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock('../../../components/confirm/useConfirm', () => ({
  useConfirm: () => ({ open: vi.fn() }),
}));

const orders: AdminOrderListItem[] = [
  { orderId: 1, orderNo: '20261222aaaaaa', projectOrderNo: 3, status: 'READY_TO_SHIP', fulfillmentMethod: 'DELIVERY', buyerName: '홍길동', buyerPhone: '010-1111-2222', finalAmount: 27500, itemSummary: '후리스(차콜/L) x1' },
  { orderId: 2, orderNo: '20261222bbbbbb', projectOrderNo: 2, status: 'PAID', fulfillmentMethod: 'PICKUP', buyerName: '김민지', buyerPhone: '010-3333-4444', finalAmount: 8000, itemSummary: '스티커 x2' },
  { orderId: 3, orderNo: '20261222cccccc', projectOrderNo: 1, status: 'READY_TO_SHIP', fulfillmentMethod: 'DELIVERY', buyerName: '이서준', buyerPhone: '010-5555-6666', finalAmount: 15500, itemSummary: '담요 x1' },
];

const renderPage = (projectId?: number) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>
      <AdminOrdersPage projectId={projectId} />
    </QueryClientProvider>,
  );

const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(adminOrdersApi.listByProject).mockResolvedValue(orders);
  vi.mocked(adminOrdersApi.list).mockResolvedValue(orders);
  vi.mocked(adminOrdersApi.statistics).mockResolvedValue({ orderCount: 3, totalOrderAmount: 51000 });
  vi.mocked(adminOrdersApi.getById).mockResolvedValue({
    order: { orderNo: '20261222aaaaaa', status: 'READY_TO_SHIP', finalAmount: 27500 },
    buyer: { name: '홍길동', email: 'hong@example.com' },
    fulfillment: { method: 'PICKUP' },
    items: [{ itemName: '후리스', quantity: 1, lineAmount: 24000, options: [{ groupName: '색상', valueName: '차콜' }, { groupName: '사이즈', valueName: 'L' }] }],
    raw: null,
  });
});
afterEach(cleanup);

it('loads every order once and shows per-status counts on the tabs', async () => {
  renderPage(7);

  expect(await screen.findByRole('button', { name: /^전체\s*3$/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^배송 준비 완료\s*2$/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^입금 확인 완료\s*1$/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^취소\s*0$/ })).toBeInTheDocument();
  expect(adminOrdersApi.listByProject).toHaveBeenCalledTimes(1);
  expect(adminOrdersApi.listByProject).toHaveBeenCalledWith(7);
  expect(rows()).toHaveLength(3);
});

it('filters by status tab without asking the server again', async () => {
  renderPage(7);
  fireEvent.click(await screen.findByRole('button', { name: /^입금 확인 완료/ }));

  expect(rows()).toHaveLength(1);
  expect(rows()[0]).toHaveTextContent('김민지');
  expect(adminOrdersApi.listByProject).toHaveBeenCalledTimes(1);
});

it('searches by name, phone digits and item option, and updates the counts', async () => {
  renderPage(7);
  const search = await screen.findByRole('searchbox', { name: '주문 검색' });
  await screen.findByRole('table');

  fireEvent.change(search, { target: { value: '5555' } });
  expect(rows()).toHaveLength(1);
  expect(rows()[0]).toHaveTextContent('이서준');
  expect(screen.getByRole('button', { name: /^전체\s*1$/ })).toBeInTheDocument();

  fireEvent.change(search, { target: { value: '차콜' } });
  expect(rows()[0]).toHaveTextContent('홍길동');

  fireEvent.change(search, { target: { value: '없는사람' } });
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.getByText('조건에 맞는 주문이 없습니다.')).toBeInTheDocument();
});

it('shows the project order number in the list and the options in the detail', async () => {
  renderPage(7);
  await screen.findByRole('table');

  expect(rows()[0]).toHaveTextContent('3');
  expect(rows()[0]).not.toHaveTextContent('20261222aaaaaa');
  expect(await screen.findByText('색상 차콜')).toBeInTheDocument();
  expect(screen.getByText('사이즈 L')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '3번 · 홍길동' })).toBeInTheDocument();
});

it('hides the bulk tracking upload and shows order numbers for all-project orders', async () => {
  renderPage();
  await screen.findByRole('table');

  expect(screen.queryByRole('button', { name: /운송장 일괄 등록/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /주문 목록 다운로드/ })).toBeInTheDocument();
  expect(rows()[0]).toHaveTextContent('20261222aaaaaa');
  expect(adminOrdersApi.statistics).not.toHaveBeenCalled();
});
