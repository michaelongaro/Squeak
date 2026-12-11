import { useEffect } from "react";

interface IOnClickOutside {
  ref: React.RefObject<HTMLDivElement | null>;
  popupRef?: React.RefObject<HTMLDivElement | null>;
  setShowDialog: (showSettingsDialog: boolean) => void;
}

// TODO: eventually migrate this to shadcnui Dialog component..

export default function useOnClickOutside({
  ref,
  popupRef,
  setShowDialog,
}: IOnClickOutside) {
  useEffect(() => {
    const clickListener = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (
        !ref.current?.contains(event.target) &&
        !popupRef?.current?.contains(event.target)
      ) {
        setShowDialog(false);
      }
    };

    const keydownListener = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !(event.target instanceof HTMLInputElement)
      ) {
        setShowDialog(false);
      }
    };

    document.addEventListener("pointerdown", clickListener);
    document.addEventListener("keydown", keydownListener);

    return () => {
      document.removeEventListener("pointerdown", clickListener);
      document.removeEventListener("keydown", keydownListener);
    };
  }, [ref, popupRef, setShowDialog]);
}
