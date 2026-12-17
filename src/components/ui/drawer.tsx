"use client";

import { useEffect, useId, type ComponentProps } from "react";
import { Drawer as VaulDrawer } from "vaul";
import { popBackOverlay, pushBackOverlay } from "@/lib/native";
import { cn } from "@/lib/utils";

type DrawerProps = ComponentProps<typeof VaulDrawer.Root>;

export function Drawer({ open, onOpenChange, ...props }: DrawerProps) {
  const overlayId = useId();

  useEffect(() => {
    if (!open || !onOpenChange) {
      popBackOverlay(`drawer-${overlayId}`);
      return;
    }

    pushBackOverlay(`drawer-${overlayId}`, () => onOpenChange(false));
    return () => {
      popBackOverlay(`drawer-${overlayId}`);
    };
  }, [open, onOpenChange, overlayId]);

  return (
    <VaulDrawer.Root
      open={open}
      onOpenChange={onOpenChange}
      shouldScaleBackground={false}
      {...props}
    />
  );
}

export const DrawerTrigger = VaulDrawer.Trigger;
export const DrawerPortal = VaulDrawer.Portal;
export const DrawerClose = VaulDrawer.Close;

export function DrawerOverlay({
  className,
  ...props
}: ComponentProps<typeof VaulDrawer.Overlay>) {
  return (
    <VaulDrawer.Overlay
      className={cn("fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px]", className)}
      {...props}
    />
  );
}

export function DrawerContent({
  className,
  children,
  ...props
}: ComponentProps<typeof VaulDrawer.Content>) {
  return (
    <DrawerPortal>
      <DrawerOverlay />
      <VaulDrawer.Content
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] flex-col rounded-t-3xl border-t border-border bg-card text-card-foreground shadow-xl outline-none pb-safe",
          className
        )}
        {...props}
      >
        <div className="mx-auto mt-3 mb-1 h-1.5 w-12 shrink-0 rounded-full bg-muted-foreground/30" />
        <div className="flex-1 overflow-y-auto px-4 pb-5">{children}</div>
      </VaulDrawer.Content>
    </DrawerPortal>
  );
}

export function DrawerHeader({
  className,
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col gap-1 py-2 text-left", className)}
      {...props}
    />
  );
}

export function DrawerFooter({
  className,
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      className={cn("mt-3 flex flex-col gap-2 pt-2", className)}
      {...props}
    />
  );
}

export function DrawerTitle({
  className,
  ...props
}: ComponentProps<typeof VaulDrawer.Title>) {
  return (
    <VaulDrawer.Title
      className={cn("text-lg font-bold tracking-tight text-foreground", className)}
      {...props}
    />
  );
}

export function DrawerDescription({
  className,
  ...props
}: ComponentProps<typeof VaulDrawer.Description>) {
  return (
    <VaulDrawer.Description
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}
