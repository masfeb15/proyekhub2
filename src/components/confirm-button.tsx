"use client";

import { useRef } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";

/** Tombol yang meminta konfirmasi (dialog bawaan peramban) sebelum mengirim formulir. */
export function ConfirmSubmit({ message, children, ...props }: { message: string } & ButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <Button
      ref={ref}
      type="submit"
      {...props}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </Button>
  );
}
