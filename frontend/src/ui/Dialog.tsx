import React, { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  title?: string;
  size?: "sm" | "md" | "lg" | "xl";
  closeOnEscape?: boolean;
  closeOnClickOutside?: boolean;
  withCloseButton?: boolean;
  className?: string;
  children: React.ReactNode;
};

export function Dialog({
  open,
  onClose,
  title,
  size = "md",
  closeOnEscape = true,
  closeOnClickOutside = true,
  withCloseButton = true,
  className = "",
  children,
}: DialogProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && closeOnEscape) {
        event.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [open, closeOnEscape]);

  if (!open) return null;

  return createPortal(
    <div
      className="ui-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && closeOnClickOutside) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={`ui-dialog ui-dialog--${size} ${className}`.trim()}
      >
        {(title || withCloseButton) && (
          <div className="ui-dialog-header">
            {title ? (
              <h2 id={titleId} className="ui-dialog-title">
                {title}
              </h2>
            ) : (
              <span />
            )}
            {withCloseButton && (
              <button
                type="button"
                className="ui-icon-btn ui-icon-btn--subtle ui-icon-btn--sm"
                aria-label="Close"
                onClick={onClose}
              >
                <X size={17} />
              </button>
            )}
          </div>
        )}
        <div className="ui-dialog-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
