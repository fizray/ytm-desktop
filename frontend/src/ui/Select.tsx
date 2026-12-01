import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, X } from "lucide-react";

export type SelectOption = {
  value: string;
  label: string;
};

export type SelectProps = {
  label?: string;
  description?: string;
  "aria-label"?: string;
  placeholder?: string;
  value: string | null;
  data: SelectOption[];
  onChange: (value: string | null) => void;
  disabled?: boolean;
  clearable?: boolean;
  allowDeselect?: boolean;
  className?: string;
  style?: React.CSSProperties;
};

export function Select({
  label,
  description,
  "aria-label": ariaLabel,
  placeholder,
  value,
  data,
  onChange,
  disabled = false,
  clearable = false,
  className = "",
  style,
}: SelectProps) {
  const id = useId();
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 200,
  });

  const selected = data.find((option) => option.value === value) ?? null;

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const dropdownHeight = dropdownRef.current?.offsetHeight || 220;
      let top = rect.bottom + 4;
      if (top + dropdownHeight > window.innerHeight - 8 && rect.top - dropdownHeight - 4 > 8) {
        top = rect.top - dropdownHeight - 4;
      }
      setCoords({
        top,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
        width: rect.width,
      });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        inputRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div className={`ui-field ${className}`.trim()} style={style}>
      {label && (
        <label htmlFor={id} className="ui-field-label">
          {label}
        </label>
      )}
      {description && <p className="ui-field-desc">{description}</p>}
      <div ref={triggerRef} className="ui-select-wrap">
        <input
          ref={inputRef}
          id={id}
          type="text"
          readOnly
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="none"
          aria-label={!label ? ariaLabel : undefined}
          placeholder={placeholder}
          value={selected ? selected.label : ""}
          disabled={disabled}
          className="ui-input ui-select-input"
          onClick={() => {
            if (!disabled) setOpen((prev) => !prev);
          }}
          onKeyDown={(event) => {
            if (disabled) return;
            if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
            }
          }}
        />
        <div className="ui-select-right">
          {clearable && value && !disabled && (
            <button
              type="button"
              className="ui-select-clear"
              aria-label="Clear selection"
              onClick={(event) => {
                event.stopPropagation();
                onChange(null);
                setOpen(false);
              }}
            >
              <X size={13} />
            </button>
          )}
          <ChevronDown size={15} className="ui-select-chevron" aria-hidden="true" />
        </div>
      </div>
      {open &&
        createPortal(
          <div
            ref={dropdownRef}
            id={listboxId}
            role="listbox"
            className="ui-select-dropdown"
            style={{
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              minWidth: `${coords.width}px`,
            }}
          >
            {data.map((option) => {
              const isSelected = option.value === value;
              return (
                <div
                  key={option.value}
                  role="option"
                  aria-selected={isSelected}
                  className={`ui-select-option ${isSelected ? "is-selected" : ""}`.trim()}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    onChange(option.value);
                    setOpen(false);
                    inputRef.current?.focus();
                  }}
                >
                  {option.label}
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
