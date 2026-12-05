import { ChevronLeft } from "lucide-react";
import { useEffect, useRef, type ComponentProps } from "react";

import PlayerCustomizationPicker from "~/components/playerIcons/PlayerCustomizationPicker";

export const customizationLabels = {
  avatar: "Avatar",
  front: "Card front",
  back: "Card back",
} as const;

export type CustomizationView = keyof typeof customizationLabels;

type CustomizationDrawerPaneProps = Omit<
  ComponentProps<typeof PlayerCustomizationPicker>,
  "forDrawer"
> & { onBack: () => void };

export function CustomizationDrawerPane({
  onBack,
  type,
  ...pickerProps
}: CustomizationDrawerPaneProps) {
  const backButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const button = backButton.current;
    button?.closest('[data-slot="drawer-content"]')?.scrollTo({ top: 0 });
    button?.focus({ preventScroll: true });
  }, [type]);

  return (
    <section
      aria-label={customizationLabels[type]}
      data-base-ui-swipe-ignore=""
      className="flex w-full flex-col"
    >
      <button
        ref={backButton}
        type="button"
        className="mx-3 flex min-h-11 shrink-0 items-center gap-1 self-start rounded-md pr-3 pl-1 text-sm font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-darkGreen"
        onClick={onBack}
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Back
      </button>
      <div className="flex flex-col items-center pb-4">
        <PlayerCustomizationPicker {...pickerProps} type={type} forDrawer />
      </div>
    </section>
  );
}
