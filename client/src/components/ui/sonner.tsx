import * as React from "react";
import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      closeButton
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast:
            "group toast rounded-lg border border-[var(--toast-border)] bg-[var(--toast-bg)] text-[var(--toast-fg)] shadow-[var(--shadow-md)]",
          description: "text-[var(--toast-fg)]/80 text-xs",
          actionButton: "bg-[var(--primary-solid)] text-[var(--primary-solid-foreground)]",
          cancelButton: "bg-white/10 text-[var(--toast-fg)]",
          closeButton:
            "!border-[var(--toast-border)] !bg-[var(--toast-bg)] !text-[var(--toast-fg)] hover:opacity-90",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
