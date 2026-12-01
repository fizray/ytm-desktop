import React, { useId } from "react";

export type SwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  "aria-label"?: string;
  disabled?: boolean;
  size?: "sm" | "md";
  className?: string;
};

export function Switch({
  checked,
  onChange,
  label,
  description,
  "aria-label": ariaLabel,
  disabled = false,
  size = "md",
  className = "",
}: SwitchProps) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={`ui-switch ui-switch--${size} ${disabled ? "is-disabled" : ""} ${className}`.trim()}
    >
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        aria-label={!label ? ariaLabel : undefined}
        className="ui-switch-native"
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span className={`ui-switch-track ${checked ? "is-checked" : ""}`.trim()} aria-hidden="true">
        <span className="ui-switch-thumb" />
      </span>
      {(label || description) && (
        <span className="ui-switch-copy">
          {label && <span className="ui-switch-label">{label}</span>}
          {description && <span className="ui-switch-desc">{description}</span>}
        </span>
      )}
    </label>
  );
}
