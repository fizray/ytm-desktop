import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type MenuContextValue = {
  close: () => void;
};

const MenuContext = createContext<MenuContextValue>({ close: () => {} });

export type MenuProps = {
  trigger: (props: {
    ref: React.RefObject<HTMLButtonElement | null>;
    open: boolean;
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
    "aria-haspopup": "menu";
    "aria-expanded": boolean;
  }) => React.ReactNode;
  children: React.ReactNode;
  align?: "start" | "end";
};

export function Menu({ trigger, children, align = "end" }: MenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const menuWidth = menuRef.current?.offsetWidth || 216;
      const menuHeight = menuRef.current?.offsetHeight || 220;
      let left = align === "end" ? rect.right - menuWidth : rect.left;
      left = Math.max(8, Math.min(left, window.innerWidth - menuWidth - 8));
      let top = rect.bottom + 6;
      if (top + menuHeight > window.innerHeight - 8 && rect.top - menuHeight - 6 > 8) {
        top = rect.top - menuHeight - 6;
      }
      setCoords({ top, left });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        menuRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      {trigger({
        ref: triggerRef,
        open,
        onClick: (event) => {
          event.stopPropagation();
          setOpen((previous) => !previous);
        },
        "aria-haspopup": "menu",
        "aria-expanded": open,
      })}
      {open &&
        createPortal(
          <MenuContext.Provider value={{ close: () => setOpen(false) }}>
            <div
              ref={menuRef}
              role="menu"
              className="ui-menu"
              style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
            >
              {children}
            </div>
          </MenuContext.Provider>,
          document.body,
        )}
    </>
  );
}

export type MenuItemProps = {
  children: React.ReactNode;
  leftSection?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  title?: string;
  onClick?: () => void;
};

export function MenuItem({
  children,
  leftSection,
  danger,
  disabled,
  title,
  onClick,
}: MenuItemProps) {
  const { close } = useContext(MenuContext);
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      title={title}
      className={`ui-menu-item ${danger ? "is-danger" : ""}`.trim()}
      onClick={(event) => {
        event.stopPropagation();
        if (disabled) return;
        close();
        onClick?.();
      }}
    >
      {leftSection && <span className="ui-menu-icon">{leftSection}</span>}
      <span className="ui-menu-label">{children}</span>
    </button>
  );
}

export function MenuDivider() {
  return <hr className="ui-menu-divider" role="separator" />;
}
