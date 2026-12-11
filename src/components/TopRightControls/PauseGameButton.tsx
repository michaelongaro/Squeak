import { IoPause, IoPlay } from "react-icons/io5";

import { Button } from "~/components/ui/button";
import { useRoundPauseControls } from "~/hooks/useRoundPause";
import { cn } from "~/lib/utils";

export default function PauseGameButton({
  closeDrawer,
}: {
  closeDrawer?: () => void;
}) {
  const { canPause, paused, offline, setPaused } = useRoundPauseControls();
  if (!canPause) return null;

  const label = paused ? "Game paused" : "Pause game";
  const Icon = paused ? IoPlay : IoPause;

  return (
    <Button
      variant={closeDrawer ? "drawer" : "secondary"}
      disabled={offline || paused}
      aria-label={label}
      title={label}
      className={cn(
        closeDrawer ? "gap-2" : "size-11",
        paused && !offline && "disabled:opacity-100",
      )}
      onClick={() => {
        setPaused(true);
        closeDrawer?.();
      }}
    >
      <Icon aria-hidden="true" className="size-5" />
      {closeDrawer && label}
    </Button>
  );
}
