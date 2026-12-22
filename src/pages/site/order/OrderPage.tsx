import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ordersApi,
  type OrderQuoteResponse,
} from '../../../api/site/orders';
import Reveal from '../../../components/ui/Reveal';
import { useToast } from '../../../components/toast/useToast';
import OrderEmailVerification from '../../../features/order/components/OrderEmailVerification';
import { isEmailVerified } from '../../../features/order/emailVerification';
import OrderAgreementsStep from '../../../features/order/components/OrderAgreementsStep';
import OrderItemsStep from '../../../features/order/components/OrderItemsStep';
import OrderStepActions from '../../../features/order/components/OrderStepActions';
import OrderStepHeader from '../../../features/order/components/OrderStepHeader';
import {
  clearCartItems,
  getCartCount,
  getCartTotal,
  loadCartItems,
  removeCartItem,
} from '../../../utils/cart/cart';
import {
  clearOrderDraft,
  loadOrderDraft,
  saveOrderDraft,
} from '../../../utils/order/orderDraft';
import { loadDaumPostcodeScript } from '../../../utils/common/daumPostcode';
import { trackGA4EcommerceEvent } from '../../../utils/common/analytics';
import { toGA4ItemsFromQuote } from '../../../utils/common/analyticsEcommerce';
import {
  BUYER_TYPE_LABELS,
  CAMPUS_LABELS,
  DEFAULT_AGREEMENTS,
  DEFAULT_BUYER,
  DEFAULT_FULFILLMENT,
  DEFAULT_PAYMENT,
  FULFILLMENT_METHOD_LABELS,
  INPUT_CLASS,
  SELECT_CLASS,
  TEXTAREA_CLASS,
} from '../../../features/order/constants';
import { formatMoney } from '../../../features/order/format';
import { buildOrderCreatePayload } from '../../../features/order/payload';
import {
  buildOrderQuotePayload,
  isSameOrderQuote,
} from '../../../features/order/quote';
import type {
  AgreementState,
  BuyerForm,
  BuyerType,
  FulfillmentForm,
  FulfillmentMethod,
  OrderDraft,
  OrderLocationState,
  OrderStep,
  PaymentForm,
} from '../../../features/order/types';
import {
  validateBuyerStep,
  validateFinalStep,
  validateFulfillmentStep,
} from '../../../features/order/validation';

export default function OrderPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const state = (location.state ?? {}) as OrderLocationState;

  const [draft, setDraft] = useState<OrderDraft>(() => {
    // 보안 정책: 이름/전화/이메일/주소/환불계좌/비밀번호 등은 저장하지 않으므로
    // 여기서 복원되는 것은 진행 단계(step)와 선택 상품(items)뿐이다.
    // buyer/payment/fulfillment는 새로고침 시 항상 빈 값으로 시작한다.
    const saved = loadOrderDraft();
    const base: OrderDraft = {
      source: saved?.source ?? 'cart',
      items: saved?.items ?? loadCartItems(),
      step: saved?.step ?? 0,
      agreements: DEFAULT_AGREEMENTS,
      buyer: DEFAULT_BUYER,
      payment: DEFAULT_PAYMENT,
      fulfillment: DEFAULT_FULFILLMENT,
    };

    if (state.source === 'direct' && Array.isArray(state.items)) {
      return {
        ...base,
        source: 'direct',
        step: 0,
        items: state.items,
      };
    }
    if (state.source === 'cart') {
      return {
        ...base,
        source: 'cart',
        step: 0,
        items: loadCartItems(),
      };
    }
    return base;
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  // 인증에 성공한 이메일. 코드/비밀번호와 마찬가지로 draft·storage에는 저장하지 않는다.
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const emailVerified = isEmailVerified(verifiedEmail, draft.buyer.email);
  const [quote, setQuote] = useState<OrderQuoteResponse | null>(null);
  const [quoteStatus, setQuoteStatus] = useState<
    'idle' | 'loading' | 'ready' | 'error'
  >('idle');
  const [quoteError, setQuoteError] = useState('');
  const [quoteRetryKey, setQuoteRetryKey] = useState(0);

  useEffect(() => {
    saveOrderDraft(draft);
  }, [draft]);

  useEffect(() => {
    if (draft.step !== 4) return;

    let active = true;
    const loadQuote = async () => {
      const payload = buildOrderQuotePayload(
        draft.items,
        draft.fulfillment.method,
      );
      if (!payload) {
        if (!active) return;
        setQuote(null);
        setQuoteStatus('error');
        setQuoteError('주문 상품 정보가 올바르지 않아요.');
        return;
      }

      setQuoteStatus('loading');
      setQuoteError('');
      try {
        const result = await ordersApi.quoteOrder(payload);
        if (!active) return;
        setQuote(result);
        setQuoteStatus('ready');
      } catch (error) {
        if (!active) return;
        setQuote(null);
        setQuoteStatus('error');
        setQuoteError(
          error instanceof Error
            ? error.message
            : '주문 금액을 확인하지 못했어요.',
        );
      }
    };
    void loadQuote();

    return () => {
      active = false;
    };
  }, [draft.step, draft.items, draft.fulfillment.method, quoteRetryKey]);

  const items = draft.items;
  const totalCount = getCartCount(items);
  const totalPrice = getCartTotal(items);
  const allRequiredAgreed =
    draft.agreements.privacy &&
    draft.agreements.noRefund &&
    draft.agreements.cancelRisk;

  const handleRemoveItem = (cartItemId: string) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.cartItemId !== cartItemId),
    }));
    if (draft.source === 'cart') {
      removeCartItem(cartItemId);
    }
  };

  const setStep = (step: OrderStep) => {
    setDraft((prev) => ({ ...prev, step }));
  };

  const goPrevStep = () => setStep(Math.max(0, draft.step - 1) as OrderStep);

  const validateStepTransition = (step: OrderStep): string | null => {
    if (step === 0) {
      if (items.length === 0) return '주문할 상품이 없어요.';
      return null;
    }
    if (step === 1) {
      if (!allRequiredAgreed) return '필수 동의 항목에 모두 체크해주세요.';
      return null;
    }
    if (step === 2) return validateBuyerStep(draft);
    if (step === 3) return validateFulfillmentStep(draft);
    return null;
  };

  const moveToStep = (targetStep: OrderStep) => {
    if (targetStep === draft.step) return;
    if (targetStep < draft.step) {
      setStep(targetStep);
      return;
    }

    for (let step = draft.step; step < targetStep; step += 1) {
      const message = validateStepTransition(step as OrderStep);
      if (message) {
        toast.error(message);
        return;
      }
    }

    if (targetStep === 4) setQuote(null);
    setStep(targetStep);
  };

  const goNextStep = () => {
    if (draft.step === 0) {
      if (items.length === 0) {
        toast.info('주문할 상품이 없어요.');
        return;
      }
      setStep(1);
      return;
    }

    if (draft.step === 1) {
      if (!allRequiredAgreed) {
        toast.error('필수 동의 항목에 모두 체크해주세요.');
        return;
      }
      setStep(2);
      return;
    }

    if (draft.step === 2) {
      const message = validateBuyerStep(draft);
      if (message) {
        toast.error(message);
        return;
      }
      setStep(3);
      return;
    }

    if (draft.step === 3) {
      const message = validateFulfillmentStep(draft);
      if (message) {
        toast.error(message);
        return;
      }
      setQuote(null);
      setStep(4);
    }
  };

  const updateAgreement = (key: keyof AgreementState, checked: boolean) => {
    setDraft((prev) => ({
      ...prev,
      agreements: {
        ...prev.agreements,
        [key]: checked,
      },
    }));
  };

  const updateBuyer = <K extends keyof BuyerForm>(
    key: K,
    value: BuyerForm[K],
  ) => {
    if (key === 'email') setVerifiedEmail(null);
    setDraft((prev) => ({
      ...prev,
      buyer: {
        ...prev.buyer,
        [key]: value,
      },
    }));
  };

  const updatePayment = <K extends keyof PaymentForm>(
    key: K,
    value: PaymentForm[K],
  ) => {
    setDraft((prev) => ({
      ...prev,
      payment: {
        ...prev.payment,
        [key]: value,
      },
    }));
  };

  const updateFulfillment = <K extends keyof FulfillmentForm>(
    key: K,
    value: FulfillmentForm[K],
  ) => {
    setDraft((prev) => ({
      ...prev,
      fulfillment: {
        ...prev.fulfillment,
        [key]: value,
      },
    }));
  };

  const openDeliveryPostcode = async () => {
    try {
      await loadDaumPostcodeScript();
    } catch {
      toast.error(
        '주소 검색 스크립트를 불러오지 못했어요. 잠시 후 다시 시도해주세요.',
      );
      return;
    }

    if (!window.daum) {
      toast.error(
        '주소 검색 스크립트를 불러오지 못했어요. 잠시 후 다시 시도해주세요.',
      );
      return;
    }

    const width = 500;
    const height = 600;
    const left = Math.max(0, (window.innerWidth - width) / 2 + window.screenX);
    const top = Math.max(0, (window.innerHeight - height) / 2 + window.screenY);

    new window.daum.Postcode({
      oncomplete: (data) => {
        updateFulfillment('postalCode', data.zonecode);
        updateFulfillment(
          'addressLine1',
          data.roadAddress || data.jibunAddress || '',
        );
      },
    }).open({ left, top });
  };

  const handleSubmit = async () => {
    const validationMessage = validateFinalStep(draft, emailVerified);
    if (validationMessage) {
      toast.error(validationMessage);
      return;
    }

    const payload = buildOrderCreatePayload(draft);
    const quotePayload = buildOrderQuotePayload(
      draft.items,
      draft.fulfillment.method,
    );

    if (!payload || !quotePayload) {
      toast.error('주문 상품 정보가 올바르지 않아 제출할 수 없어요.');
      return;
    }

    setIsSubmitting(true);
    try {
      const latestQuote = await ordersApi.quoteOrder(quotePayload);
      if (!isSameOrderQuote(quote, latestQuote)) {
        setQuote(latestQuote);
        setQuoteStatus('ready');
        toast.info(
          '상품 가격 또는 주문 금액이 갱신됐어요. 내용을 확인한 뒤 다시 제출해주세요.',
        );
        return;
      }
      const result = await ordersApi.createOrder(payload);
      trackGA4EcommerceEvent('order_submit', {
        items: toGA4ItemsFromQuote(latestQuote),
        value: latestQuote.finalAmount,
      });
      clearOrderDraft();
      if (draft.source === 'cart') {
        clearCartItems();
      }
      toast.success('주문이 접수되었어요. 입금 확인을 기다려주세요.');
      const nextPath = result.viewToken?.trim()
        ? `/order/complete?token=${encodeURIComponent(result.viewToken.trim())}`
        : '/order/complete';
      navigate(nextPath, {
        replace: true,
        state: {
          orderNo: result.orderNo,
          status: result.status,
          depositDeadline: result.depositDeadline,
          viewToken: result.viewToken,
          createdAt: result.createdAt,
          totalAmount: result.totalAmount,
          shippingFee: result.shippingFee,
          finalAmount: result.finalAmount,
          messageTitle: result.messageTitle,
          messageDescription: result.messageDescription,
          paymentInformation: result.paymentInformation,
          paymentTitle: result.paymentTitle,
          paymentDescription: result.paymentDescription,
          paymentInfo: result.paymentInfo,
        },
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : '주문 제출 중 오류가 발생했어요.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const isStudent = draft.buyer.buyerType === 'STUDENT';
  const isStaff = draft.buyer.buyerType === 'STAFF';
  const isDelivery = draft.fulfillment.method === 'DELIVERY';
  const campusLabel =
    draft.buyer.campus === 'SEOUL'
      ? '인문캠(서울)'
      : draft.buyer.campus === 'YONGIN'
        ? '자연캠(용인)'
        : '미선택';

  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <OrderStepHeader
        currentStep={draft.step}
        totalCount={totalCount}
        totalPrice={totalPrice}
        onStepClick={moveToStep}
      />

      <Reveal className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        {draft.step === 0 && (
          <OrderItemsStep
            items={items}
            totalPrice={totalPrice}
            onRemoveItem={handleRemoveItem}
          />
        )}

        {draft.step === 1 && (
          <OrderAgreementsStep
            agreements={draft.agreements}
            allRequiredAgreed={allRequiredAgreed}
            onAgreementChange={updateAgreement}
          />
        )}

        {draft.step === 2 && (
          <>
            <h2 className="font-heading text-xl text-slate-900">
              구매자 신분 및 정보 입력
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              신분에 따라 필요한 입력 항목이 달라집니다.
            </p>

            <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
              <p className="px-1 text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                Buyer Type
              </p>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {[
                  {
                    value: 'STUDENT',
                    label: '재학생',
                    description: '학과/학번 정보까지 입력',
                  },
                  {
                    value: 'STAFF',
                    label: '교직원',
                    description: '소속 부서 정보를 입력',
                  },
                  {
                    value: 'EXTERNAL',
                    label: '외부인',
                    description: '기본 인적 사항 입력',
                  },
                ].map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() =>
                      updateBuyer('buyerType', item.value as BuyerType)
                    }
                    className={[
                      'rounded-2xl border-2 bg-white px-4 py-3 text-left shadow-sm transition',
                      draft.buyer.buyerType === item.value
                        ? 'border-primary/40 ring-2 ring-primary/15'
                        : 'border-slate-200 hover:border-slate-300',
                    ].join(' ')}
                  >
                    <p className="text-sm font-bold text-slate-900">
                      {item.label}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {item.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {(isStudent || isStaff) && (
                <div className="sm:col-span-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-700">
                      소속 캠퍼스 <span className="text-rose-500">*</span>
                    </p>
                    <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                      {campusLabel}
                    </span>
                  </div>

                  <div className="relative mt-2">
                    <select
                      value={draft.buyer.campus}
                      onChange={(event) =>
                        updateBuyer(
                          'campus',
                          event.target.value as BuyerForm['campus'],
                        )
                      }
                      className={SELECT_CLASS}
                    >
                      <option value="SEOUL">인문캠(서울)</option>
                      <option value="YONGIN">자연캠(용인)</option>
                    </select>
                    <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-slate-400">
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 20 20"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M5 7.5L10 12.5L15 7.5"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    소속 기준 캠퍼스를 한 곳 선택해주세요.
                  </p>
                </div>
              )}

              <label className="text-sm font-semibold text-slate-700">
                이름 <span className="text-rose-500">*</span>
                <input
                  value={draft.buyer.name}
                  onChange={(event) => updateBuyer('name', event.target.value)}
                  className={INPUT_CLASS}
                  placeholder="이름 입력"
                />
              </label>

              {(isStudent || isStaff) && (
                <label className="text-sm font-semibold text-slate-700">
                  {isStudent ? '소속 학과' : '소속 부서'}{' '}
                  <span className="text-rose-500">*</span>
                  <input
                    value={draft.buyer.departmentOrMajor}
                    onChange={(event) =>
                      updateBuyer('departmentOrMajor', event.target.value)
                    }
                    className={INPUT_CLASS}
                    placeholder={
                      isStudent ? '예) 컴퓨터공학과' : '예) 학생지원팀'
                    }
                  />
                </label>
              )}

              {isStudent && (
                <label className="text-sm font-semibold text-slate-700">
                  학번 <span className="text-rose-500">*</span>
                  <input
                    value={draft.buyer.studentNo}
                    onChange={(event) =>
                      updateBuyer('studentNo', event.target.value)
                    }
                    className={INPUT_CLASS}
                    placeholder="예) 60123456"
                  />
                </label>
              )}

              <label className="text-sm font-semibold text-slate-700">
                휴대폰 번호 <span className="text-rose-500">*</span>
                <input
                  value={draft.buyer.phone}
                  onChange={(event) => updateBuyer('phone', event.target.value)}
                  className={INPUT_CLASS}
                  placeholder="예) 010-1234-5678"
                />
              </label>

              <label className="text-sm font-semibold text-slate-700">
                환불 은행 <span className="text-rose-500">*</span>
                <input
                  value={draft.buyer.refundBank}
                  onChange={(event) =>
                    updateBuyer('refundBank', event.target.value)
                  }
                  className={INPUT_CLASS}
                  placeholder="예) 국민은행"
                />
              </label>

              <label className="text-sm font-semibold text-slate-700">
                환불 계좌 <span className="text-rose-500">*</span>
                <input
                  value={draft.buyer.refundAccount}
                  onChange={(event) =>
                    updateBuyer('refundAccount', event.target.value)
                  }
                  className={INPUT_CLASS}
                  placeholder="예) 123456-78-901234"
                />
              </label>

              <label className="text-sm font-semibold text-slate-700">
                알게 된 경로 <span className="text-rose-500">*</span>
                <input
                  value={draft.buyer.referralSource}
                  onChange={(event) =>
                    updateBuyer('referralSource', event.target.value)
                  }
                  className={INPUT_CLASS}
                  placeholder="예) instagram"
                />
              </label>

              <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
                입금자명 <span className="text-rose-500">*</span>
                <input
                  value={draft.payment.depositorName}
                  onChange={(event) =>
                    updatePayment('depositorName', event.target.value)
                  }
                  className={INPUT_CLASS}
                  placeholder="예) 홍길동"
                />
              </label>
            </div>
          </>
        )}

        {draft.step === 3 && (
          <>
            <h2 className="font-heading text-xl text-slate-900">
              수령 방식 선택
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              현장 수령 또는 택배 배송을 선택해주세요.
            </p>

            <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                {
                  value: 'PICKUP',
                  label: '현장 수령',
                  description: '캠퍼스 지정 장소에서 직접 수령',
                },
                {
                  value: 'DELIVERY',
                  label: '택배 배송',
                  description: '입력한 주소로 택배 배송',
                },
              ].map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() =>
                    updateFulfillment('method', item.value as FulfillmentMethod)
                  }
                  className={[
                    'rounded-2xl border-2 px-4 py-3 text-left transition',
                    draft.fulfillment.method === item.value
                      ? 'border-primary/40 bg-primary/5'
                      : 'border-slate-200 hover:border-slate-300',
                  ].join(' ')}
                >
                  <p className="text-sm font-bold text-slate-900">
                    {item.label}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {item.description}
                  </p>
                </button>
              ))}
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-slate-700">
                수령자 성함 <span className="text-rose-500">*</span>
                <input
                  value={draft.fulfillment.receiverName}
                  onChange={(event) =>
                    updateFulfillment('receiverName', event.target.value)
                  }
                  className={INPUT_CLASS}
                  placeholder="수령자 이름"
                />
              </label>
              <label className="text-sm font-semibold text-slate-700">
                수령자 휴대폰 번호 <span className="text-rose-500">*</span>
                <input
                  value={draft.fulfillment.receiverPhone}
                  onChange={(event) =>
                    updateFulfillment('receiverPhone', event.target.value)
                  }
                  className={INPUT_CLASS}
                  placeholder="예) 010-1234-5678"
                />
              </label>
            </div>

            {isDelivery && (
              <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-bold text-slate-900">
                  배송지 정보
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="text-sm font-semibold text-slate-700">
                    우편번호 <span className="text-rose-500">*</span>
                    <input
                      value={draft.fulfillment.postalCode}
                      onChange={(event) =>
                        updateFulfillment('postalCode', event.target.value)
                      }
                      className={INPUT_CLASS}
                      placeholder="예) 04524"
                    />
                  </label>
                  <div className="sm:pt-6">
                    <button
                      type="button"
                      onClick={openDeliveryPostcode}
                      className="inline-flex h-12 items-center justify-center rounded-2xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-white"
                    >
                      주소 검색
                    </button>
                  </div>
                  <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
                    기본 주소 <span className="text-rose-500">*</span>
                    <input
                      value={draft.fulfillment.addressLine1}
                      onChange={(event) =>
                        updateFulfillment('addressLine1', event.target.value)
                      }
                      className={INPUT_CLASS}
                      placeholder="예) 서울시 중구 세종대로 110"
                    />
                  </label>
                  <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
                    상세 주소
                    <input
                      value={draft.fulfillment.addressLine2}
                      onChange={(event) =>
                        updateFulfillment('addressLine2', event.target.value)
                      }
                      className={INPUT_CLASS}
                      placeholder="예) 101동 1001호"
                    />
                  </label>
                  <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
                    배송 메모
                    <textarea
                      value={draft.fulfillment.deliveryMemo}
                      onChange={(event) =>
                        updateFulfillment('deliveryMemo', event.target.value)
                      }
                      className={TEXTAREA_CLASS}
                      rows={3}
                      placeholder="예) 부재 시 문 앞에 놓아주세요"
                    />
                  </label>
                </div>
              </div>
            )}

            <label className="mt-6 flex items-start gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={draft.fulfillment.infoConfirmed}
                onChange={(event) =>
                  updateFulfillment('infoConfirmed', event.target.checked)
                }
                className="mt-1 h-4 w-4 rounded border-slate-300 text-primary"
              />
              입력한 수령자/배송 정보가 정확함을 다시 확인했습니다.
            </label>
          </>
        )}

        {draft.step === 4 && (
          <>
            <h2 className="font-heading text-xl text-slate-900">
              최종 확인 및 제출
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              입력한 정보를 최종 확인한 뒤 구매 제출을 진행해주세요.
            </p>

            <div className="mt-6 space-y-4">
              <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-bold text-slate-900">
                  주문 안내 이메일
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  주문 접수 및 운영 안내를 받을 이메일을 입력해주세요.
                </p>
                <div className="mt-3">
                  <label className="block text-sm font-semibold text-slate-700">
                    이메일 <span className="text-rose-500">*</span>
                    <input
                      type="email"
                      value={draft.buyer.email}
                      onChange={(event) => updateBuyer('email', event.target.value)}
                      className={INPUT_CLASS}
                      placeholder="주문 안내를 받을 이메일"
                    />
                  </label>
                  {draft.buyer.email.trim() !== '' && (
                    <OrderEmailVerification
                      key={draft.buyer.email.trim().toLowerCase()}
                      email={draft.buyer.email}
                      verified={emailVerified}
                      onVerified={setVerifiedEmail}
                    />
                  )}
                </div>
              </section>

              <section className="rounded-3xl border border-slate-200 bg-linear-to-b from-white to-slate-50/60 p-5">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-slate-900">
                    주문 상품 및 결제 예정 금액
                  </h3>
                  {quoteStatus === 'ready' && (
                    <span className="text-xs font-semibold text-emerald-700">
                      서버 검증 완료
                    </span>
                  )}
                </div>

                {quoteStatus === 'loading' && (
                  <p className="mt-3 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-600">
                    현재 가격과 재고, 배송비를 확인하고 있어요.
                  </p>
                )}

                {quoteStatus === 'error' && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-3">
                    <p className="text-sm font-medium text-rose-700">
                      {quoteError}
                    </p>
                    <button
                      type="button"
                      onClick={() => setQuoteRetryKey((value) => value + 1)}
                      className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                    >
                      다시 확인
                    </button>
                  </div>
                )}

                {quote && quoteStatus === 'ready' && (
                  <div className="mt-3 space-y-2">
                    {quote.items.map((item) => {
                      const optionNames = item.optionNames ?? [];

                      return (
                        <div
                          key={`${item.projectId}-${item.projectItemId}-${optionNames.join('-')}`}
                          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                        >
                          <span className="text-slate-700">
                            <span className="block">{item.itemName} x {item.quantity}</span>
                            {optionNames.length > 0 && (
                              <span className="mt-0.5 block text-xs text-slate-500">
                                {optionNames.join(' · ')}
                              </span>
                            )}
                          </span>
                          <span className="font-semibold text-slate-900">
                            {formatMoney(item.lineAmount)}원
                          </span>
                        </div>
                      );
                    })}
                    <dl className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm">
                      <div className="flex justify-between text-slate-600">
                        <dt>상품 합계</dt>
                        <dd>{formatMoney(quote.totalAmount)}원</dd>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <dt>배송비</dt>
                        <dd>{formatMoney(quote.shippingFee)}원</dd>
                      </div>
                      <div className="flex justify-between text-base font-bold text-slate-900">
                        <dt>최종 금액</dt>
                        <dd>{formatMoney(quote.finalAmount)}원</dd>
                      </div>
                    </dl>
                  </div>
                )}
              </section>

              <section className="rounded-3xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
                <h3 className="text-sm font-bold text-slate-900">
                  구매자 정보
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    구매자 구분: {BUYER_TYPE_LABELS[draft.buyer.buyerType]}
                  </div>
                  {(isStudent || isStaff) && (
                    <div className="rounded-xl bg-slate-50 px-3 py-2">
                      캠퍼스: {CAMPUS_LABELS[draft.buyer.campus]}
                    </div>
                  )}
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    이름: {draft.buyer.name || '-'}
                  </div>
                  {(isStudent || isStaff) && (
                    <div className="rounded-xl bg-slate-50 px-3 py-2">
                      {isStudent ? '소속 학과' : '소속 부서'}:{' '}
                      {draft.buyer.departmentOrMajor || '-'}
                    </div>
                  )}
                  {isStudent && (
                    <div className="rounded-xl bg-slate-50 px-3 py-2">
                      학번: {draft.buyer.studentNo || '-'}
                    </div>
                  )}
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    휴대폰 번호: {draft.buyer.phone || '-'}
                  </div>
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    환불 은행: {draft.buyer.refundBank || '-'}
                  </div>
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    환불 계좌: {draft.buyer.refundAccount || '-'}
                  </div>
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    알게 된 경로: {draft.buyer.referralSource || '-'}
                  </div>
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    이메일: {draft.buyer.email || '-'}
                  </div>
                </div>
              </section>

              <section className="rounded-3xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
                <h3 className="text-sm font-bold text-slate-900">입금 정보</h3>
                <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2">
                  입금자명: {draft.payment.depositorName || '-'}
                </div>
              </section>

              <section className="rounded-3xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
                <h3 className="text-sm font-bold text-slate-900">수령 정보</h3>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    수령 방식:{' '}
                    {FULFILLMENT_METHOD_LABELS[draft.fulfillment.method]}
                  </div>
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    수령자 성함: {draft.fulfillment.receiverName || '-'}
                  </div>
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    수령자 휴대폰 번호: {draft.fulfillment.receiverPhone || '-'}
                  </div>
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    정보 정확성 확인:{' '}
                    {draft.fulfillment.infoConfirmed ? '확인 완료' : '미확인'}
                  </div>
                  {isDelivery && (
                    <>
                      <div className="rounded-xl bg-slate-50 px-3 py-2">
                        우편번호: {draft.fulfillment.postalCode || '-'}
                      </div>
                      <div className="rounded-xl bg-slate-50 px-3 py-2">
                        기본 주소: {draft.fulfillment.addressLine1 || '-'}
                      </div>
                      <div className="rounded-xl bg-slate-50 px-3 py-2 sm:col-span-2">
                        상세 주소: {draft.fulfillment.addressLine2 || '-'}
                      </div>
                      <div className="rounded-xl bg-slate-50 px-3 py-2 sm:col-span-2">
                        배송 메모: {draft.fulfillment.deliveryMemo || '-'}
                      </div>
                    </>
                  )}
                </div>
              </section>
            </div>
          </>
        )}

        <OrderStepActions
          step={draft.step}
          isSubmitting={isSubmitting}
          isSubmitDisabled={
            quoteStatus !== 'ready' || quote === null || !emailVerified
          }
          onPrev={goPrevStep}
          onNext={goNextStep}
          onSubmit={() => void handleSubmit()}
        />
      </Reveal>
    </div>
  );
}
