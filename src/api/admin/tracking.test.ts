import { beforeEach, expect, it, vi } from 'vitest';
import { api } from '../core/client';
import { adminOrdersApi } from './orders';
vi.mock('../core/client', () => ({ api: vi.fn(), withApiBase: (path: string) => path }));
beforeEach(() => vi.resetAllMocks());

it('preserves tracking information in the detail adapter', async () => {
  vi.mocked(api).mockResolvedValue({ fulfillment: { method: 'DELIVERY', trackingInformation: 'CJ 123' } });
  expect((await adminOrdersApi.getById(12)).fulfillment?.trackingInformation).toBe('CJ 123');
});
it('preserves an unregistered tracking state', async () => {
  vi.mocked(api).mockResolvedValue({ fulfillment: { trackingInformation: null } });
  expect((await adminOrdersApi.getById(12)).fulfillment?.trackingInformation).toBeNull();
});
it('sends trimmed information without changing order status', async () => {
  await adminOrdersApi.updateTrackingInformation(4, 12, ' CJ 123 ');
  expect(api).toHaveBeenCalledWith('/admin/projects/4/orders/12/tracking-information', {
    method: 'PUT', body: { trackingInformation: 'CJ 123' },
  });
});
it.each([null, '   ', ''])('deletes with null for %s', async (value) => {
  await adminOrdersApi.updateTrackingInformation(4, 12, value);
  expect(api).toHaveBeenCalledWith(expect.any(String), { method: 'PUT', body: { trackingInformation: null } });
});
it('accepts 500 characters but rejects 501 before sending', async () => {
  await adminOrdersApi.updateTrackingInformation(4, 12, 'a'.repeat(500));
  expect(() => adminOrdersApi.updateTrackingInformation(4, 12, 'a'.repeat(501))).toThrow();
  expect(api).toHaveBeenCalledTimes(1);
});
it('uploads the tracking file as multipart form data', async () => {
  const file = new File(['x'], 'orders.xlsx');
  await adminOrdersApi.uploadTrackingFile(4, file);
  const [path, options] = vi.mocked(api).mock.calls[0];
  expect(path).toBe('/admin/projects/4/orders/tracking-information/upload');
  expect(options?.method).toBe('POST');
  expect((options?.body as FormData).get('file')).toBe(file);
});
it('rejects a non-xlsx, empty or oversized file before sending', () => {
  expect(() => adminOrdersApi.uploadTrackingFile(4, new File(['x'], 'orders.csv'))).toThrow('XLSX');
  expect(() => adminOrdersApi.uploadTrackingFile(4, new File([], 'orders.xlsx'))).toThrow('빈 파일');
  const big = new File([new Uint8Array(1024 * 1024 + 1)], 'orders.xlsx');
  expect(() => adminOrdersApi.uploadTrackingFile(4, big)).toThrow('1MB');
  expect(api).not.toHaveBeenCalled();
});
