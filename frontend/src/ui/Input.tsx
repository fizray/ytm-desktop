import React, { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export type TextInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> & {
  label?: string;
  description?: string;
  leftSection?: React.ReactNode;
  rightSection?: React.ReactNode;
  wrapperClassName?: string;
};

export const TextInput = React.forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  {
    label,
    description,
    leftSection,
    rightSection,
    wrapperClassName = "",
    className = "",
    id: providedId,
    ...props
  },
  ref,
) {
  const autoId = useId();
  const id = providedId ?? autoId;
  return (
    <div className={`ui-field ${wrapperClassName}`.trim()}>
      {label && (
        <label htmlFor={id} className="ui-field-label">
          {label}
        </label>
      )}
      {description && <p className="ui-field-desc">{description}</p>}
      <div className="ui-input-wrap">
        {leftSection && <span className="ui-input-left">{leftSection}</span>}
        <input
          ref={ref}
          id={id}
          className={`ui-input ${leftSection ? "has-left" : ""} ${rightSection ? "has-right" : ""} ${className}`.trim()}
          {...props}
        />
        {rightSection && <span className="ui-input-right">{rightSection}</span>}
      </div>
    </div>
  );
});

export function PasswordInput(props: Omit<TextInputProps, "type" | "rightSection">) {
  const [visible, setVisible] = useState(false);
  return (
    <TextInput
      {...props}
      type={visible ? "text" : "password"}
      rightSection={
        <button
          type="button"
          className="ui-input-eye"
          aria-label={visible ? "Hide secret" : "Show secret"}
          onClick={() => setVisible((prev) => !prev)}
        >
          {visible ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      }
    />
  );
}

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  description?: string;
  wrapperClassName?: string;
};

export function Textarea({
  label,
  description,
  wrapperClassName = "",
  className = "",
  id: providedId,
  ...props
}: TextareaProps) {
  const autoId = useId();
  const id = providedId ?? autoId;
  return (
    <div className={`ui-field ${wrapperClassName}`.trim()}>
      {label && (
        <label htmlFor={id} className="ui-field-label">
          {label}
        </label>
      )}
      {description && <p className="ui-field-desc">{description}</p>}
      <textarea id={id} className={`ui-input ui-textarea ${className}`.trim()} {...props} />
    </div>
  );
}

export type CheckboxProps = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
};

export function Checkbox({
  label,
  checked,
  onChange,
  disabled = false,
  className = "",
}: CheckboxProps) {
  const id = useId();
  return (
    <label htmlFor={id} className={`ui-checkbox ${disabled ? "is-disabled" : ""} ${className}`.trim()}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

export type SegmentedControlProps = {
  value: string;
  onChange: (value: string) => void;
  data: Array<{ value: string; label: string }>;
  className?: string;
  name?: string;
};

export function SegmentedControl({
  value,
  onChange,
  data,
  className = "",
  name,
}: SegmentedControlProps) {
  const autoName = useId();
  const groupName = name ?? autoName;
  return (
    <div className={`ui-segmented ${className}`.trim()} role="radiogroup">
      {data.map((option) => {
        const active = option.value === value;
        return (
          <label
            key={option.value}
            className={`ui-segmented-item ${active ? "is-active" : ""}`.trim()}
          >
            <input
              type="radio"
              name={groupName}
              value={option.value}
              checked={active}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        );
      })}
    </div>
  );
}

export function Badge({
  tone = "neutral",
  className = "",
  children,
}: {
  tone?: "neutral" | "accent" | "success" | "warning" | "danger";
  className?: string;
  children: React.ReactNode;
}) {
  return <span className={`ui-badge ui-badge--${tone} ${className}`.trim()}>{children}</span>;
}

export function Alert({
  tone = "neutral",
  title,
  icon,
  role,
  className = "",
  children,
}: {
  tone?: "neutral" | "warning" | "danger" | "success";
  title?: string;
  icon?: React.ReactNode;
  role?: "alert" | "status";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`ui-alert ui-alert--${tone} ${className}`.trim()} role={role}>
      {icon && <span className="ui-alert-icon">{icon}</span>}
      <div className="ui-alert-content">
        {title && <strong className="ui-alert-title">{title}</strong>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  return (
    <span
      className="ui-spinner"
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  );
}

export function Tooltip({
  label,
  children,
}: {
  label: string;
  children: React.ReactElement;
}) {
  return (
    <span className="ui-tooltip-wrap" title={label}>
      {children}
    </span>
  );
}
