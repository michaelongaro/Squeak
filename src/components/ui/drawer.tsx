import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { useCallback, type ReactNode } from "react";

import styles from "./drawer.module.css";

const Drawer = DrawerPrimitive.Root;
const DrawerTrigger = DrawerPrimitive.Trigger;

function DrawerContent({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const observeContent = useCallback((content: HTMLDivElement | null) => {
    const viewport = content?.parentElement;
    if (!content || !viewport || typeof ResizeObserver === "undefined") return;

    // Measure the natural height inside the independently sized scroll area.
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        viewport.style.setProperty(
          "--drawer-content-height",
          `${entry.contentRect.height}px`,
        );
      }
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  return (
    <DrawerPrimitive.Portal>
      <DrawerPrimitive.Backdrop
        className={`fixed inset-0 z-[200] bg-black ${styles.backdrop}`}
      />
      <DrawerPrimitive.Viewport className="pointer-events-none fixed inset-0 z-[250] flex items-end justify-center">
        <DrawerPrimitive.Popup
          className={`pointer-events-auto relative flex w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white text-darkGreen shadow-xl outline-hidden ${styles.popup}`}
        >
          <DrawerPrimitive.Title className="sr-only">
            {title}
          </DrawerPrimitive.Title>
          <div className={`flex shrink-0 justify-center ${styles.handleRow}`}>
            <DrawerPrimitive.Close
              aria-label="Close drawer"
              className="flex h-11 w-20 justify-center rounded-md pt-2.5 focus-visible:outline-2 focus-visible:outline-darkGreen"
            >
              <span
                aria-hidden="true"
                className="h-1 w-9 rounded-full bg-zinc-300"
              />
            </DrawerPrimitive.Close>
          </div>
          <DrawerPrimitive.Content
            data-slot="drawer-content"
            className={`min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain ${styles.content}`}
          >
            <div ref={observeContent} className="flow-root">
              {children}
            </div>
          </DrawerPrimitive.Content>
        </DrawerPrimitive.Popup>
      </DrawerPrimitive.Viewport>
    </DrawerPrimitive.Portal>
  );
}

export { Drawer, DrawerTrigger, DrawerContent };
