import { useEffect } from 'react';
import { useGameStore, type Toast } from '../store/useGameStore';

const ICON = { success: '✓', error: '✕', info: 'i', warn: '!' } as const;

function ToastItem({ t }: { t: Toast }) {
  const dismiss = useGameStore((s) => s.dismissToast);
  useEffect(() => {
    const id = window.setTimeout(() => dismiss(t.id), 2800);
    return () => window.clearTimeout(id);
  }, [t.id, dismiss]);
  return (
    <div className={`toast toast-${t.variant}`} onClick={() => dismiss(t.id)}>
      <span className="toast-icon">{ICON[t.variant]}</span>
      <div className="toast-body">
        <div className="toast-title">{t.title}</div>
        {t.lines && t.lines.length > 0 && (
          <div className="toast-receipt">
            {t.lines.map((l, i) => <div key={i}>{l}</div>)}
          </div>
        )}
      </div>
    </div>
  );
}

/** 하단 영수증 토스트 (success / error / info / warn) */
export function MToast() {
  const toasts = useGameStore((s) => s.toasts);
  return (
    <div className="toast-stack">
      {toasts.map((t) => <ToastItem key={t.id} t={t} />)}
    </div>
  );
}
