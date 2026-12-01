import React from "react";
import { Spinner } from "./Input";

export type ButtonVariant = "primary" | "default" | "subtle" | "danger" | "accent" | "light";
export type ButtonSize = "xs" | "sm" | "md" | "lg";

export type ButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "color"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftSection?: React.ReactNode;
  rightSection?: React.ReactNode;
  active?: boolean;
  fullWidth?: boolean;
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "default",
    size = "sm",
    loading = false,
    leftSection,
    rightSection,
    active,
    fullWidth,
    className = "",
    disabled,
    type = "button",
    children,
    ...props
  },
  ref,
) {
  const classes = [
    "ui-btn",
    `ui-btn--${variant}`,
    `ui-btn--${size}`,
    active ? "is-active" : "",
    fullWidth ? "is-full" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      ref={ref}
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-pressed={active}
      {...props}
    >
      {loading ? <Spinner size={14} /> : leftSection}
      {children != null && <span className="ui-btn-label">{children}</span>}
      {rightSection}
    </button>
  );
});

export type IconButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
  label: string;
  active?: boolean;
  variant?: "subtle" | "default" | "primary" | "accent" | "danger";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
};

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    label,
    active,
    variant = "subtle",
    size = "md",
    loading = false,
    className = "",
    disabled,
    type = "button",
    children,
    title,
    ...props
  },
  ref,
) {
  const classes = [
    "ui-icon-btn",
    `ui-icon-btn--${variant}`,
    `ui-icon-btn--${size}`,
    active ? "is-active" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      ref={ref}
      type={type}
      className={classes}
      aria-label={label}
      title={title ?? label}
      aria-pressed={active}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Spinner size={15} /> : children}
    </button>
  );
});
