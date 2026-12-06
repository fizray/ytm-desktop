import type { MouseEvent } from "react";
import { Copy, Minus, Square, X } from "lucide-react";
import { startWindowDrag } from "../windowChrome";

export type TitlebarProps = {
  language: string;
  maximized: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
};

export function Titlebar({
  language,
  maximized,
  onMinimize,
  onToggleMaximize,
  onClose,
}: TitlebarProps) {
  const en = language === "en";

  function isControlEvent(target: EventTarget | null) {
    return target instanceof Element && Boolean(target.closest(".titlebar-controls"));
  }

  function handleMouseDown(event: MouseEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.detail > 1 || isControlEvent(event.target)) {
      return;
    }
    startWindowDrag();
  }

  function handleDoubleClick(event: MouseEvent<HTMLDivElement>) {
    if (isControlEvent(event.target)) return;
    onToggleMaximize();
  }

  return (
    <div
      className="window-titlebar"
      data-window-drag="true"
      onMouseDown={handleMouseDown}
      onDoubleClick={handleDoubleClick}
    >
      <div className="titlebar-brand">
        <span className="titlebar-dot" aria-hidden="true" />
        <span className="titlebar-label">ytmd</span>
      </div>

      <div className="titlebar-spacer" aria-hidden="true" />

      <div className="titlebar-controls">
        <button
          type="button"
          className="titlebar-btn"
          aria-label={en ? "Minimize window" : "Perkecil jendela"}
          onClick={onMinimize}
        >
          <Minus size={14} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="titlebar-btn"
          aria-label={
            maximized
              ? en
                ? "Restore window"
                : "Pulihkan jendela"
              : en
                ? "Maximize window"
                : "Perbesar jendela"
          }
          onClick={onToggleMaximize}
        >
          {maximized ? (
            <Copy size={12} strokeWidth={1.75} />
          ) : (
            <Square size={12} strokeWidth={1.75} />
          )}
        </button>

        <button
          type="button"
          className="titlebar-btn titlebar-btn--close"
          aria-label={en ? "Close window" : "Tutup jendela"}
          onClick={onClose}
        >
          <X size={14} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
