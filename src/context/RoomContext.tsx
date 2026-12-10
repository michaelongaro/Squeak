import {
  useContext,
  createContext,
  useState,
  useEffect,
  type ReactNode,
} from "react";
import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { socket } from "~/lib/socket";
import { useAuth } from "@clerk/nextjs";
import { createRoomStore, type RoomStore } from "~/store/roomStore";
import { useUserIDContext } from "./UserIDContext";
import { api } from "~/utils/api";
import useGetViewportLabel from "~/hooks/useGetViewportLabel";
import useCardUpdateFallback from "~/hooks/useCardUpdateFallback";
import { sanitizeLocalStorage } from "~/utils/sanitizeLocalStorage";
import {
  DEFAULT_COLOR,
  DEFAULT_DECK_HUE_ROTATION,
  normalizeAvatarPath,
  normalizeCardBackVariant,
  normalizeDeckVariant,
  parseAndNormalizeLocalPlayerMetadata,
} from "~/utils/playerMetadataDefaults";

const RoomStoreContext = createContext<ReturnType<
  typeof createRoomStore
> | null>(null);

export function RoomProvider({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  const userID = useUserIDContext();
  const [store] = useState(() => createRoomStore(userID));

  const { data: user } = api.users.getUserByID.useQuery(userID, {
    enabled: isSignedIn && userID !== "",
  });

  const {
    audioContext,
    masterVolumeGainNode,
    currentVolume,
    viewportLabel,
    roomConfig,
    friendData,
    currentPlayer,
    proposedCardBoxShadow,
  } = useStore(
    store,
    useShallow((state) => ({
      audioContext: state.audioContext,
      masterVolumeGainNode: state.masterVolumeGainNode,
      currentVolume: state.currentVolume,
      viewportLabel: state.viewportLabel,
      roomConfig: state.roomConfig,
      friendData: state.friendData,
      currentPlayer: state.playerMetadata[userID],
      proposedCardBoxShadow: state.proposedCardBoxShadow,
    })),
  );

  const {
    setViewportLabel,
    setGameData,
    setCurrentVolume,
    setPlayerMetadata,
    setDeckVariant,
    setMirrorPlayerContainer,
    setProposedCardBoxShadow,
    setSuccessfulMoveBuffer,
    setNotAllowedMoveBuffer,
    setOtherPlayerCardMoveBuffer,
    setSqueakButtonPressBuffer,
    setConfettiPopBuffer,
  } = store.getInitialState();

  useGetViewportLabel(setViewportLabel);
  useCardUpdateFallback(setGameData);

  useEffect(() => {
    if (!proposedCardBoxShadow?.durationMs) return;

    const { id, boxShadowValue, durationMs } = proposedCardBoxShadow;

    const timer = setTimeout(() => {
      setProposedCardBoxShadow((prev) => {
        if (!prev) return prev;
        if (prev.id !== id || prev.boxShadowValue !== boxShadowValue) {
          return prev;
        }
        return null;
      });
    }, durationMs);

    return () => clearTimeout(timer);
  }, [proposedCardBoxShadow, setProposedCardBoxShadow]);

  useEffect(() => {
    if (audioContext === null) return;

    const controller = new AbortController();
    const loadSound = (
      path: string,
      existingBuffer: AudioBuffer | null,
      saveBuffer: (buffer: AudioBuffer) => void,
    ) => {
      if (existingBuffer) return;

      void fetch(path, { signal: controller.signal })
        .then((response) => response.arrayBuffer())
        .then((data) => audioContext.decodeAudioData(data))
        .then((buffer) => {
          if (!controller.signal.aborted) saveBuffer(buffer);
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) console.error(error);
        });
    };

    // Decoded buffers can be reused when the output context is replaced.
    const sounds = store.getState();
    loadSound(
      "/sounds/successfulMove.mp3",
      sounds.successfulMoveBuffer,
      setSuccessfulMoveBuffer,
    );
    loadSound(
      "/sounds/notAllowed.mp3",
      sounds.notAllowedMoveBuffer,
      setNotAllowedMoveBuffer,
    );
    loadSound(
      "/sounds/otherPlayerCardMove.mp3",
      sounds.otherPlayerCardMoveBuffer,
      setOtherPlayerCardMoveBuffer,
    );
    loadSound(
      "/sounds/squeakButtonPress.mp3",
      sounds.squeakButtonPressBuffer,
      setSqueakButtonPressBuffer,
    );
    loadSound(
      "/sounds/confettiPop.mp3",
      sounds.confettiPopBuffer,
      setConfettiPopBuffer,
    );

    return () => controller.abort();
  }, [
    audioContext,
    store,
    setSuccessfulMoveBuffer,
    setNotAllowedMoveBuffer,
    setOtherPlayerCardMoveBuffer,
    setSqueakButtonPressBuffer,
    setConfettiPopBuffer,
  ]);

  useEffect(() => {
    const storedVolume = Number(
      localStorage.getItem("squeak-volume")?.trim() || "25",
    );
    setCurrentVolume(
      Number.isFinite(storedVolume)
        ? Math.min(100, Math.max(0, Math.round(storedVolume)))
        : 25,
    );
  }, [setCurrentVolume]);

  useEffect(() => {
    if (currentVolume !== null) {
      localStorage.setItem("squeak-volume", currentVolume.toString());
    }
  }, [currentVolume]);

  const effectiveVolume = viewportLabel.includes("mobile")
    ? 100
    : currentVolume;

  useEffect(() => {
    if (effectiveVolume === null || !masterVolumeGainNode) return;

    const fixedVolume = effectiveVolume * 0.005;
    masterVolumeGainNode.gain.setValueAtTime(
      Number(fixedVolume.toFixed(2)),
      masterVolumeGainNode.context.currentTime,
    );
  }, [effectiveVolume, masterVolumeGainNode]);

  useEffect(() => {
    if (isSignedIn && userID && friendData === undefined) {
      socket.emit("initializePlayerInFriendsObj", userID);
    }
  }, [isSignedIn, userID, friendData]);

  useEffect(() => {
    if (isSignedIn) {
      socket.emit("modifyFriendData", {
        action: "roomMetadataUpdate",
        initiatorID: userID,
        currentRoomIsPublic: roomConfig.isPublic,
        currentRoomIsFull: roomConfig.playersInRoom === roomConfig.maxPlayers,
      });
    }
  }, [roomConfig, isSignedIn, userID]);

  // initializing player metadata w/ their database values (if authenticated)
  useEffect(() => {
    if (
      currentPlayer !== undefined ||
      !isLoaded ||
      !isSignedIn ||
      user === undefined ||
      userID === ""
    )
      return;

    sanitizeLocalStorage();

    setPlayerMetadata((prev) => ({
      ...prev,
      [userID]: {
        username: user?.username ?? "",
        avatarPath: normalizeAvatarPath(user?.avatarPath),
        color: user?.color ?? DEFAULT_COLOR,
        cardBackVariant: normalizeCardBackVariant(user?.cardBackVariant),
        deckHueRotation: user?.deckHueRotation ?? DEFAULT_DECK_HUE_ROTATION,
      },
    }));

    setDeckVariant(normalizeDeckVariant(user?.deckVariant));
    setMirrorPlayerContainer(user ? !user.squeakPileOnLeft : false);
  }, [
    userID,
    user,
    currentPlayer,
    isLoaded,
    isSignedIn,
    setPlayerMetadata,
    setDeckVariant,
    setMirrorPlayerContainer,
  ]);

  // initializing player metadata w/ their database values (if not authenticated)
  useEffect(() => {
    if (currentPlayer !== undefined || !isLoaded || isSignedIn || userID === "")
      return;

    sanitizeLocalStorage();

    const localStorageUsername = localStorage.getItem("squeak-username");
    const localStoragePlayerMetadata = localStorage.getItem(
      "squeak-playerMetadata",
    );

    const parsedPlayerMetadata = parseAndNormalizeLocalPlayerMetadata(
      localStoragePlayerMetadata,
    );

    // TODO: even if it isn't strictly used by backend, maybe include
    // the deckVariant in playerMetadata just to simplify things?

    setPlayerMetadata((prev) => ({
      ...prev,
      [userID]: {
        username: localStorageUsername ?? "",
        avatarPath: normalizeAvatarPath(parsedPlayerMetadata.avatarPath),
        color: parsedPlayerMetadata.color,
        cardBackVariant: normalizeCardBackVariant(
          parsedPlayerMetadata.cardBackVariant,
        ),
        deckHueRotation: parsedPlayerMetadata.deckHueRotation,
      },
    }));

    setDeckVariant(normalizeDeckVariant(parsedPlayerMetadata.deckVariant));
    setMirrorPlayerContainer(false);
  }, [
    userID,
    currentPlayer,
    isLoaded,
    isSignedIn,
    setPlayerMetadata,
    setDeckVariant,
    setMirrorPlayerContainer,
  ]);

  return (
    <RoomStoreContext.Provider value={store}>
      {children}
    </RoomStoreContext.Provider>
  );
}

export function useRoomStoreApi() {
  const store = useContext(RoomStoreContext);
  if (store === null) {
    throw new Error("Room store hooks must be used within a RoomProvider");
  }
  return store;
}

export function useRoomStore<Selection>(
  selector: (state: RoomStore) => Selection,
) {
  return useStore(useRoomStoreApi(), selector);
}

export function useRoomStoreFields<Selection extends object>(
  selector: (state: RoomStore) => Selection,
) {
  return useRoomStore(useShallow(selector));
}

// Use this for values only needed when an event runs.
export function useGetRoomState() {
  return useRoomStoreApi().getState;
}
