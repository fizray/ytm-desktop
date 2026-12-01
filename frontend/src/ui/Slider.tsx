import React, { useRef, useState } from "react";

export type SliderProps = {
  min?: number;
  max?: number;
  step?: number;
  value: number;
  onChange?: (value: number) => void;
  onChangeEnd?: (value: number) => void;
  disabled?: boolean;
  "aria-label"?: string;
  label?: (value: number) => string;
  className?: string;
};

function clamp(value: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, value));
  if (step <= 0) return clamped;
  const snapped = Math.round((clamped - min) / step) * step + min;
  return Number(Math.min(max, Math.max(min, snapped)).toFixed(4));
}

export function Slider({
  min = 0,
  max = 100,
  step = 1,
  value,
  onChange,
  onChangeEnd,
  disabled = false,
  "aria-label": ariaLabel,
  label,
  className = "",
}: SliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const safeMax = max > min ? max : min + 1;
  const clampedValue = Math.min(safeMax, Math.max(min, Number.isFinite(value) ? value : min));
  const percent = ((clampedValue - min) / (safeMax - min)) * 100;

  function valueFromClientX(clientX: number): number {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return clampedValue;
    const ratio = (clientX - rect.left) / rect.width;
    return clamp(min + ratio * (safeMax - min), min, safeMax, step);
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    event.preventDefault();
    const target = event.currentTarget;
    target.setPointerCapture?.(event.pointerId);
    setDragging(true);
    let current = valueFromClientX(event.clientX);
    onChange?.(current);

    const onMove = (moveEvent: PointerEvent) => {
      current = valueFromClientX(moveEvent.clientX);
      onChange?.(current);
    };
    const onUp = (upEvent: PointerEvent) => {
      current = valueFromClientX(upEvent.clientX);
      setDragging(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      onChange?.(current);
      onChangeEnd?.(current);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const largeStep = Math.max(step * 5, (safeMax - min) / 10);
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") next = clampedValue + step;
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = clampedValue - step;
    else if (event.key === "PageUp") next = clampedValue + largeStep;
    else if (event.key === "PageDown") next = clampedValue - largeStep;
    else if (event.key === "Home") next = min;
    else if (event.key === "End") next = safeMax;

    if (next !== null) {
      event.preventDefault();
      const finalValue = clamp(next, min, safeMax, step);
      onChange?.(finalValue);
      onChangeEnd?.(finalValue);
    }
  }

  return (
    <div
      className={`ui-slider ${disabled ? "is-disabled" : ""} ${dragging ? "is-dragging" : ""} ${className}`.trim()}
      onPointerDown={handlePointerDown}
    >
      <div ref={trackRef} className="ui-slider-track">
        <div className="ui-slider-bar" style={{ width: `${percent}%` }} />
        <div
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={ariaLabel}
          aria-valuemin={min}
          aria-valuemax={safeMax}
          aria-valuenow={clampedValue}
          aria-valuetext={label ? label(clampedValue) : undefined}
          aria-disabled={disabled || undefined}
          className="ui-slider-thumb"
          style={{ left: `${percent}%` }}
          onKeyDown={handleKeyDown}
        />
      </div>
    </div>
  );
}
