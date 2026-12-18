import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import Image from "next/image";
import PlayerName, {
  getPlayerDisplayName,
} from "~/components/playerIcons/PlayerName";
import { useGetRoomState, useRoomStoreFields } from "~/context/RoomContext";
import { useUserIDContext } from "~/context/UserIDContext";
import { socket } from "~/lib/socket";
import type { ICardDropAccepted, IRoomPlayer } from "~/types/socket";
import {
  animatedBoardPackets,
  applyAnimatedGameUpdate,
  applyBoardCellUpdate,
  getGameSnapshotOrder,
  sequenceCardPacket,
} from "~/utils/animatedGameUpdate";
import {
  DEFAULT_COLOR,
  normalizeAvatarPath,
} from "~/utils/playerMetadataDefaults";
import { boardCardFlightMs } from "~/utils/roundTiming";
import classes from "./Play.module.css";
import StaticCard from "./StaticCard";

const repeatPlayIntervalMs = 65;
// card-slide.wav contains four equal-length recordings.
const cardSlideTakeCount = 4;
const lastCardSlideTake = new WeakMap<AudioBuffer, number>();

function getPlayOrigin({
  playerID,
  card,
  startingCardMetadata,
}: ICardDropAccepted) {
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
  if (!source?.width || !source.height) return;

  const seat = pile?.closest<HTMLElement>("[data-seat-rotation]");
  const rotation = Number(seat?.dataset.seatRotation ?? 0);
  return {
    x: source.x + source.width / 2,
    y: source.y + source.height / 2,
    rotation: rotation === 270 ? -90 : rotation,
  };
}

const offscreenEntries = ["left", "right", "lower-left"] as const;
const toastSides = ["left", "right"] as const;

const suits: Partial<Record<string, { symbol: string; name: string }>> = {
  C: { symbol: "♣", name: "clubs" },
  D: { symbol: "♦", name: "diamonds" },
  H: { symbol: "♥", name: "hearts" },
  S: { symbol: "♠", name: "spades" },
};

interface BoardPlay {
  sequence: number;
  currentRound: number;
  playerID: string;
  card: ICardDropAccepted["card"];
  boardEndLocation: NonNullable<ICardDropAccepted["boardEndLocation"]>;
  startsAt: number;
  style: CSSProperties;
  offscreenEntry?: (typeof offscreenEntries)[number];
  endID: string;
  hasLanded?: boolean;
  scoreFinished?: boolean;
}

type Landing = Pick<
  BoardPlay,
  "sequence" | "currentRound" | "boardEndLocation" | "card"
>;

type MoveToast = Pick<BoardPlay, "sequence" | "playerID" | "card">;

export default function BoardPlays({
  offscreenPlayerIDs,
  clearingRoundCards = false,
}: {
  offscreenPlayerIDs: string[];
  clearingRoundCards?: boolean;
}) {
  const { gameData, roomConfig } = useRoomStoreFields((state) => ({
    gameData: state.gameData,
    roomConfig: state.roomConfig,
  }));
  return (
    <BoardPlayLayer
      key={`${roomConfig.code}:${gameData.currentRound}:${getGameSnapshotOrder(gameData)}`}
      offscreenPlayerIDs={offscreenPlayerIDs}
      clearingRoundCards={clearingRoundCards}
    />
  );
}

function BoardPlayLayer({
  offscreenPlayerIDs,
  clearingRoundCards,
}: {
  offscreenPlayerIDs: string[];
  clearingRoundCards: boolean;
}) {
  const userID = useUserIDContext();
  const {
    gameData,
    setGameData,
    deckVariant,
    playerMetadata,
    viewportLabel,
    showScoreboard,
    setHoldingADeckCard,
    setHoldingASqueakCard,
    setHeldSqueakStackLocation,
    setProposedCardBoxShadow,
  } = useRoomStoreFields((state) => ({
    gameData: state.gameData,
    setGameData: state.setGameData,
    deckVariant: state.deckVariant,
    playerMetadata: state.playerMetadata,
    viewportLabel: state.viewportLabel,
    showScoreboard: state.showScoreboard,
    setHoldingADeckCard: state.setHoldingADeckCard,
    setHoldingASqueakCard: state.setHoldingASqueakCard,
    setHeldSqueakStackLocation: state.setHeldSqueakStackLocation,
    setProposedCardBoxShadow: state.setProposedCardBoxShadow,
  }));
  const getRoomState = useGetRoomState();
  const [plays, setPlays] = useState<BoardPlay[]>([]);
  const [moveToasts, setMoveToasts] = useState<
    Record<(typeof toastSides)[number], MoveToast[]>
  >({
    left: [],
    right: [],
  });
  const pendingLandings = useRef(new Map<number, Landing>());
  const layerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const board = viewportLabel.includes("mobile")
      ? document.getElementById("board")
      : null;

    function alignLandings() {
      const layer = layerRef.current;
      if (!layer) return;
      if (
        board &&
        (board.scrollHeight > board.clientHeight ||
          board.scrollWidth > board.clientWidth)
      ) {
        const { top, right, bottom, left } = board.getBoundingClientRect();
        layer.style.clipPath = `inset(${top}px ${window.innerWidth - right}px ${window.innerHeight - bottom}px ${left}px)`;
      } else {
        layer.style.removeProperty("clip-path");
      }
      const hand = document.getElementById("playerContainer");
      if (hand) {
        layer.style.setProperty(
          "--play-hand-top",
          `${hand.getBoundingClientRect().top}px`,
        );
      }
      for (const flight of layer.querySelectorAll<HTMLElement>(
        "[data-board-target]",
      )) {
        const target = document
          .getElementById(flight.dataset.boardTarget ?? "")
          ?.getBoundingClientRect();
        if (target) {
          flight.style.setProperty("--play-target-x", `${target.x}px`);
          flight.style.setProperty("--play-target-y", `${target.y}px`);
        }
      }
    }

    // The table can reflow across a breakpoint with a card still on the way.
    alignLandings();
    const resizeObserver = new ResizeObserver(alignLandings);
    if (board) resizeObserver.observe(board);
    window.addEventListener("resize", alignLandings);
    window.addEventListener("scroll", alignLandings, true);
    return () => {
      resizeObserver.disconnect();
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

  function playMoveSound(isLocal: boolean) {
    const {
      audioContext,
      masterVolumeGainNode,
      successfulMoveBuffer,
      otherPlayerCardMoveBuffer,
    } = getRoomState();
    const buffer = isLocal ? successfulMoveBuffer : otherPlayerCardMoveBuffer;
    if (
      !audioContext ||
      audioContext.state === "closed" ||
      !masterVolumeGainNode ||
      !buffer
    ) return;

    if (!isLocal && masterVolumeGainNode.gain.value === 0) return;
    const source = audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(masterVolumeGainNode);
    if (isLocal) {
      source.start();
      return;
    }

    const previous = lastCardSlideTake.get(buffer);
    const choices =
      previous === undefined ? cardSlideTakeCount : cardSlideTakeCount - 1;
    let take = Math.floor(Math.random() * choices);
    if (previous !== undefined && take >= previous) take++;
    const duration = buffer.duration / cardSlideTakeCount;
    source.start(0, take * duration, duration);
    lastCardSlideTake.set(buffer, take);
  }

  const handlePlay = useEffectEvent((packet: ICardDropAccepted) => {
    const { playerID, card, boardEndLocation } = packet;
    if (!boardEndLocation) return;

    const { data, sequence } = sequenceCardPacket("cardDropApproved", packet);
    const { currentRound, piles, squeakStacks } = data;
    if (currentRound !== gameData.currentRound || showScoreboard) return;

    // Acceptance replaces this pile's feedback, even if the old card is still flying.
    setPlays((current) =>
      current.flatMap((play) => {
        if (
          play.boardEndLocation.row !== boardEndLocation.row ||
          play.boardEndLocation.col !== boardEndLocation.col
        ) {
          return [play];
        }
        return play.hasLanded ? [] : [{ ...play, scoreFinished: true }];
      }),
    );

    const isLocal = playerID === userID;
    const entry = offscreenEntries[offscreenPlayerIDs.indexOf(playerID)];
    if (viewportLabel === "desktop" && entry) {
      const side = entry === "right" ? "right" : "left";
      setMoveToasts((current) => ({
        ...current,
        [side]: [...current[side].slice(-2), { sequence, playerID, card }],
      }));
    }

    if (!isLocal) playMoveSound(false);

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
      if (isLocal) playMoveSound(true);
      setGameData((current) =>
        applyAnimatedGameUpdate(current, { data, sequence }),
      );
      return;
    }

    const origin = getPlayOrigin(data);
    const offscreenEntry = origin ? undefined : (entry ?? "left");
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
        durationMs: boardCardFlightMs,
      });
    }
    setPlays((current) => {
      // Give consecutive remote plays along the same path room to be seen.
      const previous = isLocal
        ? undefined
        : current.findLast(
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
          offscreenEntry,
          style: {
            "--play-target-x": `${target.x}px`,
            "--play-target-y": `${target.y}px`,
            animationDelay: `${startsAt - receivedAt}ms`,
            ...(origin && {
              "--play-x": `${origin.x - (target.x + target.width / 2)}px`,
              "--play-y": `${origin.y - (target.y + target.height / 2)}px`,
              "--play-rotation": `${origin.rotation}deg`,
            }),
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
      data-round-card-phase={clearingRoundCards ? "clearing" : undefined}
      style={{ "--board-card-flight": `${boardCardFlightMs}ms` } as CSSProperties}
      className={`${classes.roundCards} pointer-events-none fixed inset-0 z-[125] overflow-hidden`}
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
          offscreenEntry,
          hasLanded,
          scoreFinished,
        }) => {
          const isLocal = playerID === userID;
          const { row, col } = boardEndLocation;
          const hideScore =
            clearingRoundCards ||
            (hasLanded && gameData.board?.[row]?.[col] !== card);

          return (
            <div
              key={sequence}
              aria-hidden="true"
              data-remote-board-play={isLocal ? undefined : sequence}
              data-board-play={hasLanded ? undefined : sequence}
              data-board-target={endID}
              data-offscreen-entry={offscreenEntry}
              className={`${classes.remoteBoardPlay} cardDimensions absolute`}
              style={{ ...style, zIndex: sequence }}
              onAnimationEnd={(event) => {
                if (
                  event.currentTarget !== event.target ||
                  !pendingLandings.current.delete(sequence)
                ) {
                  return;
                }

                settlePlay({ sequence, currentRound, boardEndLocation, card });
                // Keep the score over the landed card until its own animation ends.
                setPlays((current) =>
                  current.flatMap((play) => {
                    if (play.sequence !== sequence) return [play];
                    return isLocal && !play.scoreFinished
                      ? [{ ...play, hasLanded: true }]
                      : [];
                  }),
                );
              }}
            >
              {!hasLanded && <StaticCard {...card} deckVariant={deckVariant} />}
              {isLocal && !scoreFinished ? (
                <div
                  className={`${classes.boardPlayScore} baseFlex absolute inset-0 select-none rounded-[0.2rem] text-xl tracking-wider text-lightGreen [text-shadow:_0_1px_3px_rgb(0_0_0)] desktop:text-[26px] ${hideScore ? "invisible" : ""}`}
                  onAnimationStart={() => playMoveSound(true)}
                  onAnimationEnd={() => {
                    setPlays((current) =>
                      current.flatMap((play) => {
                        if (play.sequence !== sequence) return [play];
                        return play.hasLanded
                          ? []
                          : [{ ...play, scoreFinished: true }];
                      }),
                    );
                  }}
                >
                  +1
                </div>
              ) : null}
            </div>
          );
        },
      )}
      {offscreenPlayerIDs.length > 0 && (
        <div className={classes.moveToasts} aria-hidden={showScoreboard}>
          {toastSides.map((side) => (
            <div
              key={side}
              aria-live="polite"
              aria-relevant="additions"
              data-move-toast-side={side}
              className={`${classes.moveToastStack} flex min-w-0 flex-col gap-2`}
            >
              {moveToasts[side].map(({ sequence, playerID, card }) => (
                <OffscreenMoveToast
                  key={sequence}
                  player={playerMetadata[playerID]}
                  card={card}
                  onExpire={() =>
                    setMoveToasts((current) => ({
                      ...current,
                      [side]: current[side].filter(
                        (move) => move.sequence !== sequence,
                      ),
                    }))
                  }
                />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function OffscreenMoveToast({
  player,
  card,
  onExpire,
}: {
  player?: IRoomPlayer;
  card: BoardPlay["card"];
  onExpire: () => void;
}) {
  const suit = suits[card.suit];
  const isRed = card.suit === "H" || card.suit === "D";

  return (
    <div
      data-move-toast
      className={`${classes.moveToast} flex items-center gap-1 rounded-full border border-lightGreen/30 bg-green-950 px-1.5 py-1 text-sm text-lightGreen`}
      onAnimationEnd={onExpire}
    >
      <Image
        src={normalizeAvatarPath(player?.avatarPath)}
        width={20}
        height={20}
        alt=""
        className="size-5 shrink-0 rounded-full border bg-white/90 p-0.5"
        style={{ borderColor: player?.color || DEFAULT_COLOR }}
      />
      <span
        className="truncate font-medium"
        title={getPlayerDisplayName(player) || "Player"}
      >
        <PlayerName player={player} fallback="Player" />
      </span>
      <span className="sr-only">
        {" "}
        played {card.value} of {suit?.name ?? card.suit}
      </span>
      <span
        aria-hidden="true"
        className={`ml-auto flex shrink-0 items-center gap-0.5 rounded-full bg-green-50 px-1 font-bold tabular-nums ${isRed ? "text-red-700" : "text-green-950"}`}
      >
        <span className={classes.moveToastSuit}>
          {suit?.symbol ?? card.suit}
        </span>
        {card.value}
      </span>
    </div>
  );
}
