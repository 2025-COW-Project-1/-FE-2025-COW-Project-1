import { api, withApiBase } from '../core/client';
import type { ProjectLifecycleStatus } from '../../types/status';

export type AdminItemSaleType = 'NORMAL' | 'GROUPBUY';
export type AdminItemStatus = ProjectLifecycleStatus;
export type AdminItemType = 'PHYSICAL' | 'DIGITAL_JOURNAL';

export type AdminItemOptionValue = {
  id: number;
  optionGroupId: number;
  name: string;
  additionalPrice: number;
  stockQty?: number | null;
  sortOrder: number;
};

export type AdminItemOptionGroup = {
  id: number;
  itemId: number;
  name: string;
  required: boolean;
  sortOrder: number;
  values: AdminItemOptionValue[];
};

export type AdminItemOptionGroupInput = {
  name: string;
  required: boolean;
  sortOrder: number;
};

export type AdminItemOptionValueInput = {
  name: string;
  additionalPrice: number;
  stockQty: number | null;
  sortOrder: number;
};

/** 옵션값 수정 요청. 재고는 adjustOptionValueStock으로만 바꾼다. */
export type AdminItemOptionValueUpdateInput = Omit<
  AdminItemOptionValueInput,
  'stockQty'
>;

/** 옵션값 재고 조정 요청. 증감량과 무제한 전환 중 하나만 보낸다. */
export type AdminItemOptionValueStockAdjustRequest =
  | { delta: number }
  | { unlimited: boolean };

export type AdminItemStockResponse = {
  itemId: number;
  stockQty: number;
};

export type AdminItemFundedQtyResponse = {
  itemId: number;
  fundedQty: number;
};

export type AdminItemOptionValueStockResponse = {
  valueId: number;
  stockQty: number | null;
};

export type AdminItemImage = {
  id: number | string;
  imageKey?: string | null;
  imageUrl?: string | null;
  sortOrder?: number | null;
  createdAt?: string | number[] | null;
};

export type AdminItemResponse = {
  id: number;
  projectId?: number | null;
  itemType?: AdminItemType | null;
  name: string;
  summary?: string | null;
  description: string;
  price: number;
  saleType: AdminItemSaleType;
  status: AdminItemStatus;
  thumbnailKey?: string | null;
  thumbnailUrl?: string | null;
  targetQty?: number | null;
  fundedQty?: number | null;
  stockQty?: number | null;
  journalFileKey?: string | null;
  achievementRate?: number | null;
  remainingQty?: number | null;
  createdAt?: string | number[] | null;
  updatedAt?: string | number[] | null;
  images?: AdminItemImage[] | null;
  /** 주문이 있는 상품은 false. 상세 조회 응답에만 내려온다. */
  saleTypeChangeable?: boolean;
};

export type AdminItemUpsertRequest = {
  itemType?: AdminItemType;
  name: string;
  summary?: string | null;
  description: string;
  price: number;
  saleType: AdminItemSaleType;
  status: AdminItemStatus;
  journalFileKey?: string | null;
  thumbnailKey?: string;
  targetQty?: number | null;
  fundedQty?: number | null;
  stockQty?: number | null;
};

/** 물품 수정 요청. 재고·펀딩 수량은 adjustStock·adjustFundedQty로만 바꾼다. */
export type AdminItemUpdateRequest = Omit<
  AdminItemUpsertRequest,
  'fundedQty' | 'stockQty'
>;

export type PresignPutRequest = {
  files: Array<{ fileName: string; contentType: string }>;
};

export type PresignPutItem = {
  fileName: string;
  key: string;
  uploadUrl: string;
  expiresInSeconds: number;
  imageId?: number | string | null;
  imageUrl?: string | null;
  sortOrder?: number | null;
};

export type PresignPutResponse = {
  items: PresignPutItem[];
};

export type AdminItemImageOrderRequest = {
  imageIds: Array<number | string>;
};

export type JournalPresignGetResponse = {
  downloadUrl: string;
  expiresInSeconds?: number;
};

export const adminItemsApi = {
  listByProject(projectId: string) {
    return api<AdminItemResponse[]>(
      withApiBase(`/admin/projects/${projectId}/items`),
    );
  },

  getById(itemId: string) {
    return api<AdminItemResponse>(
      withApiBase(`/admin/items/${itemId}`),
    );
  },

  createItem(projectId: string, body: AdminItemUpsertRequest) {
    return api<AdminItemResponse>(
      withApiBase(`/admin/projects/${projectId}/items`),
      {
        method: 'POST',
        body,
      },
    );
  },

  updateItem(itemId: string, body: AdminItemUpdateRequest) {
    return api<AdminItemResponse>(
      withApiBase(`/admin/items/${itemId}`),
      {
        method: 'PUT',
        body,
      },
    );
  },

  /** 상품 재고를 증감량만큼 조정한다 (일반 판매, 필수 옵션 없는 상품). */
  adjustStock(itemId: string, delta: number) {
    return api<AdminItemStockResponse>(
      withApiBase(`/admin/items/${itemId}/stock`),
      { method: 'PATCH', body: { delta } },
    );
  },

  /** 공동구매 펀딩 수량을 증감량만큼 조정한다. */
  adjustFundedQty(itemId: string, delta: number) {
    return api<AdminItemFundedQtyResponse>(
      withApiBase(`/admin/items/${itemId}/funded-qty`),
      { method: 'PATCH', body: { delta } },
    );
  },

  deleteItem(itemId: string) {
    return api<void>(withApiBase(`/admin/items/${itemId}`), {
      method: 'DELETE',
    });
  },

  presignThumbnail(itemId: string, body: PresignPutRequest) {
    return api<PresignPutResponse>(
      withApiBase(`/admin/items/${itemId}/thumbnail/presign-put`),
      {
        method: 'POST',
        body,
      },
    );
  },

  deleteThumbnail(itemId: string) {
    return api<void>(withApiBase(`/admin/items/${itemId}/thumbnail`), {
      method: 'DELETE',
    });
  },

  presignImages(itemId: string, body: PresignPutRequest) {
    return api<PresignPutResponse>(
      withApiBase(`/admin/items/${itemId}/images/presign-put`),
      {
        method: 'POST',
        body,
      },
    );
  },

  addImages(
    itemId: string,
    body: { images: Array<{ imageKey: string; sortOrder: number }> },
  ) {
    return api<AdminItemImage[]>(
      withApiBase(`/admin/items/${itemId}/images`),
      {
        method: 'POST',
        body,
      },
    );
  },

  updateImagesOrder(itemId: string, body: AdminItemImageOrderRequest) {
    return api<void>(withApiBase(`/admin/items/${itemId}/images/order`), {
      method: 'PATCH',
      body,
    });
  },

  deleteImage(itemId: string, imageId: number | string) {
    return api<void>(withApiBase(`/admin/items/${itemId}/images/${imageId}`), {
      method: 'DELETE',
    });
  },

  getJournalDownloadUrl(itemId: string) {
    return api<JournalPresignGetResponse>(
      withApiBase(`/admin/items/${itemId}/journal/presign-get`),
    );
  },

  deleteJournal(itemId: string) {
    return api<void>(withApiBase(`/admin/items/${itemId}/journal`), {
      method: 'DELETE',
    });
  },

  getOptionGroups(itemId: string) {
    return api<AdminItemOptionGroup[]>(
      withApiBase(`/admin/items/${itemId}/option-groups`),
    );
  },

  createOptionGroup(itemId: string, body: AdminItemOptionGroupInput) {
    return api<AdminItemOptionGroup>(
      withApiBase(`/admin/items/${itemId}/option-groups`),
      { method: 'POST', body },
    );
  },

  updateOptionGroup(
    itemId: string,
    groupId: number,
    body: AdminItemOptionGroupInput,
  ) {
    return api<AdminItemOptionGroup>(
      withApiBase(`/admin/items/${itemId}/option-groups/${groupId}`),
      { method: 'PUT', body },
    );
  },

  deleteOptionGroup(itemId: string, groupId: number) {
    return api<void>(
      withApiBase(`/admin/items/${itemId}/option-groups/${groupId}`),
      { method: 'DELETE' },
    );
  },

  createOptionValue(
    itemId: string,
    groupId: number,
    body: AdminItemOptionValueInput,
  ) {
    return api<AdminItemOptionValue>(
      withApiBase(`/admin/items/${itemId}/option-groups/${groupId}/values`),
      { method: 'POST', body },
    );
  },

  updateOptionValue(
    itemId: string,
    groupId: number,
    valueId: number,
    body: AdminItemOptionValueUpdateInput,
  ) {
    return api<AdminItemOptionValue>(
      withApiBase(
        `/admin/items/${itemId}/option-groups/${groupId}/values/${valueId}`,
      ),
      { method: 'PUT', body },
    );
  },

  adjustOptionValueStock(
    itemId: string,
    groupId: number,
    valueId: number,
    body: AdminItemOptionValueStockAdjustRequest,
  ) {
    return api<AdminItemOptionValueStockResponse>(
      withApiBase(
        `/admin/items/${itemId}/option-groups/${groupId}/values/${valueId}/stock`,
      ),
      { method: 'PATCH', body },
    );
  },

  deleteOptionValue(itemId: string, groupId: number, valueId: number) {
    return api<void>(
      withApiBase(
        `/admin/items/${itemId}/option-groups/${groupId}/values/${valueId}`,
      ),
      { method: 'DELETE' },
    );
  },
};
