import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useRoomStoreFields } from "~/context/RoomContext";
import { useUserIDContext } from "~/context/UserIDContext";
import { socket } from "~/lib/socket";
import type { ICardDropAccepted } from "~/types/socket";
import {
  animatedBoardPackets,
  applyAnimatedGameUpdate,
  applyBoardCellUpdate,
  getGameSnapshotOrder,
  sequenceCardPacket,
} from "~/utils/animatedGameUpdate";
import PlayerIcon from "../playerIcons/PlayerIcon";
import classes from "./Play.module.css";
import StaticCard from "./StaticCard";

const repeatPlayIntervalMs = 65;

function getPlayOrigin(
  { playerID, card, startingCardMetadata }: ICardDropAccepted,
  target: DOMRect,
  corner: number,
) {
  const { originSqueakStackIdx } = startingCardMetadata;
  const pile = document.getElementById(
    originSqueakStackIdx === undefined
      ? `${playerID}hand`
      : `${playerID}squeakHand${originSqueakStackIdx}`,
  );
  const face = pile?.querySelector(
    `[data-play-card="${CSS.escape(`${card.value}${card.suit}`)}"]`,
  );
  const source = (face ?? pile)?.getBoundingClientRect();
  if (source?.width && source.height) {
    const seat = pile?.closest<HTMLElement>("[data-seat-rotation]");
    const rotation = Number(seat?.dataset.seatRotation ?? 0);
    return {
      x: source.x + source.width / 2,
      y: source.y + source.height / 2,
      rotation: rotation === 270 ? -90 : rotation,
      showPlayer: false,
    };
  }

  return {
    x: corner === 1 ? window.innerWidth - 64 : 64,
    y:
      corner === 2
        ? window.innerHeight - 44 - target.height / 2
        : 56 + target.height / 2,
    rotation: 0,
    showPlayer: true,
  };
}

interface BoardPlay {
  sequence: number;
  currentRound: number;
  playerID: string;
  card: ICardDropAccepted["card"];
  boardEndLocation: NonNullable<ICardDropAccepted["boardEndLocation"]>;
  startsAt: number;
  style: CSSProperties;
  showPlayer: boolean;
  endID: string;
}

type Landing = Pick<
  BoardPlay,
  "sequence" | "currentRound" | "boardEndLocation" | "card"
>;

export default function BoardPlays({
  offscreenPlayerIDs,
}: {
  offscreenPlayerIDs: string[];
}) {
  const { gameData, roomConfig } = useRoomStoreFields((state) => ({
    gameData: state.gameData,
    roomConfig: state.roomConfig,
  }));
  return (
    <BoardPlayLayer
      key={`${roomConfig.code}:${gameData.currentRound}:${getGameSnapshotOrder(gameData)}`}
      offscreenPlayerIDs={offscreenPlayerIDs}
    />
  );
}

function BoardPlayLayer({
  offscreenPlayerIDs,
}: {
  offscreenPlayerIDs: string[];
}) {
  const userID = useUserIDContext();
  const {
    gameData,
    setGameData,
    playerMetadata,
    deckVariant,
    viewportLabel,
    showScoreboard,
    audioContext,
    masterVolumeGainNode,
    otherPlayerCardMoveBuffer,
    successfulMoveBuffer,
    setHoldingADeckCard,
    setHoldingASqueakCard,
    setHeldSqueakStackLocation,
    setProposedCardBoxShadow,
  } = useRoomStoreFields((state) => ({
    gameData: state.gameData,
    setGameData: state.setGameData,
    playerMetadata: state.playerMetadata,
    deckVariant: state.deckVariant,
    viewportLabel: state.viewportLabel,
    showScoreboard: state.showScoreboard,
    audioContext: state.audioContext,
    masterVolumeGainNode: state.masterVolumeGainNode,
    otherPlayerCardMoveBuffer: state.otherPlayerCardMoveBuffer,
    successfulMoveBuffer: state.successfulMoveBuffer,
    setHoldingADeckCard: state.setHoldingADeckCard,
    setHoldingASqueakCard: state.setHoldingASqueakCard,
    setHeldSqueakStackLocation: state.setHeldSqueakStackLocation,
    setProposedCardBoxShadow: state.setProposedCardBoxShadow,
  }));
  const [plays, setPlays] = useState<BoardPlay[]>([]);
  const pendingLandings = useRef(new Map<number, Landing>());
  const layerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    function alignLandings() {
      const flights = layerRef.current?.querySelectorAll<HTMLElement>(
        "[data-board-target]",
      );
      for (const flight of flights ?? []) {
        const target = document
          .getElementById(flight.dataset.boardTarget ?? "")
          ?.getBoundingClientRect();
        if (target) {
          flight.style.left = `${target.x}px`;
          flight.style.top = `${target.y}px`;
        }
      }
    }

    // The table can reflow across a breakpoint with a card still on the way.
    alignLandings();
    window.addEventListener("resize", alignLandings);
    window.addEventListener("scroll", alignLandings, true);
    return () => {
      window.removeEventListener("resize", alignLandings);
      window.removeEventListener("scroll", alignLandings, true);
    };
  }, [viewportLabel]);

  function settlePlay(landing: Landing) {
    const { currentRound, sequence, boardEndLocation, card } = landing;
    setGameData((current) =>
      applyBoardCellUpdate(
        current,
        currentRound,
        sequence,
        boardEndLocation,
        card,
      ),
    );
  }

  const handlePlay = useEffectEvent((packet: ICardDropAccepted) => {
    const { playerID, card, boardEndLocation } = packet;
    if (!boardEndLocation) return;

    const { data, sequence } = sequenceCardPacket("cardDropApproved", packet);
    const { currentRound, piles, squeakStacks } = data;
    if (currentRound !== gameData.currentRound || showScoreboard) return;

    const isLocal = playerID === userID;
    const buffer = isLocal ? successfulMoveBuffer : otherPlayerCardMoveBuffer;
    if (audioContext && masterVolumeGainNode && buffer) {
      const source = audioContext.createBufferSource();
      source.buffer = buffer;
      if (!isLocal) source.detune.value = Math.random() * 400 - 200;
      source.connect(masterVolumeGainNode);
      source.start();
    }

    const target = document.getElementById(data.endID)?.getBoundingClientRect();
    if (isLocal) {
      if (data.startingCardMetadata.originSqueakStackIdx === undefined) {
        setHoldingADeckCard(false);
      } else {
        setHoldingASqueakCard(false);
        setHeldSqueakStackLocation((current) => ({
          ...current,
          [playerID]: null,
        }));
      }
    }
    if (!target?.width || !target.height) {
      setGameData((current) =>
        applyAnimatedGameUpdate(current, { data, sequence }),
      );
      return;
    }

    const corner = offscreenPlayerIDs.indexOf(playerID);
    const origin = getPlayOrigin(data, target, corner);
    const landing = { sequence, currentRound, boardEndLocation, card };
    animatedBoardPackets.add(packet);
    pendingLandings.current.set(sequence, landing);
    // Remove the source card while the overlay flies. Only landing reveals the face.
    setGameData((current) =>
      applyAnimatedGameUpdate(current, {
        sequence,
        data: { playerID, currentRound, piles, squeakStacks },
      }),
    );
    const receivedAt = performance.now();
    const { row, col } = boardEndLocation;
    if (isLocal) {
      setProposedCardBoxShadow({
        id: data.endID,
        boxShadowValue: "0px 0px 4px 3px hsl(120, 100%, 86%)",
        durationMs: 375,
      });
    }
    setPlays((current) => {
      // Give consecutive plays along the same path enough room to be seen.
      const previous = current.findLast(
        (play) =>
          play.playerID === playerID &&
          play.boardEndLocation.row === row &&
          play.boardEndLocation.col === col,
      );
      const startsAt = previous
        ? Math.max(receivedAt, previous.startsAt + repeatPlayIntervalMs)
        : receivedAt;
      return [
        ...current,
        {
          ...landing,
          playerID,
          endID: data.endID,
          startsAt,
          showPlayer: !isLocal && origin.showPlayer,
          style: {
            left: target.x,
            top: target.y,
            animationDelay: `${startsAt - receivedAt}ms`,
            "--play-x": `${origin.x - (target.x + target.width / 2)}px`,
            "--play-y": `${origin.y - (target.y + target.height / 2)}px`,
            "--play-rotation": `${origin.rotation}deg`,
          } as CSSProperties,
        },
      ];
    });
  });

  useEffect(() => {
    const landings = pendingLandings.current;
    const listen = (packet: ICardDropAccepted) => handlePlay(packet);
    socket.on("cardDropApproved", listen);
    return () => {
      socket.off("cardDropApproved", listen);
      // If the table disappears, finish settling any accepted plays in that round.
      for (const {
        currentRound,
        sequence,
        boardEndLocation,
        card,
      } of landings.values()) {
        setGameData((current) =>
          applyBoardCellUpdate(
            current,
            currentRound,
            sequence,
            boardEndLocation,
            card,
          ),
        );
      }
      landings.clear();
    };
  }, [setGameData]);

  return (
    <div
      ref={layerRef}
      className="pointer-events-none fixed inset-0 z-[300] overflow-hidden"
      aria-hidden="true"
    >
      {plays.map(
        ({
          playerID,
          currentRound,
          boardEndLocation,
          card,
          sequence,
          endID,
          style,
          showPlayer,
        }) => {
          const player = playerMetadata[playerID];
          return (
            <div
              key={sequence}
              data-remote-board-play={
                playerID === userID ? undefined : sequence
              }
              data-board-play={sequence}
              data-board-target={endID}
              className={`${classes.remoteBoardPlay} absolute`}
              style={style}
              onAnimationEnd={(event) => {
                if (event.currentTarget !== event.target) return;
                pendingLandings.current.delete(sequence);
                settlePlay({ sequence, currentRound, boardEndLocation, card });
                if (playerID === userID) {
                  restartScoreEffect(boardEndLocation, card.value === "K");
                }
                setPlays((current) =>
                  current.filter((play) => play.sequence !== sequence),
                );
              }}
            >
              <StaticCard {...card} deckVariant={deckVariant} />
              {showPlayer && (
                <div className="absolute left-1/2 top-full flex max-w-[8rem] -translate-x-1/2 items-center gap-1.5 rounded-md border border-lightGreen bg-green-850 p-1.5 text-xs text-lightGreen shadow-md">
                  <PlayerIcon
                    avatarPath={player?.avatarPath ?? "/avatars/rabbit.svg"}
                    borderColor={player?.color ?? "white"}
                    size="1rem"
                    animateLayout={false}
                  />
                  <span className="truncate">
                    {player?.username ?? "Player"}
                  </span>
                </div>
              )}
            </div>
          );
        },
      )}
    </div>
  );
}

function restartScoreEffect(
  { row, col }: Landing["boardEndLocation"],
  king: boolean,
) {
  const background = document.getElementById(
    `cell${row}${col}PlusOneBackground`,
  );
  const plusOne = document.getElementById(`cell${row}${col}PlusOne`);
  if (!background || !plusOne) return;
  background.classList.remove("plusOneBackground", "kingScaleDown");
  plusOne.classList.remove("springPlusOne");
  void background.offsetWidth;
  background.classList.add("plusOneBackground");
  if (king) background.classList.add("kingScaleDown");
  plusOne.classList.add("springPlusOne");
}
