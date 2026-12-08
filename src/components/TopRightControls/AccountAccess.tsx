import { useRef, useState, type ReactNode } from "react";
import { Button } from "~/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";

export function SignInPrompt({ onSignIn }: { onSignIn: () => void }) {
  return (
    <p className="text-sm whitespace-nowrap">
      <button
        type="button"
        className="cursor-pointer underline underline-offset-4"
        onClick={onSignIn}
      >
        Sign in
      </button>{" "}
      to access
    </p>
  );
}

export function AccountAccessPopover({
  label,
  onSignIn,
  children,
}: {
  label: string;
  onSignIn: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pendingSignIn = useRef(false);

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(open) => {
        if (open || !pendingSignIn.current) return;
        pendingSignIn.current = false;
        onSignIn();
      }}
    >
      <div className="flex opacity-50">
        <PopoverTrigger
          openOnHover
          delay={0}
          closeDelay={150}
          render={
            <Button
              variant="secondary"
              aria-label={label}
              className="size-10 md:size-11"
            >
              {children}
            </Button>
          }
        />
      </div>
      <PopoverContent
        side="left"
        sideOffset={8}
        showArrow={false}
        aria-label="Sign in to access"
        className="border-2 border-lightGreen bg-darkGreen/90 bg-none px-3 py-2 text-lightGreen"
      >
        <SignInPrompt
          onSignIn={() => {
            pendingSignIn.current = true;
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
