import * as React from "react";

export function Badge({
  className = "",
  variant = "secondary",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: "secondary" | "outline" | "default" }) {
  const variants: Record<string, string> = {
    secondary: "bg-slate-100 text-slate-900",
    outline: "border border-slate-300 text-slate-800",
    default: "bg-blue-600 text-white"
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${variants[variant]} ${className}`}
      {...props}
    />
  );
}