import { useEffect, useState, type RefObject } from 'react';

const WIDE_SCREEN = '(min-width: 1024px)';
const MIN_HEIGHT = 480;
const BOTTOM_GAP = 24;

/**
 * 넓은 화면에서 요소가 화면 아래 끝까지 정확히 차도록 높이(px)를 돌려준다.
 * 안쪽에서만 스크롤되는 패널을 만들 때 쓴다. 좁은 화면에서는 undefined라
 * 높이를 고정하지 않고 페이지 전체가 스크롤된다.
 */
export function useFillViewportHeight(ref: RefObject<HTMLElement | null>) {
  const [height, setHeight] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(WIDE_SCREEN);

    const update = () => {
      const element = ref.current;
      if (!element || !media.matches) {
        setHeight(undefined);
        return;
      }
      const top = element.getBoundingClientRect().top + window.scrollY;
      setHeight(Math.max(MIN_HEIGHT, Math.floor(window.innerHeight - top - BOTTOM_GAP)));
    };

    const frame = window.requestAnimationFrame(update);
    window.addEventListener('resize', update);
    // 위쪽 내용(관리자 메뉴 줄바꿈 등)의 높이가 바뀌면 시작 위치가 달라진다.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    if (observer && ref.current?.parentElement) observer.observe(ref.current.parentElement);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [ref]);

  return height;
}
