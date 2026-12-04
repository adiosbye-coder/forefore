import { useRef, useState } from 'react';

/** 500ms long-press / tap 구분 훅 */
export function useLongPress(onLong: () => void, onTap: () => void, ms = 500) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const [pressing, setPressing] = useState(false);

  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setPressing(false);
  };
  return {
    pressing,
    handlers: {
      onPointerDown: () => {
        fired.current = false;
        setPressing(true);
        timer.current = window.setTimeout(() => {
          fired.current = true;
          timer.current = null;
          setPressing(false);
          navigator.vibrate?.(30);
          onLong();
        }, ms);
      },
      onPointerUp: () => {
        const pending = timer.current !== null;
        clear();
        if (pending && !fired.current) onTap();
      },
      onPointerLeave: clear,
      onPointerCancel: clear,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    },
  };
}
