import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import Reveal from '../../../components/ui/Reveal';
import BackArrowIcon from '../../../components/ui/BackArrowIcon';
import MarkdownEditor from '../../../components/ui/MarkdownEditor';
import { useConfirm } from '../../../components/confirm/useConfirm';
import { useToast } from '../../../components/toast/useToast';
import { ApiError } from '../../../api/core/client';
import { adminProjectsApi, type AdminProjectResponse, uploadToPresignedUrl } from '../../../api/admin/projects';
import StockAdjustModal from '../../../features/adminItem/StockAdjustModal';
import type { StockAdjustChange } from '../../../utils/admin/stockAdjust';
import {
  adminItemsApi,
  type AdminItemOptionGroup,
  type AdminItemOptionValue,
  type AdminItemImage,
  type AdminItemResponse,
  type AdminItemSaleType,
  type AdminItemStatus,
  type AdminItemType,
  type PresignPutItem,
} from '../../../api/admin/items';
import { prepareImageFiles } from '../../../utils/common/image';

type ValidationField = 'name' | 'description' | 'price' | 'targetQty' | 'journalFile';
type ValidationResult = { field: ValidationField; message: string };

type ImageItem = {
  id: string;
  imageId?: number | string;
  key?: string;
  url?: string;
  previewUrl?: string;
  isUploading?: boolean;
  error?: string | null;
};

type AdminItemForm = {
  id: string;
  itemType: AdminItemType;
  name: string;
  summary?: string;
  description: string;
  price: number;
  saleType: AdminItemSaleType;
  status: AdminItemStatus;
  targetQty?: number;
  fundedQty: number;
  stockQty?: number;
  thumbnailKey?: string;
  thumbnailUrl?: string;
  thumbnailPreviewUrl?: string;
  journalFileKey?: string;
  images: ImageItem[];
  isUploadingThumbnail?: boolean;
  thumbnailUploadError?: string | null;
  imageUploadError?: string | null;
  validationError?: string | null;
};

type AdminItemUpdatePayload = {
  itemType: AdminItemType;
  name: string;
  summary?: string;
  description: string;
  price: number;
  saleType: AdminItemSaleType;
  status: AdminItemStatus;
  journalFileKey?: string | null;
  thumbnailKey?: string;
  targetQty?: number | null;
};

/** 수량 조정 창이 열려 있는 대상. */
type StockAdjustTarget =
  | { kind: 'item' }
  | { kind: 'funded' }
  | { kind: 'option'; groupId: number; valueId: number };

type NewOptionValueDraft = {
  name: string;
  additionalPrice: string;
  stockQty: string;
};

const STATUS_OPTIONS: { label: string; value: AdminItemStatus }[] = [
  { label: '준비중', value: 'PREPARING' },
  { label: '진행중', value: 'OPEN' },
  { label: '마감', value: 'CLOSED' },
];

const SALETYPE_OPTIONS: { label: string; value: AdminItemSaleType }[] = [
  { label: '일반', value: 'NORMAL' },
  { label: '공구', value: 'GROUPBUY' },
];

const ITEMTYPE_OPTIONS: { label: string; value: AdminItemType }[] = [
  { label: '상품', value: 'PHYSICAL' },
  { label: '저널', value: 'DIGITAL_JOURNAL' },
];

const ITEMTYPE_HELPER_TEXT: Record<AdminItemType, string> = {
  PHYSICAL: '대표/상세 이미지, 가격, 판매 유형을 설정할 수 있어요.',
  DIGITAL_JOURNAL: '파일을 업로드하고 다운로드할 수 있어요.',
};

const INPUT_CLASS =
  'w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-primary/60 focus:ring-4 focus:ring-primary/10';

function getNextSortOrder(items: Array<{ sortOrder: number }>) {
  return Math.max(-1, ...items.map((item) => item.sortOrder)) + 1;
}

function getOptionValueInput(
  value: AdminItemOptionValue,
) {
  return {
    name: value.name.trim(),
    additionalPrice: Math.max(0, Math.trunc(value.additionalPrice ?? 0)),
    sortOrder: value.sortOrder,
  };
}

function resolveContentType(file: File): string {
  if (file.type && file.type.trim().length > 0) return file.type;
  const name = file.name.toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.webp')) return 'image/webp';
  return 'application/octet-stream';
}

function buildImageItems(images?: AdminItemImage[] | null): ImageItem[] {
  const list = images ?? [];
  return list
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((image) => ({
      id: `image-${image.id}`,
      imageId: image.id,
      key: image.imageKey ?? undefined,
      url: image.imageUrl ?? undefined,
    }));
}

function mapItemToForm(item: AdminItemResponse): AdminItemForm {
  return {
    id: String(item.id),
    itemType: item.itemType ?? 'PHYSICAL',
    name: item.name ?? '',
    summary: item.summary ?? '',
    description: item.description ?? '',
    price: item.price ?? 0,
    saleType: item.saleType ?? 'NORMAL',
    status: item.status ?? 'PREPARING',
    targetQty: item.targetQty ?? undefined,
    fundedQty: item.fundedQty ?? 0,
    stockQty: item.stockQty ?? undefined,
    thumbnailKey: item.thumbnailKey ?? undefined,
    thumbnailUrl: item.thumbnailUrl ?? undefined,
    journalFileKey: item.journalFileKey ?? undefined,
    images: buildImageItems(item.images),
  };
}

function getJournalErrorMessage(error: unknown): string {
  const rawMessage = error instanceof Error ? error.message : '';
  const normalized = rawMessage.toLowerCase();

  if (error instanceof ApiError) {
    if (error.status === 422) {
      if (normalized.includes('category') && normalized.includes('journal')) {
        return '이 프로젝트는 저널 프로젝트가 아니라서 저널 파일 업로드가 불가능해요. 프로젝트를 JOURNAL 카테고리로 생성/수정해주세요.';
      }
      if (normalized.includes('itemtype')) {
        return '저널 아이템만 사용할 수 있어요.';
      }
      if (normalized.includes('journalfilekey') || normalized.includes('journal file')) {
        return '저널 파일이 등록되어 있지 않아요.';
      }
    }

    if (error.status >= 500) {
      return '파일 처리 중 오류가 발생했어요. 잠시 후 다시 시도해주세요.';
    }
  }

  return rawMessage || '파일 처리 중 오류가 발생했어요. 잠시 후 다시 시도해주세요.';
}

function isProjectCategoryJournalError(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 422) return false;
  const rawMessage = error instanceof Error ? error.message : '';
  const normalized = rawMessage.toLowerCase();
  return normalized.includes('category') && normalized.includes('journal');
}

function getFileNameFromKey(fileKey?: string | null) {
  if (!fileKey) return '';
  const trimmed = fileKey.trim();
  if (!trimmed) return '';
  const parts = trimmed.split('/');
  return parts[parts.length - 1] ?? trimmed;
}

function matchPresignItems(files: File[], items: PresignPutItem[]): PresignPutItem[] {
  const map = new Map<string, PresignPutItem[]>();
  items.forEach((item) => {
    const list = map.get(item.fileName) ?? [];
    list.push(item);
    map.set(item.fileName, list);
  });

  return files.map((file, idx) => {
    const list = map.get(file.name);
    if (list && list.length > 0) return list.shift() as PresignPutItem;
    return items[idx] as PresignPutItem;
  });
}

type SortableImageProps = {
  item: ImageItem;
  onRemove: (id: string) => void;
  isDeleting?: boolean;
};

function SortableImageCard({ item, onRemove, isDeleting = false }: SortableImageProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } =
    useSortable({ id: item.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  } as const;

  const src = item.previewUrl ?? item.url;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={[
        'group relative aspect-video w-36 overflow-hidden rounded-xl border border-slate-200 bg-white',
        isDragging ? 'opacity-60' : '',
        isOver ? 'ring-2 ring-primary/30' : '',
      ].join(' ')}
    >
      {src ? (
        <img
          src={src}
          alt="상세 이미지 미리보기"
          className="block h-full w-full object-contain"
        />
      ) : (
        <div className="flex h-full items-center justify-center text-[10px] font-semibold text-slate-400">
          이미지가 없어요
        </div>
      )}

      <button
        type="button"
        onClick={() => onRemove(item.id)}
        disabled={isDeleting}
        className={[
          'absolute right-1 top-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white opacity-0 transition group-hover:opacity-100',
          isDeleting ? 'cursor-not-allowed opacity-60' : '',
        ].join(' ')}
      >
        ✕
      </button>

      <button
        type="button"
        className="absolute left-1 top-1 rounded-full bg-white/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 opacity-0 transition group-hover:opacity-100"
        aria-label="이미지 순서 변경"
        {...attributes}
        {...listeners}
      >
        ⠿
      </button>

      {item.isUploading && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-[11px] font-bold text-white">
          업로드 중...
        </div>
      )}

      {item.error && (
        <div className="absolute inset-x-0 bottom-0 bg-rose-600/90 px-1 py-1 text-[10px] font-semibold text-white">
          {item.error}
        </div>
      )}
    </div>
  );
}

export default function AdminItemDetailPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { itemId } = useParams();
  const confirm = useConfirm();
  const toast = useToast();
  const [project, setProject] = useState<AdminProjectResponse | null>(null);
  const [item, setItem] = useState<AdminItemForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [thumbnailDeleting, setThumbnailDeleting] = useState(false);
  const [journalUploading, setJournalUploading] = useState(false);
  const [journalDeleting, setJournalDeleting] = useState(false);
  const [journalDownloading, setJournalDownloading] = useState(false);
  const [deletingImageIds, setDeletingImageIds] = useState<string[]>([]);
  const [priceInput, setPriceInput] = useState('');
  const [isEditingPrice, setIsEditingPrice] = useState(false);
  const [saleTypeChangeable, setSaleTypeChangeable] = useState(true);
  const [savedSaleType, setSavedSaleType] = useState<AdminItemSaleType | null>(null);
  const [stockAdjustTarget, setStockAdjustTarget] = useState<StockAdjustTarget | null>(null);
  const [initialSnapshotReady, setInitialSnapshotReady] = useState(false);
  const [optionGroups, setOptionGroups] = useState<AdminItemOptionGroup[]>([]);
  const [optionGroupsLoading, setOptionGroupsLoading] = useState(false);
  const [optionActionKey, setOptionActionKey] = useState<string | null>(null);
  const [newOptionGroupName, setNewOptionGroupName] = useState('');
  const [newOptionGroupRequired, setNewOptionGroupRequired] = useState(true);
  const [newOptionValueDrafts, setNewOptionValueDrafts] = useState<
    Record<string, NewOptionValueDraft>
  >({});

  const objectUrlsRef = useRef<string[]>([]);
  const itemRef = useRef<AdminItemForm | null>(null);
  const initialItemRef = useRef<AdminItemForm | null>(null);
  const thumbnailSectionRef = useRef<HTMLDivElement | null>(null);
  const detailImagesSectionRef = useRef<HTMLDivElement | null>(null);
  const optionsSectionRef = useRef<HTMLElement | null>(null);
  const hasScrolledToOptionsRef = useRef(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const createPreviewUrl = useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.push(url);
    return url;
  }, []);

  const revokePreviewUrl = useCallback((url?: string) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    objectUrlsRef.current = objectUrlsRef.current.filter((item) => item !== url);
  }, []);

  useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    itemRef.current = item;
    if (item && !initialItemRef.current) {
      initialItemRef.current = {
        ...item,
        images: item.images.map((image) => ({ ...image })),
      };
      setInitialSnapshotReady(true);
    }
  }, [item]);

  useEffect(() => {
    if (!item || isEditingPrice) return;
    setPriceInput(item.price === 0 ? '' : String(item.price));
  }, [item?.price, isEditingPrice, item]);

  const digitsOnly = useCallback((value: string) => value.replace(/[^\d]/g, ''), []);

  const normalizeDigits = useCallback(
    (value: string) => {
      const digits = digitsOnly(value);
      if (!digits) return '';
      const normalized = digits.replace(/^0+/, '');
      return normalized.length ? normalized : '0';
    },
    [digitsOnly],
  );

  const loadItemDetail = useCallback(async () => {
    if (!itemId) return;
    initialItemRef.current = null;
    setInitialSnapshotReady(false);
    setLoading(true);
    setError(null);
    try {
      const detail = await adminItemsApi.getById(itemId);
      if (!detail) {
        setItem(null);
        setError('상품을 찾을 수 없어요.');
        return;
      }
      setItem(mapItemToForm(detail));
      setSavedSaleType(detail.saleType ?? 'NORMAL');
      setSaleTypeChangeable(detail.saleTypeChangeable !== false);
      if (detail.projectId) {
        const projectDetail = await adminProjectsApi.getById(String(detail.projectId));
        setProject(projectDetail ?? null);
      } else {
        setProject(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '상품을 불러오지 못했어요.');
    } finally {
      setLoading(false);
    }
  }, [itemId]);

  useEffect(() => {
    void loadItemDetail();
  }, [loadItemDetail]);

  const canManageOptions =
    item?.itemType === 'PHYSICAL' && item.saleType === 'NORMAL';

  const hasRequiredOptionGroup = optionGroups.some((group) => group.required);
  const isSaleTypeUnsaved = Boolean(item && savedSaleType && item.saleType !== savedSaleType);

  const loadOptionGroups = useCallback(async () => {
    if (!itemId) return;
    setOptionGroupsLoading(true);
    try {
      const groups = await adminItemsApi.getOptionGroups(itemId);
      setOptionGroups(
        [...groups]
          .sort((left, right) => left.sortOrder - right.sortOrder)
          .map((group) => ({
            ...group,
            values: [...group.values].sort(
              (left, right) => left.sortOrder - right.sortOrder,
            ),
          })),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : '상품 옵션을 불러오지 못했어요.',
      );
    } finally {
      setOptionGroupsLoading(false);
    }
  }, [itemId]);

  useEffect(() => {
    if (!canManageOptions) {
      setOptionGroups([]);
      return;
    }
    void loadOptionGroups();
  }, [canManageOptions, loadOptionGroups]);

  useEffect(() => {
    if (location.hash !== '#options') {
      hasScrolledToOptionsRef.current = false;
      return;
    }
    if (!canManageOptions || hasScrolledToOptionsRef.current) {
      return;
    }

    hasScrolledToOptionsRef.current = true;
    window.requestAnimationFrame(() => {
      optionsSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }, [canManageOptions, location.hash]);

  const updateItem = useCallback((patch: Partial<AdminItemForm>) => {
    setItem((prev) => {
      if (!prev) return prev;
      return { ...prev, ...patch };
    });
  }, []);

  const updateOptionGroupDraft = useCallback(
    (groupId: number, patch: Partial<AdminItemOptionGroup>) => {
      setOptionGroups((previous) =>
        previous.map((group) =>
          group.id === groupId ? { ...group, ...patch } : group,
        ),
      );
    },
    [],
  );

  const updateOptionValueDraft = useCallback(
    (
      groupId: number,
      valueId: number,
      patch: Partial<AdminItemOptionValue>,
    ) => {
      setOptionGroups((previous) =>
        previous.map((group) =>
          group.id !== groupId
            ? group
            : {
                ...group,
                values: group.values.map((value) =>
                  value.id === valueId ? { ...value, ...patch } : value,
                ),
              },
        ),
      );
    },
    [],
  );

  const runOptionAction = useCallback(
    async (actionKey: string, action: () => Promise<unknown>, successMessage: string) => {
      setOptionActionKey(actionKey);
      setError(null);
      try {
        await action();
        await loadOptionGroups();
        toast.success(successMessage);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : '옵션 설정을 저장하지 못했어요.';
        setError(message);
        toast.error(message);
      } finally {
        setOptionActionKey(null);
      }
    },
    [loadOptionGroups, toast],
  );

  const handleOptionGroupCreate = useCallback(async () => {
    if (!item || !newOptionGroupName.trim()) {
      toast.error('옵션 그룹명을 입력해주세요.');
      return;
    }
    await runOptionAction(
      'group-create',
      async () => {
        await adminItemsApi.createOptionGroup(item.id, {
          name: newOptionGroupName.trim(),
          required: newOptionGroupRequired,
          sortOrder: getNextSortOrder(optionGroups),
        });
        setNewOptionGroupName('');
        setNewOptionGroupRequired(true);
      },
      '옵션 그룹을 추가했어요.',
    );
  }, [item, newOptionGroupName, newOptionGroupRequired, optionGroups, runOptionAction, toast]);

  const handleOptionGroupSave = useCallback(
    async (group: AdminItemOptionGroup) => {
      if (!item || !group.name.trim()) {
        toast.error('옵션 그룹명을 입력해주세요.');
        return;
      }
      await runOptionAction(
        `group-${group.id}`,
        () =>
          adminItemsApi.updateOptionGroup(item.id, group.id, {
            name: group.name.trim(),
            required: group.required,
            sortOrder: group.sortOrder,
          }),
        '옵션 그룹을 저장했어요.',
      );
    },
    [item, runOptionAction, toast],
  );

  const handleOptionGroupDelete = useCallback(
    async (group: AdminItemOptionGroup) => {
      if (!item) return;
      const confirmed = await confirm.open({
        title: '옵션 그룹 삭제',
        description: `${group.name} 그룹과 포함된 옵션값을 모두 삭제할까요?`,
        confirmText: '삭제',
        cancelText: '취소',
        danger: true,
      });
      if (!confirmed) return;
      await runOptionAction(
        `group-delete-${group.id}`,
        () => adminItemsApi.deleteOptionGroup(item.id, group.id),
        '옵션 그룹을 삭제했어요.',
      );
    },
    [confirm, item, runOptionAction],
  );

  const updateNewOptionValueDraft = useCallback(
    (groupId: number, patch: Partial<NewOptionValueDraft>) => {
      setNewOptionValueDrafts((previous) => ({
        ...previous,
        [groupId]: {
          name: previous[groupId]?.name ?? '',
          additionalPrice: previous[groupId]?.additionalPrice ?? '0',
          stockQty: previous[groupId]?.stockQty ?? '',
          ...patch,
        },
      }));
    },
    [],
  );

  const handleOptionValueCreate = useCallback(
    async (group: AdminItemOptionGroup) => {
      if (!item) return;
      const draft = newOptionValueDrafts[group.id] ?? {
        name: '',
        additionalPrice: '0',
        stockQty: '',
      };
      const additionalPrice = Number(draft.additionalPrice || 0);
      const stockQty = draft.stockQty.trim() === '' ? null : Number(draft.stockQty);
      if (!draft.name.trim()) {
        toast.error('옵션값 이름을 입력해주세요.');
        return;
      }
      if (
        !Number.isFinite(additionalPrice) ||
        additionalPrice < 0 ||
        (stockQty !== null && (!Number.isFinite(stockQty) || stockQty < 0))
      ) {
        toast.error('추가 금액과 재고는 0 이상의 숫자로 입력해주세요.');
        return;
      }
      await runOptionAction(
        `value-create-${group.id}`,
        async () => {
          await adminItemsApi.createOptionValue(item.id, group.id, {
            name: draft.name.trim(),
            additionalPrice: Math.trunc(additionalPrice),
            stockQty: stockQty === null ? null : Math.trunc(stockQty),
            sortOrder: getNextSortOrder(group.values),
          });
          setNewOptionValueDrafts((previous) => ({
            ...previous,
            [group.id]: { name: '', additionalPrice: '0', stockQty: '' },
          }));
        },
        '옵션값을 추가했어요.',
      );
    },
    [item, newOptionValueDrafts, runOptionAction, toast],
  );

  const handleOptionValueSave = useCallback(
    async (group: AdminItemOptionGroup, value: AdminItemOptionValue) => {
      if (!item || !value.name.trim()) {
        toast.error('옵션값 이름을 입력해주세요.');
        return;
      }
      await runOptionAction(
        `value-${value.id}`,
        () =>
          adminItemsApi.updateOptionValue(
            item.id,
            group.id,
            value.id,
            getOptionValueInput(value),
          ),
        '옵션값을 저장했어요.',
      );
    },
    [item, runOptionAction, toast],
  );

  const handleOptionValueDelete = useCallback(
    async (group: AdminItemOptionGroup, value: AdminItemOptionValue) => {
      if (!item) return;
      const confirmed = await confirm.open({
        title: '옵션값 삭제',
        description: `${value.name} 옵션값을 삭제할까요?`,
        confirmText: '삭제',
        cancelText: '취소',
        danger: true,
      });
      if (!confirmed) return;
      await runOptionAction(
        `value-delete-${value.id}`,
        () => adminItemsApi.deleteOptionValue(item.id, group.id, value.id),
        '옵션값을 삭제했어요.',
      );
    },
    [confirm, item, runOptionAction],
  );

  const stockAdjustView = useMemo(() => {
    if (!item || !stockAdjustTarget) return null;
    if (stockAdjustTarget.kind === 'item') {
      return {
        key: 'item',
        title: '재고 조정',
        targetLabel: item.name.trim() || '상품',
        current: item.stockQty ?? 0,
        allowUnlimited: false,
      };
    }
    if (stockAdjustTarget.kind === 'funded') {
      return {
        key: 'funded',
        title: '펀딩 수량 조정',
        targetLabel: item.name.trim() || '상품',
        current: item.fundedQty ?? 0,
        allowUnlimited: false,
      };
    }
    const group = optionGroups.find((entry) => entry.id === stockAdjustTarget.groupId);
    const value = group?.values.find((entry) => entry.id === stockAdjustTarget.valueId);
    if (!group || !value) return null;
    return {
      key: `option-${value.id}`,
      title: '재고 조정',
      targetLabel: `${group.name} · ${value.name}`,
      current: value.stockQty ?? null,
      allowUnlimited: true,
    };
  }, [item, optionGroups, stockAdjustTarget]);

  /** 반영에 실패했을 때 창에 보이는 현재 수량을 서버 값으로 맞춘다. */
  const refreshStockAdjustTarget = useCallback(
    async (target: StockAdjustTarget) => {
      if (!itemId) return;
      if (target.kind === 'option') {
        const groups = await adminItemsApi.getOptionGroups(itemId);
        const latest = groups
          .find((group) => group.id === target.groupId)
          ?.values.find((value) => value.id === target.valueId);
        if (latest) {
          updateOptionValueDraft(target.groupId, target.valueId, {
            stockQty: latest.stockQty ?? null,
          });
        }
        return;
      }
      const detail = await adminItemsApi.getById(itemId);
      updateItem({
        stockQty: detail.stockQty ?? undefined,
        fundedQty: detail.fundedQty ?? 0,
      });
    },
    [itemId, updateItem, updateOptionValueDraft],
  );

  const handleStockAdjustSubmit = useCallback(
    async (change: StockAdjustChange) => {
      const target = stockAdjustTarget;
      if (!item || !target) return;
      try {
        if (target.kind === 'option') {
          const { groupId, valueId } = target;
          let stockQty: number | null;
          if (change.kind === 'unlimited') {
            const res = await adminItemsApi.adjustOptionValueStock(item.id, groupId, valueId, {
              unlimited: true,
            });
            stockQty = res.stockQty;
          } else if (change.kind === 'limit') {
            // 무제한 → 수량 제한은 0에서 시작하므로, 시작 수량은 이어서 더한다.
            const limited = await adminItemsApi.adjustOptionValueStock(item.id, groupId, valueId, {
              unlimited: false,
            });
            stockQty = limited.stockQty;
            if (change.quantity > 0) {
              const res = await adminItemsApi.adjustOptionValueStock(item.id, groupId, valueId, {
                delta: change.quantity,
              });
              stockQty = res.stockQty;
            }
          } else {
            const res = await adminItemsApi.adjustOptionValueStock(item.id, groupId, valueId, {
              delta: change.delta,
            });
            stockQty = res.stockQty;
          }
          updateOptionValueDraft(groupId, valueId, { stockQty });
        } else if (change.kind === 'delta') {
          if (target.kind === 'item') {
            const res = await adminItemsApi.adjustStock(item.id, change.delta);
            updateItem({ stockQty: res.stockQty });
          } else {
            const res = await adminItemsApi.adjustFundedQty(item.id, change.delta);
            updateItem({ fundedQty: res.fundedQty });
          }
        } else {
          return;
        }
        setStockAdjustTarget(null);
        toast.success(target.kind === 'funded' ? '펀딩 수량을 반영했어요' : '재고를 반영했어요');
      } catch (err) {
        // 다른 주문·조정과 겹쳤을 수 있으니 현재 수량을 다시 읽어 창에 보여준다.
        await refreshStockAdjustTarget(target).catch(() => undefined);
        if (err instanceof ApiError && err.status === 409) {
          throw new Error('그 사이 수량이 바뀌었어요. 현재 수량을 확인하고 다시 입력해주세요');
        }
        throw err;
      }
    },
    [item, refreshStockAdjustTarget, stockAdjustTarget, toast, updateItem, updateOptionValueDraft],
  );

  const getValidation = useCallback((current: AdminItemForm): ValidationResult | null => {
    if (!current.name.trim()) return { field: 'name', message: '상품 명을 입력해주세요' };
    if (current.itemType === 'DIGITAL_JOURNAL') {
      if (project && project.category !== 'JOURNAL') {
        return {
          field: 'journalFile',
          message:
            '현재 프로젝트 카테고리가 JOURNAL이 아니어서 저널 상품을 저장할 수 없어요. 프로젝트 설정을 먼저 변경해주세요.',
        };
      }
      if (!current.journalFileKey?.trim()) {
        return { field: 'journalFile', message: '저널 파일을 업로드해주세요' };
      }
      return null;
    }
    if (!current.description.trim())
      return { field: 'description', message: '상세 설명을 입력해주세요' };
    if (!Number.isFinite(current.price) || current.price <= 0)
      return { field: 'price', message: '가격을 입력해주세요' };
    if (current.saleType === 'GROUPBUY' && (!current.targetQty || current.targetQty <= 0)) {
      return { field: 'targetQty', message: '목표 수량을 입력해주세요' };
    }
    return null;
  }, [project]);

  const buildPayloadUpdate = useCallback((current: AdminItemForm): AdminItemUpdatePayload => {
    if (current.itemType === 'DIGITAL_JOURNAL') {
      return {
        itemType: 'DIGITAL_JOURNAL',
        name: current.name.trim(),
        summary: current.summary?.trim() ?? '',
        description: current.description.trim(),
        price: 0,
        saleType: 'NORMAL',
        status: current.status,
        journalFileKey: current.journalFileKey?.trim() ?? '',
        thumbnailKey: current.thumbnailKey?.trim() || undefined,
        targetQty: null,
      };
    }

    const payload: AdminItemUpdatePayload = {
      itemType: 'PHYSICAL',
      name: current.name.trim(),
      summary: current.summary?.trim() ?? '',
      description: current.description.trim(),
      price: Number(current.price),
      saleType: current.saleType,
      status: current.status,
      journalFileKey: null,
      targetQty: current.saleType === 'GROUPBUY' ? Number(current.targetQty ?? 0) || null : null,
      thumbnailKey: current.thumbnailKey?.trim(),
    };

    return payload;
  }, []);

  const handleSave = useCallback(async () => {
    if (!item) return;
    const normalizedPriceStr = normalizeDigits(priceInput);
    const normalizedBase = {
      ...item,
      price: normalizedPriceStr === '' ? 0 : Number(normalizedPriceStr),
    };
    const normalized =
      normalizedBase.itemType === 'DIGITAL_JOURNAL'
        ? {
            ...normalizedBase,
            price: 0,
            saleType: 'NORMAL' as const,
            targetQty: undefined,
            fundedQty: 0,
            stockQty: undefined,
          }
        : normalizedBase;
    const validation = getValidation(normalized);
    if (validation) {
      updateItem({ validationError: validation.message });
      return;
    }
    if (normalized.itemType === 'PHYSICAL') {
      const hasThumbnail = Boolean(
        normalized.thumbnailKey?.trim() || item.thumbnailUrl || item.thumbnailPreviewUrl,
      );
      if (!hasThumbnail) {
        await confirm.open({
          title: '대표 이미지가 없어요',
          description: '대표 이미지를 등록해야 저장할 수 있어요.',
          confirmText: '확인',
        });
        thumbnailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      const hasDetailImages = item.images.some(
        (img) => img.imageId || img.key || img.url || img.previewUrl,
      );
      if (!hasDetailImages) {
        const ok = await confirm.open({
          title: '상세 이미지가 없어요',
          description:
            '상세 이미지 없이도 저장할 수 있지만, 상품 이해를 돕기 위해 등록을 권장해요. 저장할까요?',
          confirmText: '저장',
          cancelText: '등록할래요',
        });
        if (!ok) {
          detailImagesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
      }

      if (!normalized.thumbnailKey || normalized.thumbnailKey.trim().length === 0) {
        updateItem({ validationError: '대표 이미지를 등록해주세요.' });
        return;
      }
    }
    setSaving(true);
    setError(null);
    try {
      const payload = buildPayloadUpdate(normalized);
      await adminItemsApi.updateItem(item.id, payload);
      await loadItemDetail();
      toast.success('저장했어요');
    } catch (err) {
      const message = err instanceof Error ? err.message : '저장에 실패했어요.';
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }, [
    buildPayloadUpdate,
    confirm,
    getValidation,
    item,
    loadItemDetail,
    normalizeDigits,
    priceInput,
    toast,
    updateItem,
  ]);

  const snapshotItem = useCallback((value: AdminItemForm | null) => {
    if (!value) return null;
    const normalizeString = (input?: string | null) => {
      const trimmed = typeof input === 'string' ? input.trim() : '';
      return trimmed.length ? trimmed : null;
    };

    const thumbnailKey = normalizeString(value.thumbnailKey);
    const thumbnailUrl = normalizeString(value.thumbnailUrl);
    const hasThumbnailPreview = Boolean(value.thumbnailPreviewUrl);

    return {
      itemType: value.itemType,
      name: normalizeString(value.name),
      summary: normalizeString(value.summary ?? ''),
      description: normalizeString(value.description),
      price: Number(value.price ?? 0),
      saleType: value.saleType,
      status: value.status,
      targetQty: value.targetQty ?? null,
      journalFileKey: normalizeString(value.journalFileKey),
      thumbnailKey,
      thumbnailUrl,
      hasThumbnailPreview,
      images: value.images
        .filter((img) => img.imageId || img.key || img.previewUrl)
        .map((img) => ({
          imageId: img.imageId ?? null,
          key: normalizeString(img.key),
          hasPreview: Boolean(img.previewUrl),
        }))
        .sort((a, b) => {
        const aa = String(a.imageId ?? a.key ?? '');
        const bb = String(b.imageId ?? b.key ?? '');
        return aa.localeCompare(bb);
      }),
    };
  }, []);

  const hasChanges = useMemo(() => {
    if (!initialSnapshotReady || !item) return false;
    const initial = snapshotItem(initialItemRef.current);
    const current = snapshotItem(item);
    if (!initial || !current) return false;
    return JSON.stringify(initial) !== JSON.stringify(current);
  }, [initialSnapshotReady, item, snapshotItem]);

  const handleBack = useCallback(async () => {
    const targetPath = project?.id ? `/admin/projects/${project.id}/items` : '/admin/projects';
    if (!hasChanges) {
      navigate(targetPath);
      return;
    }

    const ok = await confirm.open({
      title: '변경사항이 저장되지 않았어요',
      description: '나가면 입력한 내용이 사라집니다.',
      confirmText: '나가기',
      cancelText: '계속 편집',
      danger: true,
    });
    if (ok) {
      navigate(targetPath);
    }
  }, [confirm, hasChanges, navigate, project?.id]);

  const handleThumbnailSelect = useCallback(
    async (rawFiles: File[]) => {
      const files = await prepareImageFiles(rawFiles);
      if (!item || !files.length) return;
      const file = files[0];
      if (item.thumbnailPreviewUrl) revokePreviewUrl(item.thumbnailPreviewUrl);
      const previewUrl = createPreviewUrl(file);
      updateItem({
        thumbnailPreviewUrl: previewUrl,
        isUploadingThumbnail: true,
        thumbnailUploadError: null,
      });
      try {
        const contentType = file.type?.trim() || 'application/octet-stream';
        const res = await adminItemsApi.presignThumbnail(item.id, {
          files: [{ fileName: file.name, contentType }],
        });
        const target = res.items?.[0];
        if (!target) throw new Error('업로드 URL이 없어요');
        await uploadToPresignedUrl(target.uploadUrl, file, contentType, {
          key: target.key,
        });

        // PUT 업로드 성공 후 thumbnailKey를 아이템에 저장해야 서버 조회에 반영됩니다.
        const nextPayload = buildPayloadUpdate({
          ...item,
          thumbnailKey: target.key,
        });
        await adminItemsApi.updateItem(item.id, nextPayload);

        updateItem({ thumbnailKey: target.key });
        await loadItemDetail();
      } catch (err) {
        const message = err instanceof Error ? err.message : '업로드에 실패했어요';
        updateItem({
          thumbnailUploadError: message,
        });
        setError(message);
        toast.error(message);
      } finally {
        updateItem({ isUploadingThumbnail: false });
      }
    },
    [buildPayloadUpdate, createPreviewUrl, item, loadItemDetail, revokePreviewUrl, toast, updateItem],
  );

  const handleJournalUpload = useCallback(
    async (rawFiles: File[]) => {
      const files = await prepareImageFiles(rawFiles);
      if (!item || !files.length || !project?.id || journalUploading) return;
      if (project.category !== 'JOURNAL') {
        const message =
          '현재 프로젝트 카테고리가 JOURNAL이 아니라 저널 파일 업로드를 할 수 없어요. 프로젝트 설정에서 카테고리를 먼저 변경해주세요.';
        setError(message);
        toast.error(message);
        return;
      }
      const file = files[0];
      const contentType = resolveContentType(file);
      const prevJournalFileKey = item.journalFileKey?.trim();

      setJournalUploading(true);
      setError(null);
      try {
        const res = await adminProjectsApi.presignJournal(String(project.id), {
          files: [{ fileName: file.name, contentType }],
        });
        const target = res.items?.[0];
        if (!target) throw new Error('업로드 URL이 없어요');

        await uploadToPresignedUrl(target.uploadUrl, file, contentType);
        if (prevJournalFileKey && prevJournalFileKey !== target.key) {
          try {
            // deleteJournal은 현재 연결된 파일을 삭제하므로, 새 key 저장 전에 기존 파일을 정리합니다.
            await adminItemsApi.deleteJournal(item.id);
          } catch {
            toast.error('기존 파일 정리에 실패했어요. 새 파일은 유지돼요.');
          }
        }

        const nextPayload = buildPayloadUpdate({
          ...item,
          itemType: 'DIGITAL_JOURNAL',
          saleType: 'NORMAL',
          price: 0,
          fundedQty: 0,
          stockQty: undefined,
          targetQty: undefined,
          journalFileKey: target.key,
        });
        await adminItemsApi.updateItem(item.id, nextPayload);
        await loadItemDetail();
        toast.success('업로드했어요');
      } catch (err) {
        const message = getJournalErrorMessage(err);
        setError(message);
        toast.error(message);
        if (isProjectCategoryJournalError(err) && project?.id) {
          const move = await confirm.open({
            title: '저널 업로드 불가',
            description:
              '이 프로젝트는 저널 프로젝트가 아니라서 저널 파일 업로드가 불가능해요. 프로젝트 수정 화면으로 이동할까요?',
            confirmText: '프로젝트 수정으로 이동',
            cancelText: '닫기',
          });
          if (move) navigate(`/admin/projects/${project.id}/edit`);
        }
      } finally {
        setJournalUploading(false);
      }
    },
    [
      buildPayloadUpdate,
      confirm,
      item,
      journalUploading,
      loadItemDetail,
      navigate,
      project?.category,
      project?.id,
      toast,
    ],
  );

  const handleJournalDownload = useCallback(async () => {
    if (!item) return;
    setJournalDownloading(true);
    setError(null);
    try {
      const data = await adminItemsApi.getJournalDownloadUrl(item.id);
      if (!data.downloadUrl) throw new Error('다운로드 URL이 없어요');
      window.open(data.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      const message = getJournalErrorMessage(err);
      setError(message);
      toast.error(message);
    } finally {
      setJournalDownloading(false);
    }
  }, [item, toast]);

  const handleJournalDelete = useCallback(async () => {
    if (!item || journalDeleting) return;
    const ok = await confirm.open({
      title: '저널 파일 삭제',
      description:
        '저널 파일을 삭제할까요?\n삭제 후에는 다시 업로드 해야 해요',
      confirmText: '삭제',
      cancelText: '취소',
      danger: true,
    });
    if (!ok) return;

    setJournalDeleting(true);
    setError(null);
    try {
      await adminItemsApi.deleteJournal(item.id);
      await loadItemDetail();
      toast.success('삭제했어요');
    } catch (err) {
      const message = getJournalErrorMessage(err);
      setError(message);
      toast.error(message);
    } finally {
      setJournalDeleting(false);
    }
  }, [confirm, item, journalDeleting, loadItemDetail, toast]);

  const handleImagesUpload = useCallback(
    async (rawFiles: File[]) => {
      const files = await prepareImageFiles(rawFiles);
      if (!files.length) return;
      const current = itemRef.current;
      if (!current) return;
      const currentItemId = current.id;
      const baseOrder = current.images.filter((img) => !img.id.startsWith('upload-')).length;
      const now = Date.now();
      const uploadItems = files.map((file, idx) => ({
        id: `upload-${now}-${idx}`,
        file,
      }));

      setItem((prev) => {
        if (!prev) return prev;
        const newImages: ImageItem[] = uploadItems.map(({ id, file }) => ({
          id,
          previewUrl: createPreviewUrl(file),
          isUploading: true,
        }));
        return {
          ...prev,
          images: [...prev.images, ...newImages],
          imageUploadError: null,
        };
      });

      const payloadFiles = uploadItems.map(({ file }) => ({
        fileName: file.name,
        contentType: resolveContentType(file),
      }));

      try {
        const res = await adminItemsApi.presignImages(currentItemId, { files: payloadFiles });
        const items = res.items ?? [];
        const matched = matchPresignItems(uploadItems.map((i) => i.file), items);

        await Promise.all(
          matched.map((target, idx) => {
            const uploadItem = uploadItems[idx];
            return uploadToPresignedUrl(
              target.uploadUrl,
              uploadItem.file,
              resolveContentType(uploadItem.file),
            );
          }),
        );

        const imagesPayload = matched.map((target, idx) => ({
          imageKey: target.key,
          sortOrder: baseOrder + idx,
        }));

        const savedImages = await adminItemsApi.addImages(currentItemId, {
          images: imagesPayload,
        });

        const uploadingIdSet = new Set(uploadItems.map((u) => u.id));

        setItem((prev) => {
          if (!prev) return prev;
        
          const savedByOrder = new Map<number, AdminItemImage>();
          const savedByKey = new Map<string, AdminItemImage>();
          (savedImages ?? []).forEach((saved) => {
            if (saved.sortOrder !== null && saved.sortOrder !== undefined) {
              savedByOrder.set(saved.sortOrder, saved);
            }
            if (saved.imageKey) savedByKey.set(saved.imageKey, saved);
          });
        
          const nextImages = prev.images.map((image) => {
            if (!uploadingIdSet.has(image.id)) return image;
        
            const index = uploadItems.findIndex((u) => u.id === image.id);
            if (index < 0) return image;
        
            const target = matched[index];
            if (!target) return image;
        
            const expectedOrder = baseOrder + index;
            const saved = savedByOrder.get(expectedOrder) ?? savedByKey.get(target.key);
        
            return {
              ...image,
              key: target.key,
              url: saved?.imageUrl ?? image.url,
              imageId: saved?.id ?? image.imageId,
              isUploading: false,
            };
          });
        
          return { ...prev, images: nextImages, imageUploadError: null };
        });
      } catch (err) {
        setItem((prev) => {
          if (!prev) return prev;
          const failedIds = new Set(uploadItems.map((u) => u.id));
          return {
            ...prev,
            images: prev.images.filter((image) => !failedIds.has(image.id)),
            imageUploadError:
              err instanceof Error ? err.message : '업로드에 실패했어요',
          };
        });
      }
    },
    [createPreviewUrl],
  );

  const handleImageRemove = useCallback(
    async (id: string) => {
      if (!item) return;
      if (deletingImageIds.includes(id)) return;

      const ok = await confirm.open({
        title: '이미지 삭제',
        description: '이 이미지를 삭제할까요? 삭제 후 재등록 해야 해요.',
        danger: true,
        confirmText: '삭제',
      });
      if (!ok) return;

      const prevImages = item.images;
      const target = prevImages.find((image) => image.id === id);
      if (!target) return;

      setDeletingImageIds((prev) => [...prev, id]);
      setItem((prev) => {
        if (!prev) return prev;
        return { ...prev, images: prev.images.filter((image) => image.id !== id) };
      });

      if (!target.imageId) {
        setDeletingImageIds((prev) => prev.filter((imageId) => imageId !== id));
        toast.success('삭제했어요');
        return;
      }

      try {
        await adminItemsApi.deleteImage(item.id, target.imageId);
        toast.success('삭제했어요');
      } catch (err) {
        setItem((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            images: prevImages,
            imageUploadError: err instanceof Error ? err.message : '삭제에 실패했어요',
          };
        });
        toast.error('삭제에 실패했어요');
      } finally {
        setDeletingImageIds((prev) => prev.filter((imageId) => imageId !== id));
      }
    },
    [confirm, deletingImageIds, item, toast],
  );

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      if (!item) return;
      if (item.images.some((img) => img.isUploading)) {
        setError('업로드 중에는 순서를 바꿀 수 없어요.');
        return;
      }
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const oldIndex = item.images.findIndex((image) => image.id === active.id);
      const newIndex = item.images.findIndex((image) => image.id === over.id);
      if (oldIndex < 0 || newIndex < 0) return;

      const prevImages = item.images;
      const nextImages = arrayMove(prevImages, oldIndex, newIndex);
      setItem((prev) => (prev ? { ...prev, images: nextImages } : prev));

      const imageIds = nextImages
        .map((image) => image.imageId)
        .filter((id): id is string | number => id !== undefined && id !== null);
      if (imageIds.length !== nextImages.length) {
        setItem((prev) => (prev ? { ...prev, images: prevImages } : prev));
        setError('정렬을 저장할 수 없어요. 잠시 후 다시 시도해 주세요.');
        return;
      }

      try {
        await adminItemsApi.updateImagesOrder(item.id, { imageIds });
      } catch (err) {
        setItem((prev) => (prev ? { ...prev, images: prevImages } : prev));
        setError(err instanceof Error ? err.message : '정렬 저장에 실패했어요.');
      }
    },
    [item],
  );

  const imageIds = useMemo(() => item?.images.map((image) => image.id) ?? [], [item?.images]);
  const isJournalItem = item?.itemType === 'DIGITAL_JOURNAL';
  const isJournalProject = project?.category === 'JOURNAL';
  const projectCategoryLabel = isJournalProject
    ? '저널(JOURNAL)'
    : project
      ? '상품(GOODS)'
      : '미확인';
  const hasJournalFile = Boolean(item?.journalFileKey?.trim());
  const journalFileName = getFileNameFromKey(item?.journalFileKey);
  const thumbnailSrc = item?.thumbnailPreviewUrl ?? item?.thumbnailUrl;
  const isUploading =
    Boolean(item?.isUploadingThumbnail) ||
    Boolean(item?.images.some((img) => img.isUploading)) ||
    journalUploading ||
    journalDeleting ||
    journalDownloading;
  const isDetailUploading = Boolean(item?.images.some((img) => img.isUploading));
  const hasName = Boolean(item?.name.trim());
  const hasPrice = isJournalItem ? true : normalizeDigits(priceInput) !== '';
  const hasThumbnail = Boolean(
    item?.thumbnailKey?.trim() || item?.thumbnailPreviewUrl || item?.thumbnailUrl,
  );
  const isFormValid = hasName && hasPrice && (isJournalItem ? hasJournalFile : hasThumbnail);
  const isSaveEnabled = !saving && !isUploading && isFormValid && hasChanges;
  const saveHint = loading ? '상품 정보를 불러오고 있어요.'
    : saving ? '변경사항을 저장하고 있어요.'
    : isUploading ? '파일 업로드가 끝나면 저장할 수 있어요.'
    : !hasName ? '상품명을 입력해 주세요.'
    : !hasPrice ? '판매 가격을 입력해 주세요.'
    : isJournalItem && !hasJournalFile ? '저널 파일을 등록해 주세요.'
    : !isJournalItem && !hasThumbnail ? '대표 이미지를 등록해 주세요.'
    : !hasChanges ? '저장할 변경사항이 없어요.'
    : '저장하지 않은 변경사항이 있어요.';

  const handleThumbnailClear = useCallback(async () => {
    if (!item || thumbnailDeleting) return;
    const ok = await confirm.open({
      title: '대표 이미지 삭제',
      description: '대표 이미지를 삭제할까요? 삭제 후 재등록 해야 해요.',
      danger: true,
      confirmText: '삭제',
    });
    if (!ok) return;

    const prev = {
      thumbnailKey: item.thumbnailKey,
      thumbnailUrl: item.thumbnailUrl,
      thumbnailPreviewUrl: item.thumbnailPreviewUrl,
    };

    setThumbnailDeleting(true);
    updateItem({
      thumbnailKey: undefined,
      thumbnailUrl: undefined,
      thumbnailPreviewUrl: undefined,
    });

    try {
      await adminItemsApi.deleteThumbnail(item.id);
      toast.success('삭제했어요');
    } catch (err) {
      updateItem(prev);
      setError(err instanceof Error ? err.message : '대표 이미지 삭제에 실패했어요.');
      toast.error('삭제에 실패했어요');
    } finally {
      setThumbnailDeleting(false);
    }
  }, [confirm, item, thumbnailDeleting, toast, updateItem]);

  if (!itemId) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-sm text-slate-500">
        상품 정보가 필요해요.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <Reveal>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition hover:text-slate-700"
            >
              <BackArrowIcon className="h-5 w-5" />
              프로젝트 상품
            </button>
            <h1 className="mt-2 font-heading text-3xl text-primary">상품 관리</h1>
            <p className="mt-2 text-sm text-slate-600">
              상품 정보를 편집할 수 있어요
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <p id="item-save-hint" role="status" className="max-w-xs text-right text-xs text-slate-500">{saveHint}</p>
            <button
              type="button"
              onClick={handleSave}
              disabled={!isSaveEnabled}
              aria-describedby="item-save-hint"
              className={[
                'rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-white shadow-lg transition',
                !isSaveEnabled ? 'opacity-60' : 'hover:opacity-95',
              ].join(' ')}
            >
              {saving ? '저장 중...' : isUploading ? '업로드 중...' : '저장'}
            </button>
          </div>
        </div>
      </Reveal>

      <Reveal delayMs={120} className="mt-8 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        {loading && <p className="text-sm text-slate-500">불러오는 중...</p>}
        {error && <p className="mb-4 text-sm font-semibold text-rose-600">{error}</p>}

        {item && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {item.name.trim() ? (
                  <>
                    <span className="text-base font-bold text-slate-900">{item.name}</span>
                    {hasChanges && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-500">
                        변경됨
                      </span>
                    )}
                  </>
                ) : (
                  <span className="inline-flex h-4 w-32 rounded-full bg-slate-200/80" />
                )}
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={item.status}
                  onChange={(e) => updateItem({ status: e.target.value as AdminItemStatus })}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700"
                >
                  {STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {item.validationError && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-600">
                {item.validationError}
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <p className="text-xs font-semibold text-slate-500">상품 종류</p>
              <div className="mt-2 inline-flex rounded-xl border border-slate-200 bg-white p-1">
                {ITEMTYPE_OPTIONS.map((option) => {
                  const active = item.itemType === option.value;
                  const isJournalType = option.value === 'DIGITAL_JOURNAL';
                  const disabled = isJournalType && Boolean(project) && !isJournalProject;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        if (option.value === item.itemType) return;
                        if (option.value === 'DIGITAL_JOURNAL') {
                          if (optionGroups.length > 0) {
                            toast.info('저널로 변경하려면 등록된 상품 옵션을 먼저 삭제해주세요.');
                            return;
                          }
                          updateItem({
                            itemType: option.value,
                            saleType: 'NORMAL',
                            price: 0,
                            targetQty: undefined,
                            fundedQty: 0,
                            stockQty: undefined,
                            validationError: null,
                          });
                          setPriceInput('');
                          return;
                        }
                        updateItem({
                          itemType: option.value,
                          validationError: null,
                        });
                      }}
                      className={[
                        'rounded-lg px-4 py-2 text-sm font-bold transition',
                        disabled ? 'cursor-not-allowed opacity-50' : '',
                        active
                          ? 'bg-primary text-white shadow-sm'
                          : 'text-slate-600 hover:bg-slate-100',
                      ].join(' ')}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-slate-500">{ITEMTYPE_HELPER_TEXT[item.itemType]}</p>
              <div className="mt-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-600">
                <p className="font-semibold">현재 프로젝트 카테고리: {projectCategoryLabel}</p>
                {project && !isJournalProject && (
                  <>
                    <p className="mt-1 text-amber-700">
                      저널 상품/저널 파일 업로드를 사용하려면 프로젝트 카테고리를 JOURNAL로 바꿔야 해요.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate(`/admin/projects/${project.id}/edit`)}
                      className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                    >
                      프로젝트 설정으로 이동
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="text-sm font-bold text-slate-700">
                  {isJournalItem ? '저널명' : '상품 명'}
                </label>
                <input
                  type="text"
                  value={item.name}
                  onChange={(e) => updateItem({ name: e.target.value, validationError: null })}
                  placeholder={isJournalItem ? '저널명을 입력해주세요' : '상품명을 입력해주세요'}
                  className={`${INPUT_CLASS} mt-2`}
                />
              </div>
              <div>
                <label className="text-sm font-bold text-slate-700">한 줄 설명</label>
                <input
                  type="text"
                  maxLength={255}
                  value={item.summary ?? ''}
                  onChange={(e) => updateItem({ summary: e.target.value })}
                  placeholder="한 줄 설명을 입력해주세요 (최대 255자)"
                  className={`${INPUT_CLASS} mt-2`}
                />
                <p className="mt-1 text-[11px] text-slate-400">255자 이내로 입력해주세요</p>
              </div>
              {!isJournalItem && (
                <div>
                  <label className="text-sm font-bold text-slate-700">가격</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={priceInput}
                    placeholder="가격을 입력해주세요 (숫자만 입력)"
                    onFocus={() => setIsEditingPrice(true)}
                    onChange={(e) => {
                      const next = digitsOnly(e.target.value);
                      setPriceInput(next);
                      updateItem({
                        price: next === '' ? 0 : Number(next),
                        validationError: null,
                      });
                    }}
                    onBlur={() => {
                      setIsEditingPrice(false);
                      const normalized = normalizeDigits(priceInput);
                      setPriceInput(normalized);
                      updateItem({
                        price: normalized === '' ? 0 : Number(normalized),
                        validationError: null,
                      });
                    }}
                    className={`${INPUT_CLASS} mt-2`}
                  />
                </div>
              )}
              {!isJournalItem && (
                <div>
                  <label className="text-sm font-bold text-slate-700">판매 유형</label>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {SALETYPE_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        disabled={
                          (option.value === 'GROUPBUY' && optionGroups.length > 0) ||
                          (!saleTypeChangeable && option.value !== item.saleType)
                        }
                        onClick={() =>
                          updateItem({
                          saleType: option.value,
                          targetQty: option.value === 'GROUPBUY' ? item.targetQty : undefined,
                          fundedQty: option.value === 'GROUPBUY' ? item.fundedQty : 0,
                        })
                        }
                        className={[
                          'rounded-2xl border px-4 py-3 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-45',
                          item.saleType === option.value
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                        ].join(' ')}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                  {!saleTypeChangeable && (
                    <p className="mt-2 text-xs font-semibold text-amber-800">
                      주문이 있는 상품은 판매 유형을 변경할 수 없어요
                    </p>
                  )}
                </div>
              )}
              {!isJournalItem && item.saleType === 'NORMAL' && (
                <div className="md:col-span-2">
                  <p className="text-sm font-bold text-slate-700">재고</p>
                  <div className="mt-2 flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-slate-200 bg-slate-50 py-2 pl-4 pr-2.5">
                    <span className="text-sm text-slate-500">현재 재고</span>
                    <span className="text-base font-bold text-slate-900">{hasRequiredOptionGroup ? '옵션별 재고로 판매' : `${item.stockQty ?? 0}개`}</span>
                    <button
                      type="button"
                      onClick={() => setStockAdjustTarget({ kind: 'item' })}
                      disabled={isSaleTypeUnsaved || hasRequiredOptionGroup}
                      className="ml-auto h-9 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      재고 조정
                    </button>
                  </div>
                  {isSaleTypeUnsaved && (
                    <p className="mt-2 text-xs text-slate-500">판매 유형을 저장한 뒤 조정할 수 있어요</p>
                  )}
                </div>
              )}
              {!isJournalItem && item.saleType === 'GROUPBUY' && (
                <div className="md:col-span-2">
                  <p className="text-sm font-bold text-slate-700">펀딩 수량</p>
                  <div className="mt-2 flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-slate-200 bg-slate-50 py-2 pl-4 pr-2.5">
                    <span className="text-sm text-slate-500">현재 달성</span>
                    <span className="text-base font-bold text-slate-900">{item.fundedQty ?? 0}개</span>
                    <button
                      type="button"
                      onClick={() => setStockAdjustTarget({ kind: 'funded' })}
                      disabled={isSaleTypeUnsaved}
                      className="ml-auto h-9 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      수량 조정
                    </button>
                  </div>
                  {isSaleTypeUnsaved && (
                    <p className="mt-2 text-xs text-slate-500">판매 유형을 저장한 뒤 조정할 수 있어요</p>
                  )}
                </div>
              )}
              {item.saleType === 'GROUPBUY' && !isJournalItem && (
                <div>
                  <label className="text-sm font-bold text-slate-700">목표 수량</label>
                  <input
                    type="number"
                    value={item.targetQty ?? ''}
                    onChange={(e) => updateItem({ targetQty: Number(e.target.value) })}
                    placeholder="목표 수량을 입력해주세요"
                    className={`${INPUT_CLASS} mt-2`}
                  />
                </div>
              )}
            </div>

            {canManageOptions && (
              <section
                id="options"
                ref={optionsSectionRef}
                className="scroll-mt-24 border-y border-slate-200 py-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">상품 옵션</h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">
                      색상, 사이즈처럼 구매자가 선택할 값을 등록하세요. 필수 옵션을 사용하면 옵션값별 재고가 주문 가능 수량을 결정합니다.
                    </p>
                  </div>
                  {optionGroupsLoading && (
                    <span className="text-xs font-semibold text-slate-400">불러오는 중...</span>
                  )}
                </div>

                <div className="mt-4 grid gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-end">
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-600">새 옵션 그룹</span>
                    <input
                      type="text"
                      value={newOptionGroupName}
                      onChange={(event) => setNewOptionGroupName(event.target.value)}
                      placeholder="예: 색상, 사이즈"
                      className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-primary/60 focus:ring-4 focus:ring-primary/10"
                    />
                  </label>
                  <label className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={newOptionGroupRequired}
                      onChange={(event) => setNewOptionGroupRequired(event.target.checked)}
                      className="h-4 w-4 accent-primary"
                    />
                    필수 선택
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleOptionGroupCreate()}
                    disabled={optionActionKey !== null}
                    className="h-10 rounded-xl bg-primary px-4 text-sm font-bold text-white transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    옵션 그룹 추가
                  </button>
                </div>

                {optionGroups.length === 0 && !optionGroupsLoading ? (
                  <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-white px-4 py-4 text-sm text-slate-500">
                    등록된 옵션이 없어요. 옵션이 필요 없는 상품은 그대로 판매할 수 있습니다.
                  </p>
                ) : (
                  <div className="mt-4 space-y-4">
                    {optionGroups.map((group) => {
                      const newValue = newOptionValueDrafts[group.id] ?? {
                        name: '',
                        additionalPrice: '0',
                        stockQty: '',
                      };
                      const groupBusy = optionActionKey !== null;

                      return (
                        <div
                          key={group.id}
                          className="rounded-2xl border border-slate-200 bg-white p-4"
                        >
                          <div className="flex flex-wrap items-end gap-3">
                            <label className="min-w-[180px] flex-1">
                              <span className="text-xs font-semibold text-slate-600">옵션 그룹명</span>
                              <input
                                type="text"
                                value={group.name}
                                onChange={(event) =>
                                  updateOptionGroupDraft(group.id, {
                                    name: event.target.value,
                                  })
                                }
                                className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none transition focus:border-primary/60 focus:ring-4 focus:ring-primary/10"
                              />
                            </label>
                            <label className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700">
                              <input
                                type="checkbox"
                                checked={group.required}
                                onChange={(event) =>
                                  updateOptionGroupDraft(group.id, {
                                    required: event.target.checked,
                                  })
                                }
                                className="h-4 w-4 accent-primary"
                              />
                              필수 선택
                            </label>
                            <button
                              type="button"
                              onClick={() => void handleOptionGroupSave(group)}
                              disabled={groupBusy}
                              className="h-10 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              저장
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleOptionGroupDelete(group)}
                              disabled={groupBusy}
                              className="h-10 rounded-xl border border-rose-200 px-3 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              삭제
                            </button>
                          </div>

                          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                            <table className="w-full min-w-[640px] text-left text-sm">
                              <thead className="bg-slate-50 text-xs font-semibold text-slate-500">
                                <tr>
                                  <th className="px-3 py-2.5">옵션값</th>
                                  <th className="px-3 py-2.5">추가 금액</th>
                                  <th className="w-44 px-3 py-2.5">옵션 재고</th>
                                  <th className="w-32 px-3 py-2.5 text-right">관리</th>
                                </tr>
                              </thead>
                              <tbody>
                                {group.values.map((value) => (
                                  <tr key={value.id} className="border-t border-slate-100">
                                    <td className="px-3 py-2">
                                      <input
                                        type="text"
                                        value={value.name}
                                        onChange={(event) =>
                                          updateOptionValueDraft(group.id, value.id, {
                                            name: event.target.value,
                                          })
                                        }
                                        className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm outline-none focus:border-primary/60"
                                      />
                                    </td>
                                    <td className="px-3 py-2">
                                      <input
                                        type="number"
                                        min="0"
                                        value={value.additionalPrice}
                                        onChange={(event) =>
                                          updateOptionValueDraft(group.id, value.id, {
                                            additionalPrice: Math.max(
                                              0,
                                              Number(event.target.value) || 0,
                                            ),
                                          })
                                        }
                                        className="h-9 w-28 rounded-lg border border-slate-200 px-2.5 text-sm outline-none focus:border-primary/60"
                                      />
                                    </td>
                                    <td className="px-3 py-2">
                                      <div className="flex items-center justify-between gap-2">
                                        {value.stockQty === null || value.stockQty === undefined ? (
                                          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">
                                            무제한
                                          </span>
                                        ) : (
                                          <span className="text-sm font-bold text-slate-900">
                                            {value.stockQty}개
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setStockAdjustTarget({
                                              kind: 'option',
                                              groupId: group.id,
                                              valueId: value.id,
                                            })
                                          }
                                          disabled={groupBusy}
                                          className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                          재고 조정
                                        </button>
                                      </div>
                                    </td>
                                    <td className="px-3 py-2">
                                      <div className="flex justify-end gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => void handleOptionValueSave(group, value)}
                                          disabled={groupBusy}
                                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                          저장
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => void handleOptionValueDelete(group, value)}
                                          disabled={groupBusy}
                                          className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                          삭제
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          <div className="mt-3 grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-[minmax(0,1fr)_120px_120px_auto]">
                            <input
                              type="text"
                              value={newValue.name}
                              onChange={(event) =>
                                updateNewOptionValueDraft(group.id, {
                                  name: event.target.value,
                                })
                              }
                              placeholder="새 옵션값"
                              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-primary/60"
                            />
                            <input
                              type="number"
                              min="0"
                              value={newValue.additionalPrice}
                              onChange={(event) =>
                                updateNewOptionValueDraft(group.id, {
                                  additionalPrice: event.target.value,
                                })
                              }
                              placeholder="추가 금액"
                              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-primary/60"
                            />
                            <input
                              type="number"
                              min="0"
                              value={newValue.stockQty}
                              onChange={(event) =>
                                updateNewOptionValueDraft(group.id, {
                                  stockQty: event.target.value,
                                })
                              }
                              placeholder="재고 (비우면 무제한)"
                              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-primary/60"
                            />
                            <button
                              type="button"
                              onClick={() => void handleOptionValueCreate(group)}
                              disabled={groupBusy}
                              className="h-10 rounded-xl bg-slate-800 px-4 text-sm font-bold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              옵션값 추가
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {item.itemType === 'PHYSICAL' && !canManageOptions && (
              <section className="border-y border-slate-200 py-6">
                <h2 className="text-base font-bold text-slate-900">상품 옵션</h2>
                <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                  <p className="font-bold">공구 상품은 옵션을 지원하지 않습니다.</p>
                  <p className="mt-1 text-xs leading-relaxed">
                    사이즈나 색상 옵션이 필요하면 위 판매 유형을 일반으로
                    변경한 뒤 상품을 저장해주세요.
                  </p>
                </div>
              </section>
            )}

            {!isJournalItem && (
              <div className="mt-2">
                <MarkdownEditor
                  value={item.description}
                  onChange={(next: string) =>
                    updateItem({ description: next, validationError: null })
                  }
                  placeholder="상세 설명을 입력해주세요. (마크다운 지원: # 제목, - 목록, 굵게, 링크 등)"
                  minHeightClassName="min-h-[240px] md:h-[360px]"
                />
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              <div ref={thumbnailSectionRef} className="rounded-2xl bg-slate-50/70 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-500">대표 이미지</p>
                  {item.isUploadingThumbnail && (
                    <span className="text-xs font-semibold text-slate-400">업로드 중...</span>
                  )}
                </div>

                <p className="mt-1 text-[11px] text-slate-400">
                  대표 이미지는 1개만 등록할 수 있어요. 상품 목록은 3:4 비율, 상세 화면은 원본 비율을 유지해 표시돼요.
                </p>
                <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-3">
                  <p className="text-[11px] font-bold text-slate-600">권장 등록 기준</p>
                  <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-slate-500">
                    <li>목록 대표 이미지: 3:4 비율, 최소 900x1200px 권장</li>
                    <li>상세 이미지: 16:9 비율, 최소 1280x720px 권장</li>
                    <li>이미지 여백이 필요한 경우 흰 배경 위에 상품 전체가 보이도록 제작</li>
                  </ul>
                </div>

                {!thumbnailSrc && (
                  <label
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const files = Array.from(e.dataTransfer.files ?? []);
                      if (files.length) void handleThumbnailSelect([files[0]]);
                    }}
                    className={[
                      'mt-3 flex min-h-[140px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-4 text-center text-xs font-semibold transition',
                      item.isUploadingThumbnail
                        ? 'pointer-events-none border-slate-200 text-slate-400 opacity-60'
                        : 'border-slate-200 text-slate-500 hover:border-primary/60 hover:text-primary',
                    ].join(' ')}
                  >
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []);
                        if (files.length) void handleThumbnailSelect([files[0]]);
                        e.currentTarget.value = '';
                      }}
                      className="hidden"
                    />
                    {item.isUploadingThumbnail
                      ? '업로드 중...'
                      : '드래그 & 드롭하거나 클릭해서 업로드해주세요'}
                  </label>
                )}

                {!thumbnailSrc && (
                  <div className="mt-3 flex h-28 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white/60 text-xs font-semibold text-slate-400">
                    업로드된 이미지가 없어요
                  </div>
                )}

                {item.thumbnailUploadError && (
                  <p className="mt-2 text-xs text-rose-600">{item.thumbnailUploadError}</p>
                )}

                {thumbnailSrc && (
                  <div className="mt-3 overflow-hidden rounded-3xl border border-slate-200 bg-slate-100">
                    <div className="grid gap-4 p-3 sm:grid-cols-[minmax(0,260px)_96px] sm:items-start">
                      <div>
                        <p className="mb-2 text-[11px] font-bold text-slate-500">
                          상세 화면 미리보기
                        </p>
                        <div className="aspect-3/4 w-full max-w-[260px] overflow-hidden rounded-2xl border border-slate-200 bg-white">
                          <img
                            src={thumbnailSrc}
                            alt="대표 이미지 미리보기"
                            className="h-full w-full object-contain"
                          />
                        </div>
                      </div>
                      <div>
                        <p className="mb-2 text-[11px] font-bold text-slate-500">
                          목록 카드
                        </p>
                        <div className="aspect-3/4 w-24 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                          <img
                            src={thumbnailSrc}
                            alt="목록 카드 이미지 미리보기"
                            className="h-full w-full object-contain"
                          />
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2 border-t border-slate-200/60 bg-white px-4 py-3">
                      <label className="cursor-pointer rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                        교체
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const files = Array.from(e.target.files ?? []);
                            if (files.length) void handleThumbnailSelect([files[0]]);
                            e.currentTarget.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleThumbnailClear()}
                        disabled={thumbnailDeleting}
                        className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {thumbnailDeleting ? '삭제 중...' : '삭제'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {!isJournalItem && (
                <div ref={detailImagesSectionRef} className="rounded-2xl bg-slate-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-500">상세 이미지</p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        상세 이미지는 16:9 비율로 여러 장 등록할 수 있어요
                      </p>
                    </div>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-slate-500">
                      현재 {item.images.length}장 업로드됨
                    </span>
                  </div>
                  {item.imageUploadError && (
                    <p className="mt-3 text-xs font-semibold text-rose-600">
                      {item.imageUploadError}
                    </p>
                  )}

                  <label
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const files = Array.from(e.dataTransfer.files ?? []);
                      if (files.length) void handleImagesUpload(files);
                    }}
                    className="mt-3 flex min-h-[140px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 px-4 py-4 text-center text-xs font-semibold text-slate-500 transition hover:border-primary/60 hover:text-primary"
                  >
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []);
                        if (files.length) void handleImagesUpload(files);
                        e.currentTarget.value = '';
                      }}
                      className="hidden"
                    />
                    {isDetailUploading ? '업로드 중...' : '드래그 & 드롭하거나 클릭해서 업로드해주세요'}
                  </label>

                  {item.images.length === 0 ? (
                    <div className="mt-3 flex h-28 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white/60 text-xs font-semibold text-slate-400">
                      업로드된 이미지가 없어요
                    </div>
                  ) : (
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                      <SortableContext items={imageIds} strategy={rectSortingStrategy}>
                        <div className="mt-3 flex flex-wrap gap-3">
                          {item.images.map((image) => (
                            <SortableImageCard
                              key={image.id}
                              item={image}
                              onRemove={handleImageRemove}
                              isDeleting={deletingImageIds.includes(image.id)}
                            />
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                  )}
                </div>
              )}
            </div>

            {isJournalItem && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-slate-50/70 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-500">저널 파일</p>
                  {(journalUploading || journalDownloading || journalDeleting) && (
                    <span className="text-xs font-semibold text-slate-400">처리 중...</span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-slate-400">파일을 업로드해 주세요.</p>

                <label
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const files = Array.from(e.dataTransfer.files ?? []);
                    if (!journalUploading && isJournalProject && files.length) {
                      void handleJournalUpload([files[0]]);
                    }
                  }}
                  className={[
                    'mt-3 flex min-h-[120px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-4 text-center text-xs font-semibold transition',
                    journalUploading || !isJournalProject
                      ? 'pointer-events-none border-slate-200 text-slate-400 opacity-60'
                      : 'border-slate-200 text-slate-500 hover:border-primary/60 hover:text-primary',
                  ].join(' ')}
                >
                  <input
                    type="file"
                    disabled={!isJournalProject}
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      if (!journalUploading && isJournalProject && files.length) {
                        void handleJournalUpload([files[0]]);
                      }
                      e.currentTarget.value = '';
                    }}
                    className="hidden"
                  />
                  {isJournalProject
                    ? '드래그 & 드롭하거나 클릭해서 파일을 선택해주세요'
                    : '프로젝트 카테고리를 JOURNAL로 변경하면 업로드할 수 있어요'}
                </label>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                  {hasJournalFile && (
                    <>
                      <label
                        className={[
                          'cursor-pointer rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50',
                          journalUploading ? 'pointer-events-none opacity-60' : '',
                        ].join(' ')}
                      >
                        교체
                        <input
                          type="file"
                          onChange={(e) => {
                            const files = Array.from(e.target.files ?? []);
                            if (!journalUploading && files.length) void handleJournalUpload([files[0]]);
                            e.currentTarget.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleJournalDownload()}
                        disabled={journalDownloading}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {journalDownloading ? '다운로드 중...' : '다운로드'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleJournalDelete()}
                        disabled={journalDeleting}
                        className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {journalDeleting ? '삭제 중...' : '삭제'}
                      </button>
                    </>
                  )}
                </div>

                {hasJournalFile ? (
                  <p className="mt-3 text-xs font-semibold text-slate-600">{journalFileName}</p>
                ) : (
                  <div className="mt-3 flex h-20 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white/60 text-xs font-semibold text-slate-400">
                    등록된 파일이 없습니다.
                  </div>
                )}
              </div>
              </div>
            )}

          </div>
        )}
      </Reveal>

      {stockAdjustView && (
        <StockAdjustModal
          key={stockAdjustView.key}
          title={stockAdjustView.title}
          targetLabel={stockAdjustView.targetLabel}
          current={stockAdjustView.current}
          allowUnlimited={stockAdjustView.allowUnlimited}
          onClose={() => setStockAdjustTarget(null)}
          onSubmit={handleStockAdjustSubmit}
        />
      )}
    </div>
  );
}
