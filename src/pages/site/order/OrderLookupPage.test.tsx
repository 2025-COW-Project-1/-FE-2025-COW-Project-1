import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../../../api/core/client';
import { ordersApi } from '../../../api/site/orders';
import OrderLookupPage from './OrderLookupPage';

vi.mock('../../../api/site/orders', () => ({
  ordersApi: {
    lookupOrder: vi.fn(),
    sendFindCode: vi.fn(),
    verifyFindCode: vi.fn(),
    getOrderByFindToken: vi.fn(),
  },
}));
vi.mock('../../../components/ui/Reveal', () => ({
  default: ({ children }: PropsWithChildren) => <div>{children}</div>,
}));
vi.mock('../../../components/toast/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

const order = {
  orderNo: '20261222a1b2c3',
  status: 'PAID',
  finalAmount: 27000,
  fulfillment: { method: 'DELIVERY', receiverName: '홍길동' },
  items: [],
  raw: null,
};

function renderPage(entry = '/lookup') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <OrderLookupPage />
    </MemoryRouter>,
  );
}

function fillLookupForm() {
  fireEvent.change(screen.getByLabelText('주문자 이름'), {
    target: { value: ' 홍길동 ' },
  });
  fireEvent.change(screen.getByLabelText('전화번호 뒷 4자리'), {
    target: { value: '5678' },
  });
  fireEvent.change(screen.getByLabelText('주문번호'), {
    target: { value: ' 20261222a1b2c3 ' },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('scrollTo', vi.fn());
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('주소의 #orderNo= 값으로 주문번호 칸을 미리 채운다', () => {
  renderPage('/lookup#orderNo=20261222a1b2c3');

  expect(screen.getByLabelText('주문번호')).toHaveValue('20261222a1b2c3');
});

it('입력이 맞으면 다듬은 값으로 조회하고 주문 상세를 보여 준다', async () => {
  vi.mocked(ordersApi.lookupOrder).mockResolvedValue(order);
  renderPage();

  fillLookupForm();
  fireEvent.click(screen.getByRole('button', { name: '조회하기' }));

  await screen.findByRole('heading', { name: '주문 정보' });
  expect(ordersApi.lookupOrder).toHaveBeenCalledWith({
    buyerName: '홍길동',
    orderNo: '20261222a1b2c3',
    phoneLast4: '5678',
  });
  expect(screen.getByText('20261222a1b2c3')).toBeInTheDocument();
});

it('형식이 틀리면 서버에 보내지 않고 안내한다', () => {
  renderPage();

  fireEvent.change(screen.getByLabelText('주문자 이름'), {
    target: { value: '홍길동' },
  });
  fireEvent.change(screen.getByLabelText('전화번호 뒷 4자리'), {
    target: { value: '56' },
  });
  fireEvent.click(screen.getByRole('button', { name: '조회하기' }));

  expect(screen.getByRole('alert')).toHaveTextContent('4자리');
  expect(ordersApi.lookupOrder).not.toHaveBeenCalled();
});

it('일치하는 주문이 없으면 입력값을 남긴 채 오류를 보여 준다', async () => {
  vi.mocked(ordersApi.lookupOrder).mockRejectedValue(new ApiError(404, null));
  renderPage();

  fillLookupForm();
  fireEvent.click(screen.getByRole('button', { name: '조회하기' }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '일치하는 주문이 없어요.',
  );
  expect(screen.getByLabelText('주문자 이름')).toHaveValue(' 홍길동 ');
});

it('429면 다시 시도할 수 있는 시간을 알려 주고 조회 버튼을 잠근다', async () => {
  vi.mocked(ordersApi.lookupOrder).mockRejectedValue(
    new ApiError(429, null, undefined, 180),
  );
  renderPage();

  fillLookupForm();
  fireEvent.click(screen.getByRole('button', { name: '조회하기' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('3분 뒤');
  expect(screen.getByRole('button', { name: '조회하기' })).toBeDisabled();
});

it('잠긴 주문번호를 다른 값으로 바꾸면 다시 조회할 수 있고, 되돌리면 다시 잠긴다', async () => {
  vi.mocked(ordersApi.lookupOrder).mockRejectedValue(
    new ApiError(429, null, undefined, 180),
  );
  renderPage();

  fillLookupForm();
  const orderNoInput = screen.getByLabelText('주문번호');
  const lockedOrderNo = (orderNoInput as HTMLInputElement).value;
  fireEvent.click(screen.getByRole('button', { name: '조회하기' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('3분 뒤');

  fireEvent.change(orderNoInput, { target: { value: '20261201zzzzzz' } });
  expect(screen.getByRole('button', { name: '조회하기' })).toBeEnabled();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();

  // 대소문자·공백만 다른 값은 같은 주문번호로 본다
  fireEvent.change(orderNoInput, {
    target: { value: ` ${lockedOrderNo.toUpperCase()} ` },
  });
  expect(screen.getByRole('button', { name: '조회하기' })).toBeDisabled();
  expect(screen.getByRole('alert')).toHaveTextContent('3분 뒤');
});

it('인증 코드를 여러 번 틀려 잠기면 그 이메일만 확인 버튼이 잠긴다', async () => {
  vi.mocked(ordersApi.sendFindCode).mockResolvedValue(undefined);
  vi.mocked(ordersApi.verifyFindCode).mockRejectedValue(
    new ApiError(429, null, undefined, 180),
  );
  renderPage();

  fireEvent.click(screen.getByRole('button', { name: '주문번호를 모르시나요?' }));
  fireEvent.change(screen.getByLabelText('이메일'), {
    target: { value: 'hong@example.com' },
  });
  fireEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }));
  fireEvent.change(await screen.findByLabelText('인증 코드'), {
    target: { value: '000000' },
  });
  fireEvent.click(screen.getByRole('button', { name: '확인' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('3분 뒤');
  expect(screen.getByRole('button', { name: '확인' })).toBeDisabled();

  fireEvent.change(screen.getByLabelText('이메일'), {
    target: { value: 'kim@example.com' },
  });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }));
  await screen.findByLabelText('인증 코드');
  expect(screen.getByRole('button', { name: '확인' })).toBeEnabled();

  // 잠긴 이메일로 돌아오면 코드를 다시 받아도 확인은 잠겨 있다
  fireEvent.change(screen.getByLabelText('이메일'), {
    target: { value: 'Hong@example.com' },
  });
  fireEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }));
  await screen.findByLabelText('인증 코드');
  expect(screen.getByRole('button', { name: '확인' })).toBeDisabled();
});

async function goToOrderList() {
  vi.mocked(ordersApi.sendFindCode).mockResolvedValue(undefined);
  vi.mocked(ordersApi.verifyFindCode).mockResolvedValue({
    accessToken: 'find-token',
    expiresInSeconds: 600,
    orders: [
      {
        orderNo: '20261210k7m3q9',
        orderedAt: '2026-12-10T10:00:00',
        status: 'PAID',
        itemSummary: '머그컵 외 1건',
      },
    ],
  });
  renderPage();

  fireEvent.click(screen.getByRole('button', { name: '주문번호를 모르시나요?' }));
  fireEvent.change(screen.getByLabelText('이메일'), {
    target: { value: 'hong@example.com' },
  });
  fireEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }));
  fireEvent.change(await screen.findByLabelText('인증 코드'), {
    target: { value: '123456' },
  });
  fireEvent.click(screen.getByRole('button', { name: '확인' }));
  await screen.findByRole('heading', { name: '주문 내역' });
}

it('이메일 인증 후 주문 목록을 보여 주고, 고른 주문을 토큰으로 연다', async () => {
  vi.mocked(ordersApi.getOrderByFindToken).mockResolvedValue(order);
  await goToOrderList();

  expect(ordersApi.sendFindCode).toHaveBeenCalledWith('hong@example.com');
  expect(ordersApi.verifyFindCode).toHaveBeenCalledWith(
    'hong@example.com',
    '123456',
  );
  expect(screen.getByText('ho***@example.com · 1건')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /머그컵 외 1건/ }));

  await screen.findByRole('heading', { name: '주문 정보' });
  expect(ordersApi.getOrderByFindToken).toHaveBeenCalledWith(
    '20261210k7m3q9',
    'find-token',
  );
});

it('찾기 토큰을 브라우저 저장소에 남기지 않는다', async () => {
  await goToOrderList();

  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(0);
});

it('인증 코드가 틀리면 목록으로 넘어가지 않는다', async () => {
  vi.mocked(ordersApi.sendFindCode).mockResolvedValue(undefined);
  vi.mocked(ordersApi.verifyFindCode).mockRejectedValue(new ApiError(401, null));
  renderPage();

  fireEvent.click(screen.getByRole('button', { name: '주문번호를 모르시나요?' }));
  fireEvent.change(screen.getByLabelText('이메일'), {
    target: { value: 'hong@example.com' },
  });
  fireEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }));
  fireEvent.change(await screen.findByLabelText('인증 코드'), {
    target: { value: '000000' },
  });
  fireEvent.click(screen.getByRole('button', { name: '확인' }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '인증 코드가 맞지 않거나 만료됐어요.',
  );
  expect(
    screen.queryByRole('heading', { name: '주문 내역' }),
  ).not.toBeInTheDocument();
});

it('토큰이 만료되면 이메일 인증으로 돌아간다', async () => {
  vi.mocked(ordersApi.getOrderByFindToken).mockRejectedValue(
    new ApiError(401, null),
  );
  await goToOrderList();

  fireEvent.click(screen.getByRole('button', { name: /머그컵 외 1건/ }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '인증이 만료됐어요. 다시 인증해 주세요.',
  );
  await waitFor(() =>
    expect(
      screen.getByRole('heading', { name: '주문번호 찾기' }),
    ).toBeInTheDocument(),
  );
});

it('주문이 없는 이메일이면 빈 목록 안내를 보여 준다', async () => {
  vi.mocked(ordersApi.sendFindCode).mockResolvedValue(undefined);
  vi.mocked(ordersApi.verifyFindCode).mockResolvedValue({
    accessToken: 'find-token',
    expiresInSeconds: 600,
    orders: [],
  });
  renderPage();

  fireEvent.click(screen.getByRole('button', { name: '주문번호를 모르시나요?' }));
  fireEvent.change(screen.getByLabelText('이메일'), {
    target: { value: 'hong@example.com' },
  });
  fireEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }));
  fireEvent.change(await screen.findByLabelText('인증 코드'), {
    target: { value: '123456' },
  });
  fireEvent.click(screen.getByRole('button', { name: '확인' }));

  expect(await screen.findByText('주문 내역이 없어요.')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: '다른 이메일로 찾기' }),
  ).toBeInTheDocument();
});
