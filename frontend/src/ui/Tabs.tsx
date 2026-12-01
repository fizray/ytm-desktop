import React, { createContext, useContext, useState } from "react";

type TabsContextValue = {
  value: string;
  setValue: (next: string) => void;
};

const TabsContext = createContext<TabsContextValue>({
  value: "",
  setValue: () => {},
});

export type TabsProps = {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  className?: string;
  children: React.ReactNode;
};

export function Tabs({
  value,
  defaultValue = "",
  onChange,
  className = "",
  children,
}: TabsProps) {
  const [internal, setInternal] = useState(defaultValue);
  const current = value !== undefined ? value : internal;
  const setValue = (next: string) => {
    if (value === undefined) setInternal(next);
    onChange?.(next);
  };
  return (
    <TabsContext.Provider value={{ value: current, setValue }}>
      <div className={`ui-tabs ${className}`.trim()}>{children}</div>
    </TabsContext.Provider>
  );
}

export function TabsList({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="tablist" className={`ui-tabs-list ${className}`.trim()}>
      {children}
    </div>
  );
}

export function Tab({
  value,
  onClick,
  className = "",
  children,
}: {
  value: string;
  onClick?: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const ctx = useContext(TabsContext);
  const selected = ctx.value === value;
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      className={`ui-tab ${selected ? "is-selected" : ""} ${className}`.trim()}
      onClick={() => {
        ctx.setValue(value);
        onClick?.();
      }}
    >
      {children}
    </button>
  );
}

export function TabPanel({
  value,
  className = "",
  children,
}: {
  value: string;
  className?: string;
  children: React.ReactNode;
}) {
  const ctx = useContext(TabsContext);
  if (ctx.value !== value) return null;
  return (
    <div role="tabpanel" className={`ui-tab-panel ${className}`.trim()}>
      {children}
    </div>
  );
}
