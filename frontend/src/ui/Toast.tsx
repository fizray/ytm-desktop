import { useSyncExternalStore } from "react";
import { X } from "lucide-react";

export type ToastTone = "neutral" | "success" | "warning" | "danger";

export type ToastItem = {
  id: number;
  title?: string;
  message: string;
  tone: ToastTone;
};

let nextToastId = 1;
let items: ToastItem[] = [];
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export const toast = {
  show(input: {
    title?: string;
    message: string;
    tone?: ToastTone;
    autoClose?: number;
  }): number {
    const id = nextToastId++;
    const item: ToastItem = {
      id,
      title: input.title,
      message: input.message,
      tone: input.tone ?? "neutral",
    };
    items = [...items.slice(-2), item];
    emit();
    const duration = input.autoClose ?? 3800;
    if (duration > 0) {
      window.setTimeout(() => toast.dismiss(id), duration);
    }
    return id;
  },
  dismiss(id: number): void {
    const next = items.filter((item) => item.id !== id);
    if (next.length === items.length) return;
    items = next;
    emit();
  },
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return items;
}

export function ToastViewport() {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  if (!current.length) return null;
  return (
    <div className="ui-toast-viewport" aria-live="polite" aria-atomic="false">
      {current.map((item) => (
        <div key={item.id} className={`ui-toast ui-toast--${item.tone}`} role="status">
          <div className="ui-toast-copy">
            {item.title && <strong className="ui-toast-title">{item.title}</strong>}
            <span className="ui-toast-msg">{item.message}</span>
          </div>
          <button
            type="button"
            className="ui-toast-close"
            aria-label="Dismiss notification"
            onClick={() => toast.dismiss(item.id)}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
