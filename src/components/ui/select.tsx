import * as React from "react";

export function Select({
  value,
  onValueChange,
  children
}: {
  value?: string;
  onValueChange?: (v: string) => void;
  children: React.ReactNode;
}) {
  return <div data-select>{children}</div>;
}

export function SelectTrigger({
  className = "",
  children,
  ...props
}: React.HTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`flex h-10 w-full items-center justify-between rounded-lg border border-slate-300 bg-white px-3 text-sm ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function SelectValue({ placeholder }: { placeholder?: string }) {
  return <span className="text-slate-500">{placeholder}</span>;
}

export function SelectContent({ children }: { children: React.ReactNode }) {
  return <div className="mt-1 rounded-lg border bg-white shadow-sm">{children}</div>;
}

export function SelectItem({
  children,
  value
}: {
  children: React.ReactNode;
  value: string;
}) {
  return (
    <div
      onClick={() => {
        const evt = new CustomEvent("select-value", { detail: value });
        window.dispatchEvent(evt);
      }}
      className="cursor-pointer px-3 py-2 text-sm hover:bg-slate-100"
    >
      {children}
    </div>
  );
}