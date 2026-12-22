import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminProjectsApi, type AdminProjectStatus } from '../../../api/admin/projects';
import AdminOrdersPage from './AdminOrdersPage';

const PROJECT_GROUPS: Array<{ status: AdminProjectStatus; label: string }> = [
  { status: 'OPEN', label: '진행 중' },
  { status: 'PREPARING', label: '준비 중' },
  { status: 'CLOSED', label: '마감' },
];

const ALL_ORDERS = 'all';
type Selection = typeof ALL_ORDERS | number;

export default function AdminProjectOrdersPage() {
  const [selection, setSelection] = useState<Selection | null>(null);
  const projects = useQuery({
    queryKey: ['admin-order-projects'],
    queryFn: () => adminProjectsApi.list(),
  });

  const list = projects.data ?? [];
  // 아직 고르지 않았으면 진행 중인 첫 프로젝트를 바로 보여준다.
  const fallback = list.find((item) => item.status === 'OPEN')?.id ?? list[0]?.id ?? null;
  const current: Selection | null =
    selection === ALL_ORDERS || list.some((item) => item.id === selection) ? selection : fallback;
  const grouped = PROJECT_GROUPS
    .map((group) => ({ ...group, items: list.filter((item) => item.status === group.status) }))
    .filter((group) => group.items.length > 0);
  const others = list.filter((item) => !PROJECT_GROUPS.some((group) => group.status === item.status));

  return (
    <div className="mx-auto max-w-7xl px-4 pb-6 pt-2 lg:pb-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="font-heading text-2xl text-primary">주문 관리</h1>
        <select
          aria-label="프로젝트"
          className="h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base font-bold sm:w-auto sm:max-w-md sm:flex-1"
          disabled={projects.isPending || projects.isError}
          value={current ?? ''}
          onChange={(event) => setSelection(
            event.target.value === ALL_ORDERS ? ALL_ORDERS : Number(event.target.value),
          )}
        >
          {current === null && <option value="">프로젝트 선택</option>}
          <option value={ALL_ORDERS}>전체 프로젝트 주문</option>
          {grouped.map((group) => (
            <optgroup key={group.status} label={group.label}>
              {group.items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </optgroup>
          ))}
          {others.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </div>

      {projects.isPending && <p className="py-5 text-sm text-slate-600">프로젝트를 불러오는 중...</p>}
      {projects.isError && (
        <p role="alert" className="py-5 text-sm text-rose-700">
          프로젝트를 불러오지 못했습니다.
          <button type="button" className="ml-2 underline" onClick={() => void projects.refetch()}>다시 시도</button>
        </p>
      )}

      {current !== null && (
        <AdminOrdersPage
          key={current}
          projectId={current === ALL_ORDERS ? undefined : current}
        />
      )}
    </div>
  );
}
