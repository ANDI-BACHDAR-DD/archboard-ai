"use client";

import { Dialog as Primitive } from "radix-ui";
import type { ReactNode } from "react";

/** A plain dialog shell: title, optional description, and whatever the caller puts inside. */
export function Dialog({ open, onOpenChange, trigger, title, description, children }: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Primitive.Root {...(open !== undefined && { open })} {...(onOpenChange && { onOpenChange })}>
      {trigger && <Primitive.Trigger asChild>{trigger}</Primitive.Trigger>}
      <Primitive.Portal>
        <Primitive.Overlay className="fixed inset-0 z-40 bg-ink/50" />
        <Primitive.Content className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg bg-paper p-6">
          <Primitive.Title className="text-2xl font-semibold">{title}</Primitive.Title>
          {description ? <Primitive.Description className="mt-1.5 text-muted">{description}</Primitive.Description> : <Primitive.Description className="sr-only">{title}</Primitive.Description>}
          <div className="mt-5">{children}</div>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

export const DialogClose = Primitive.Close;
