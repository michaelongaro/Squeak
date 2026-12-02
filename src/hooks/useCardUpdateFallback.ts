import { useEffect, type Dispatch, type SetStateAction } from "react";
import { socket } from "~/lib/socket";
import type { IGameCardUpdate, IGameMetadata } from "~/types/socket";
import {
  animatedBoardPackets,
  applyAnimatedGameUpdate,
  cardUpdateEvents,
  sequenceCardPacket,
} from "~/utils/animatedGameUpdate";

const animationGraceMs = 450;

export default function useCardUpdateFallback(
  setGameData: Dispatch<SetStateAction<IGameMetadata>>,
) {
  useEffect(() => {
    const pending = new Set<ReturnType<typeof setTimeout>>();

    const listeners = cardUpdateEvents.map((event) => {
      const listener = (data: IGameCardUpdate) => {
        const update = sequenceCardPacket(event, data);
        // A card may be unmounted, offscreen, or unable to finish an animation.
        const timer = setTimeout(() => {
          pending.delete(timer);
          if (animatedBoardPackets.has(data)) return;
          setGameData((current) => applyAnimatedGameUpdate(current, update));
        }, animationGraceMs);
        pending.add(timer);
      };
      socket.on(event, listener);
      return { event, listener };
    });

    return () => {
      for (const { event, listener } of listeners) socket.off(event, listener);
      for (const timer of pending) clearTimeout(timer);
    };
  }, [setGameData]);
}
