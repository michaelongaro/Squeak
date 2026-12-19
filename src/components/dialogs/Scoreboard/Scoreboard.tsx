import { useState, useEffect, useMemo, useRef } from "react";
import { socket } from "~/lib/socket";
import AnimatedCardContainer, {
  cardSlideDurationMs,
} from "./AnimatedCardContainer";
import AnimatedNumbers from "~/components/ui/AnimatedNumbers";
import confetti from "canvas-confetti";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  useGetRoomState,
  useRoomStoreFields,
} from "../../../context/RoomContext";
import PlayerIcon from "../../playerIcons/PlayerIcon";
import PlayerName from "../../playerIcons/PlayerName";
import type { ICurrentRoomMetadata, IScoreboardAction } from "~/types/socket";
import { FaTrophy } from "react-icons/fa6";
import { BiArrowBack } from "react-icons/bi";
import confettiPopper from "../../../../public/scoreboard/confettiPopper.svg";
import { useUserIDContext } from "../../../context/UserIDContext";
import { Button } from "~/components/ui/button";
import { DialogDescription, DialogTitle } from "~/components/ui/dialog";
import { roomCountdownSeconds, startRoomCountdown } from "~/utils/roundTiming";
import styles from "./Scoreboard.module.css";

interface IRanking {
  [key: number]: string;
}

const ranking: IRanking = {
  1: "1st",
  2: "2nd",
  3: "3rd",
  4: "4th",
  5: "5th",
  6: "6th",
  7: "7th",
  8: "8th",
};

const confettiAngles = {
  mobile: { left: 45, right: 135 },
  desktop: { left: 45, right: 135 },
};

function formatPlace(rank: number) {
  const ordinal = ranking[rank];
  return ordinal ? `${ordinal} Place` : "-";
}

function SqueakModifierLabel({ modifier }: { modifier: number }) {
  const penalty = "Squeak penalty";
  return (
    <span className="inline-grid">
      <span aria-hidden="true" className="invisible col-start-1 row-start-1">
        {penalty}
      </span>
      <span className="col-start-1 row-start-1">
        {modifier < 0 ? penalty : "Squeak bonus"}
      </span>
    </span>
  );
}

function updatePlayerScoresFade(list: HTMLDivElement) {
  const { scrollTop, scrollHeight, clientHeight } = list;
  const maxScroll = scrollHeight - clientHeight;
  // Scroll positions can be fractional even though the heights are rounded.
  const offset = Math.round(scrollTop);
  list.toggleAttribute("data-scroll-up", maxScroll > 0 && offset > 0);
  list.toggleAttribute("data-scroll-down", maxScroll > 0 && offset < maxScroll);
}

function observePlayerScores(list: HTMLDivElement | null) {
  const content = list?.firstElementChild;
  if (!list || !content) return;

  const observer = new ResizeObserver(() => updatePlayerScoresFade(list));
  observer.observe(list);
  observer.observe(content);
  return () => observer.disconnect();
}

interface IPlayerColorVariants {
  [userID: string]: {
    baseColor: string;
    pointsBackgroundColor: string;
    textColor: string;
    animatedCardsBackgroundColor: string;
  };
}

interface PendingHostAction {
  request: IScoreboardAction;
  acknowledged: boolean;
  timer: ReturnType<typeof setTimeout>;
}

function sendHostAction(action: PendingHostAction) {
  if (!socket.connected || action.acknowledged) return;
  socket
    .timeout(5000)
    .emit(
      "broadcastRoomActionCountdown",
      action.request,
      (error: Error | null, accepted: boolean) => {
        if (!error && accepted) action.acknowledged = true;
      },
    );
}

// FYI: Highly dislike how this component is structured. It's a mess.

function Scoreboard({ onStartNextRound }: { onStartNextRound: () => number }) {
  const userID = useUserIDContext();
  const getRoomState = useGetRoomState();
  const reducedMotion = useReducedMotion();

  const {
    playerMetadata,
    roomConfig,
    scoreboardMetadata,
    viewportLabel,
    gameData,
    setPlayerIDWhoSqueaked,
  } = useRoomStoreFields((state) => ({
    playerMetadata: state.playerMetadata,
    roomConfig: state.roomConfig,
    scoreboardMetadata: state.scoreboardMetadata,
    viewportLabel: state.viewportLabel,
    gameData: state.gameData,
    setPlayerIDWhoSqueaked: state.setPlayerIDWhoSqueaked,
  }));

  const [initalizedTimers, setInitalizedTimers] = useState(false);

  const [showNewRankings, setShowNewRankings] = useState<boolean>(false);
  const [rankingDelayElapsed, setRankingDelayElapsed] = useState(false);
  const layout = viewportLabel.includes("mobile") ? "mobile" : "desktop";
  const [openingCardLayout, setOpeningCardLayout] = useState<
    typeof layout | null
  >(layout);
  const animateOpeningCards = !reducedMotion && openingCardLayout === layout;
  if (openingCardLayout !== null && openingCardLayout !== layout) {
    setOpeningCardLayout(null);
  }
  const [showWinningPlayerMessage, setShowWinningPlayerMessage] =
    useState<boolean>(false);
  const [showHostActionButton, setShowHostActionButton] =
    useState<boolean>(false);

  const [animateCardsPlayedValue, setAnimateCardsPlayedValue] =
    useState<boolean>(false);
  const [animateSqueakModifierValue, setAnimateSqueakModifierValue] =
    useState<boolean>(false);
  const [animateTotalValue, setAnimateTotalValue] = useState<boolean>(false);
  const [showConfettiPoppers, setShowConfettiPoppers] =
    useState<boolean>(false);

  const [selectedPlayerID, setSelectedPlayerID] = useState<string>(userID);

  const [hostActionButtonText, setHostActionButtonText] = useState<string>("");
  const [hoveringOnHostActionButton, setHoveringOnHostActionButton] =
    useState<boolean>(false);

  const [countdownValue, setCountdownValue] = useState(roomCountdownSeconds);
  const [countdownType, setCountdownType] = useState<
    "startRound" | "returnToRoom" | null
  >(null);
  const showCountdown = countdownType !== null;
  const showActionArea = showHostActionButton || showCountdown;

  const [confettiPopperShrink, setConfettiPopperShrink] =
    useState<boolean>(false);

  const pendingHostAction = useRef<PendingHostAction | null>(null);
  const leftConfettiCannonRef = useRef<HTMLImageElement>(null);
  const rightConfettiCannonRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (initalizedTimers || scoreboardMetadata === null) return;

    setInitalizedTimers(true);

    setHostActionButtonText(
      scoreboardMetadata.gameWinnerID === null
        ? "Start next round"
        : "Return to room",
    );

    setTimeout(() => {
      setAnimateCardsPlayedValue(true);
    }, 1000);

    setTimeout(() => {
      setAnimateSqueakModifierValue(true);
    }, 2500);

    setTimeout(() => {
      setAnimateTotalValue(true);
    }, cardSlideDurationMs);

    setTimeout(() => {
      setRankingDelayElapsed(true);
    }, cardSlideDurationMs + 350);

    setTimeout(() => {
      setShowWinningPlayerMessage(true);
    }, 6000);

    setTimeout(() => {
      setShowConfettiPoppers(true);

      // slightly shrink the confetti poppers while they are firing for
      // a more realistic effect
      setTimeout(() => {
        setConfettiPopperShrink(true);

        setTimeout(() => {
          setConfettiPopperShrink(false);
        }, 300);
      }, 350);

      setTimeout(() => {
        const {
          audioContext,
          masterVolumeGainNode,
          confettiPopBuffer,
          viewportLabel,
        } = getRoomState();
        if (
          audioContext &&
          audioContext.state !== "closed" &&
          masterVolumeGainNode &&
          confettiPopBuffer
        ) {
          const confettiPopBufferSource = audioContext.createBufferSource();
          confettiPopBufferSource.buffer = confettiPopBuffer;

          confettiPopBufferSource.connect(masterVolumeGainNode);
          confettiPopBufferSource.start(0, 0.35);
        }

        const mobile = viewportLabel.includes("mobile");
        const angles = confettiAngles[mobile ? "mobile" : "desktop"];
        const cannons = [
          {
            image: leftConfettiCannonRef.current,
            angle: angles.left,
            drift: 0.25,
          },
          {
            image: rightConfettiCannonRef.current,
            angle: angles.right,
            drift: -0.25,
          },
        ];

        for (const { image, angle, drift } of cannons) {
          if (!image) continue;

          const bounds = image.getBoundingClientRect();
          // The mouth of the cannon sits 40% of the image height from its center.
          const radians = (angle * Math.PI) / 180;
          const mouthDistance = image.offsetHeight * 0.4;
          const x =
            bounds.x + bounds.width / 2 + mouthDistance * Math.cos(radians);
          const y =
            bounds.y + bounds.height / 2 - mouthDistance * Math.sin(radians);

          void confetti({
            origin: { x: x / window.innerWidth, y: y / window.innerHeight },
            angle,
            drift,
            spread: mobile ? 45 : 34,
            startVelocity: mobile ? 40 : 30,
            // Slow the outward burst so the viewport canvas catches the fall.
            decay: 0.88,
            gravity: 1.35,
            ticks: 240,
            particleCount: mobile ? 100 : 64,
            scalar: mobile ? 1 : 0.8,
            zIndex: 501,
          });
        }
      }, 800); // waiting for the motion.divs to be rendered with +150ms of delay
    }, 6500);

    setTimeout(() => {
      setShowConfettiPoppers(false);
      setShowHostActionButton(true);
    }, 8500);
  }, [initalizedTimers, getRoomState, scoreboardMetadata, userID]);

  useEffect(() => {
    let cancelCountdown: (() => void) | undefined;

    function startCountdown(type: "startRound" | "returnToRoom") {
      if (cancelCountdown) return;
      setCountdownType(type);
      cancelCountdown = startRoomCountdown(
        (value) => {
          setCountdownValue(value);
          if (value === 1 && type === "startRound") onStartNextRound();
        },
        type === "returnToRoom"
          ? () => setPlayerIDWhoSqueaked(null)
          : undefined,
      );
    }

    const handleStartRoundCountdown = () => startCountdown("startRound");
    const handleReturnToRoomCountdown = () => startCountdown("returnToRoom");

    function retryAfterRejoin(snapshot: ICurrentRoomMetadata) {
      const action = pendingHostAction.current;
      if (
        action &&
        snapshot.scoreboardMetadata &&
        snapshot.roomConfig.code === action.request.roomCode &&
        snapshot.gameData.currentRound === action.request.round
      ) {
        sendHostAction(action);
      }
    }

    socket.on("startRoundCountdown", handleStartRoundCountdown);
    socket.on("returnToRoomCountdown", handleReturnToRoomCountdown);
    socket.on("currentRoomMetadata", retryAfterRejoin);

    return () => {
      socket.off("startRoundCountdown", handleStartRoundCountdown);
      socket.off("returnToRoomCountdown", handleReturnToRoomCountdown);
      socket.off("currentRoomMetadata", retryAfterRejoin);
      cancelCountdown?.();
      clearTimeout(pendingHostAction.current?.timer);
      pendingHostAction.current = null;
    };
  }, [onStartNextRound, setPlayerIDWhoSqueaked]);

  function handleHostAction() {
    if (!scoreboardMetadata || pendingHostAction.current) return;

    const actionLabel = hostActionButtonText;
    setHostActionButtonText("Loading");
    const action = {
      request: { roomCode: roomConfig.code, round: gameData.currentRound },
      acknowledged: false,
      timer: setTimeout(() => {
        pendingHostAction.current = null;
        setHostActionButtonText(actionLabel);
      }, 6500),
    };
    pendingHostAction.current = action;
    sendHostAction(action);
  }

  const playerColorVariants = useMemo(() => {
    const newPlayerColorVariants: IPlayerColorVariants = {};

    for (const userID in playerMetadata) {
      const oklchColor = playerMetadata[userID]?.color;

      if (!oklchColor) continue;

      // Extract the lightness, chroma, and hue components from the OKLCH color string
      const matches = oklchColor.match(
        /oklch\((\d+\.?\d*)%\s+(\d+\.?\d*)\s+(\d+\.?\d*)\)/,
      );

      if (!matches) continue;

      const [_, lightnessStr, chromaStr, hueStr] = matches;

      if (!lightnessStr || !chromaStr || !hueStr) continue;

      const lightness = parseFloat(lightnessStr);
      const chroma = parseFloat(chromaStr);
      const hue = parseFloat(hueStr);

      // Generate the variants based on the lightness adjustments
      newPlayerColorVariants[userID] = {
        baseColor: oklchColor,
        pointsBackgroundColor: `oklch(${(lightness * 0.75).toFixed(2)}% ${chroma.toFixed(3)} ${hue.toFixed(2)})`,
        textColor: `oklch(${Math.min(lightness * 1.5, 100).toFixed(2)}% ${chroma.toFixed(3)} ${hue.toFixed(2)})`, // Ensure lightness doesn't exceed 100%
        animatedCardsBackgroundColor: `oklch(100% ${chroma.toFixed(3)} ${hue.toFixed(2)})`,
      };
    }

    return newPlayerColorVariants;
  }, [playerMetadata]);

  const currentPlayerStats = useMemo(() => {
    if (!scoreboardMetadata?.playerRoundDetails) return;

    return scoreboardMetadata.playerRoundDetails[
      userID as keyof typeof scoreboardMetadata.playerRoundDetails
    ];
  }, [userID, scoreboardMetadata]);

  const rankedPlayers = useMemo(() => {
    const details = Object.values(scoreboardMetadata?.playerRoundDetails ?? {});
    details.sort(
      (a, b) => a.oldRanking - b.oldRanking || b.oldScore - a.oldScore,
    );
    if (showNewRankings) details.sort((a, b) => a.newRanking - b.newRanking);
    return details;
  }, [scoreboardMetadata, showNewRankings]);
  const useSplitScoreboard = rankedPlayers.length > 5;
  const cannonAngles = confettiAngles[layout];
  const cannonScale = confettiPopperShrink ? 0.75 : 1;
  // The SVG opens downward and canvas-confetti measures angles counterclockwise.
  const leftCannonTransform = `rotate(${270 - cannonAngles.left}deg) scale(${cannonScale})`;
  const rightCannonTransform = `rotate(${270 - cannonAngles.right}deg) scale(${cannonScale})`;
  const initialSlidesFinished =
    !animateOpeningCards || !currentPlayerStats?.cardsPlayed.length;

  useEffect(() => {
    if (!rankingDelayElapsed || !initialSlidesFinished || showNewRankings)
      return;
    const frame = requestAnimationFrame(() => setShowNewRankings(true));
    return () => cancelAnimationFrame(frame);
  }, [rankingDelayElapsed, initialSlidesFinished, showNewRankings]);

  function finishOpeningCards() {
    setOpeningCardLayout(null);
  }

  function selectPlayer(playerID: string) {
    finishOpeningCards();
    setSelectedPlayerID(playerID);
  }

  const rankTransition = {
    duration: reducedMotion ? 0 : 0.45,
    ease: "easeInOut" as const,
  };
  const desktopWidth = useSplitScoreboard
    ? "max-w-[42rem]"
    : ["max-w-[34rem]", "max-w-[46rem]", "max-w-[56rem]", "max-w-[70rem]"][
        Math.max(0, rankedPlayers.length - 2)
      ];
  const dialogHeading = (
    <div className="sr-only">
      <DialogTitle>
        {scoreboardMetadata?.gameWinnerID ? "Game over!" : "Round over!"}
      </DialogTitle>
      <DialogDescription>
        View the final scores and rankings of the players
      </DialogDescription>
    </div>
  );

  if (layout === "mobile") {
    return (
      <motion.div
        key={"mobileScoreboardDialog"}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reducedMotion ? 0 : 0.25 }}
      >
        <div className="max-h-[95dvh] w-[95dvw] max-w-xl overflow-y-auto rounded-lg border-2 border-lightGreen bg-gradient-to-br from-green-800 to-green-850 p-4 text-lightGreen shadow-md">
          {dialogHeading}

          {scoreboardMetadata?.playerRoundDetails && currentPlayerStats && (
            <div className="baseVertFlex h-full gap-4 tablet:gap-8">
              <div className="baseFlex w-full !items-start !justify-between">
                <div className="text-xl font-semibold">Scoreboard</div>

                <div className="baseVertFlex !items-end text-sm opacity-80">
                  <div>Round {gameData.currentRound}</div>
                  <div>Goal: {roomConfig.pointsToWin} points</div>
                </div>
              </div>

              {/* player totals */}
              <div className="baseVertFlex w-full gap-1">
                <div
                  style={{
                    gridTemplateColumns: "50px auto 50px",
                  }}
                  // order is -2 since player's "rankInRoom" value initializes at -1
                  // when the game starts
                  className="order-[-2] grid w-full max-w-md place-items-center"
                >
                  <FaTrophy className="mr-2 size-4 text-lightGreen" />
                  <div className="font-semibold">Player</div>
                  <div className="mr-2 font-semibold">Total</div>
                </div>

                <motion.div
                  ref={observePlayerScores}
                  layoutScroll
                  onScroll={(event) =>
                    updatePlayerScoresFade(event.currentTarget)
                  }
                  role="group"
                  aria-label="Player scores"
                  className={`${styles.playerScores} max-h-[min(11rem,24dvh)] w-full overflow-y-auto`}
                >
                  <div className="baseVertFlex w-full gap-2">
                    {rankedPlayers.map((player) => (
                      <motion.button
                        type="button"
                        aria-pressed={selectedPlayerID === player.playerID}
                        key={player.playerID}
                        onClick={() => selectPlayer(player.playerID)}
                        layout="position"
                        transition={{ layout: rankTransition }}
                        style={{
                          gridTemplateColumns: "50px auto 50px",
                          backgroundColor:
                            playerColorVariants[player.playerID]?.baseColor,
                          color:
                            playerColorVariants[player.playerID]?.textColor,
                          boxShadow:
                            selectedPlayerID === player.playerID
                              ? // white box shadow
                                "inset 0px 0px 1px 1px rgba(255, 255, 255, 1)"
                              : "inset 0px 0px 0px 0px rgba(0,0,0,1)",
                          zIndex:
                            player.oldRanking !== player.newRanking ? 1 : 0,
                        }}
                        className="relative grid w-full max-w-md shrink-0 cursor-pointer rounded-md"
                      >
                        <div className="baseFlex h-8 w-[50px]">
                          <div className="baseFlex h-8 w-[25px] !justify-start">
                            {ranking[
                              showNewRankings
                                ? player.newRanking
                                : player.oldRanking
                            ] ?? "-"}
                          </div>
                        </div>

                        <div className="baseVertFlex h-8 w-full gap-2 p-2 font-semibold">
                          <span>
                            <PlayerName
                              player={playerMetadata[player.playerID]}
                              iconAlignment="center"
                            />
                          </span>
                        </div>

                        <div className="baseFlex h-8 w-[50px]">
                          <div className="baseFlex h-8 w-[25px] !justify-end">
                            <AnimatedNumbers
                              value={
                                animateTotalValue
                                  ? player.newScore
                                  : player.oldScore
                              }
                              padding={10}
                              fontSize={16}
                            />
                          </div>
                        </div>
                      </motion.button>
                    ))}
                  </div>
                </motion.div>
              </div>

              <div className="w-full max-w-md">
                <div
                  key={
                    scoreboardMetadata.playerRoundDetails[selectedPlayerID]
                      ?.playerID
                  }
                  className="baseVertFlex w-full"
                >
                  <div
                    style={{
                      backgroundColor:
                        playerColorVariants[
                          scoreboardMetadata.playerRoundDetails[
                            selectedPlayerID
                          ]!.playerID
                        ]?.baseColor ?? "white",
                      color:
                        playerColorVariants[
                          scoreboardMetadata.playerRoundDetails[
                            selectedPlayerID
                          ]!.playerID
                        ]?.textColor ?? "black",
                    }}
                    className="w-full rounded-t-md px-2 py-1.5 text-center text-sm font-semibold"
                  >
                    Score breakdown
                  </div>

                  {/* anim. scores + cards */}
                  <div
                    style={{
                      backgroundColor:
                        playerColorVariants[
                          scoreboardMetadata.playerRoundDetails[
                            selectedPlayerID
                          ]!.playerID
                        ]?.animatedCardsBackgroundColor ?? "white",
                      color:
                        playerColorVariants[
                          scoreboardMetadata.playerRoundDetails[
                            selectedPlayerID
                          ]!.playerID
                        ]?.textColor ?? "black",
                    }}
                    className="relative z-[1] flex w-full overflow-hidden"
                  >
                    <div
                      style={{
                        backgroundColor:
                          playerColorVariants[
                            scoreboardMetadata.playerRoundDetails[
                              selectedPlayerID
                            ]!.playerID
                          ]?.pointsBackgroundColor ?? "white",
                      }}
                      className="baseVertFlex bg-opacity-30 z-[3] w-full gap-2 bg-black p-2"
                    >
                      <div className="flex w-full items-center justify-between gap-4 px-3 text-sm leading-5 whitespace-nowrap">
                        Cards played
                        <div className="baseFlex w-10 !justify-end">
                          <div
                            style={{
                              opacity: animateCardsPlayedValue ? 1 : 0,
                            }}
                            className="mr-1 transition-opacity"
                          >
                            +
                          </div>
                          <AnimatedNumbers
                            value={
                              animateCardsPlayedValue
                                ? scoreboardMetadata.playerRoundDetails[
                                    selectedPlayerID
                                  ]!.cardsPlayed.length
                                : 0
                            }
                            padding={6}
                            fontSize={14}
                          />
                        </div>
                      </div>

                      <div className="flex w-full items-center justify-between gap-4 px-3 text-sm leading-5 whitespace-nowrap">
                        <SqueakModifierLabel
                          modifier={
                            scoreboardMetadata.playerRoundDetails[
                              selectedPlayerID
                            ]!.squeakModifier
                          }
                        />
                        <div className="baseFlex w-10 !justify-end">
                          <div
                            style={{
                              opacity: animateSqueakModifierValue ? 1 : 0,
                            }}
                            className="mr-1 transition-opacity"
                          >
                            {scoreboardMetadata.playerRoundDetails[
                              selectedPlayerID
                            ]!.squeakModifier > 0
                              ? "+"
                              : ""}
                          </div>
                          <AnimatedNumbers
                            value={
                              animateSqueakModifierValue
                                ? scoreboardMetadata.playerRoundDetails[
                                    selectedPlayerID
                                  ]!.squeakModifier
                                : 0
                            }
                            padding={6}
                            fontSize={14}
                          />
                        </div>
                      </div>

                      <div className="align-center mt-1 flex w-full justify-between gap-4 px-3 font-medium">
                        Total
                        <div className="baseFlex w-12 !justify-end">
                          <AnimatedNumbers
                            value={
                              animateTotalValue
                                ? scoreboardMetadata.playerRoundDetails[
                                    selectedPlayerID
                                  ]!.newScore
                                : scoreboardMetadata.playerRoundDetails[
                                    selectedPlayerID
                                  ]!.oldScore
                            }
                            padding={8}
                            fontSize={16}
                          />
                        </div>
                      </div>
                    </div>

                    <AnimatedCardContainer
                      cards={
                        scoreboardMetadata.playerRoundDetails[selectedPlayerID]!
                          .cardsPlayed
                      }
                      playerID={
                        scoreboardMetadata.playerRoundDetails[selectedPlayerID]!
                          .playerID
                      }
                      animateOnMount={
                        animateOpeningCards && selectedPlayerID === userID
                      }
                      onSlideComplete={finishOpeningCards}
                    />

                    {/* then make widths of animated numbers static, should have 0 layout shift */}
                  </div>

                  {/* ranking */}
                  <div
                    style={{
                      backgroundColor:
                        playerColorVariants[
                          scoreboardMetadata.playerRoundDetails[
                            selectedPlayerID
                          ]!.playerID
                        ]?.baseColor ?? "white",
                      color:
                        playerColorVariants[
                          scoreboardMetadata.playerRoundDetails[
                            selectedPlayerID
                          ]!.playerID
                        ]?.textColor ?? "black",
                    }}
                    className="grid w-full grid-cols-1 items-center justify-items-center gap-2 rounded-b-md p-2 text-sm"
                  >
                    <AnimatePresence mode={"wait"}>
                      {showNewRankings && (
                        <motion.div
                          key={`newRanking${scoreboardMetadata.playerRoundDetails[selectedPlayerID]!.playerID}`}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.15 }}
                          className="col-start-1 row-start-1 font-semibold drop-shadow-md"
                        >
                          {formatPlace(
                            scoreboardMetadata.playerRoundDetails[
                              selectedPlayerID
                            ]!.newRanking,
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                    <AnimatePresence mode={"wait"}>
                      {!showNewRankings && (
                        <motion.div
                          key={`oldRanking${scoreboardMetadata.playerRoundDetails[selectedPlayerID]!.playerID}`}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.15 }}
                          className="col-start-1 row-start-1 font-semibold drop-shadow-md"
                        >
                          {formatPlace(
                            scoreboardMetadata.playerRoundDetails[
                              selectedPlayerID
                            ]!.oldRanking,
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </div>

              {/* player who won banner */}
              <div
                style={{
                  opacity: showWinningPlayerMessage ? 1 : 0,
                  pointerEvents: showWinningPlayerMessage ? "auto" : "none",
                  backgroundColor:
                    playerColorVariants[
                      scoreboardMetadata.gameWinnerID ??
                        scoreboardMetadata.roundWinnerID
                    ]?.baseColor ?? "black",
                }}
                className="baseFlex relative w-full max-w-sm gap-4 rounded-md px-10 py-3 transition-all duration-300"
              >
                <AnimatePresence>
                  {showConfettiPoppers && (
                    <motion.div
                      initial={{ opacity: 0, width: 0, scale: 0 }}
                      animate={{ opacity: 1, width: "auto", scale: 1 }}
                      exit={{ opacity: 0, width: 0, scale: 0 }}
                      transition={{ duration: 0.2, ease: "easeInOut" }}
                      className="baseFlex absolute top-4 left-2 z-[500]"
                    >
                      {/* left confetti cannon */}
                      <Image
                        ref={leftConfettiCannonRef}
                        style={{
                          filter:
                            "drop-shadow(rgba(0,0,0, 0.10) 0px 0px 0.5rem)",
                          transform: leftCannonTransform,
                        }}
                        className="h-6 w-6 transition-all"
                        src={confettiPopper}
                        alt={"left celebratory confetti cannon"}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="baseFlex gap-4">
                  <PlayerIcon
                    avatarPath={
                      playerMetadata[
                        scoreboardMetadata.gameWinnerID ??
                          scoreboardMetadata.roundWinnerID
                      ]?.avatarPath ?? "/avatars/rabbit.svg"
                    }
                    borderColor={
                      playerMetadata[
                        scoreboardMetadata.gameWinnerID ??
                          scoreboardMetadata.roundWinnerID
                      ]?.color ?? "oklch(64.02% 0.171 15.38)"
                    }
                    size={"2.25rem"}
                    avatarPadding="0.35rem"
                  />
                  <div
                    style={{
                      color:
                        playerColorVariants[
                          scoreboardMetadata.gameWinnerID ??
                            scoreboardMetadata.roundWinnerID
                        ]?.textColor ?? "black",
                    }}
                    className="text-center text-sm font-medium"
                  >
                    <PlayerName
                      iconAlignment="center"
                      player={
                        playerMetadata[
                          scoreboardMetadata.gameWinnerID ??
                            scoreboardMetadata.roundWinnerID
                        ]
                      }
                    />
                    {` won the ${
                      scoreboardMetadata.gameWinnerID ? "game" : "round"
                    }!`}
                  </div>
                </div>

                {/* right confetti cannon */}
                <AnimatePresence>
                  {showConfettiPoppers && (
                    <motion.div
                      initial={{ opacity: 0, width: 0, scale: 0 }}
                      animate={{ opacity: 1, width: "auto", scale: 1 }}
                      exit={{ opacity: 0, width: 0, scale: 0 }}
                      transition={{ duration: 0.2, ease: "easeInOut" }}
                      className="baseFlex absolute top-4 right-2 z-[500]"
                    >
                      <Image
                        ref={rightConfettiCannonRef}
                        style={{
                          filter:
                            "drop-shadow(rgba(0,0,0, 0.10) 0px 0px 0.5rem)",
                          transform: rightCannonTransform,
                        }}
                        className="h-6 w-6 transition-all"
                        src={confettiPopper}
                        alt={"right celebratory confetti cannon"}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div
                style={{
                  opacity: showActionArea ? 1 : 0,
                  pointerEvents: showActionArea ? "auto" : "none",
                }}
                className="baseFlex gap-2 transition-all"
              >
                {userID === roomConfig.hostUserID && (
                  <AnimatePresence mode="wait">
                    {!showCountdown ? (
                      <motion.div
                        key={"waitingForHostToStart"}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.5 }}
                        onPointerEnter={() => {
                          setHoveringOnHostActionButton(true);
                        }}
                        onPointerLeave={() => {
                          setHoveringOnHostActionButton(false);
                        }}
                        onPointerCancel={() => {
                          setHoveringOnHostActionButton(false);
                        }}
                        className="baseFlex"
                      >
                        <Button
                          disabled={hostActionButtonText === "Loading"}
                          onClick={handleHostAction}
                          className="h-11 w-[14rem] text-sm font-medium"
                        >
                          <AnimatePresence mode={"popLayout"} initial={false}>
                            <motion.div
                              key={hostActionButtonText}
                              initial={{ opacity: 0, y: -20 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: 20 }}
                              transition={{
                                duration: 0.25,
                              }}
                              className="baseFlex h-11 w-[14rem] gap-3"
                            >
                              {hostActionButtonText}
                              {hostActionButtonText !== "Loading" && (
                                <BiArrowBack
                                  className={`relative size-4 scale-x-flip transition-all ${hoveringOnHostActionButton ? "translate-x-1" : ""}`}
                                />
                              )}
                              {hostActionButtonText === "Loading" && (
                                <div
                                  className="ml-1 inline-block size-4 animate-spin rounded-full border-[2px] border-darkGreen border-t-transparent text-darkGreen"
                                  role="status"
                                  aria-label="loading"
                                >
                                  <span className="sr-only">Loading...</span>
                                </div>
                              )}
                            </motion.div>
                          </AnimatePresence>
                        </Button>
                      </motion.div>
                    ) : (
                      <motion.div
                        key={"startRoundCountdown"}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.5 }}
                        className="baseFlex h-11 gap-2"
                      >
                        {countdownType === "startRound" ? (
                          <p>Next round starting in</p>
                        ) : (
                          <p>Returning to room in</p>
                        )}
                        <AnimatedNumbers
                          value={countdownValue}
                          fontSize={16}
                          padding={2}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                )}

                {userID !== roomConfig.hostUserID && (
                  <AnimatePresence mode="wait">
                    {!showCountdown ? (
                      <motion.div
                        key={"waitingForHostToStart"}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.5 }}
                        className="!inline-block max-w-64 !items-baseline gap-1"
                      >
                        <div className="inline-block items-baseline text-center">
                          <span>
                            waiting for{" "}
                            <span className="font-semibold">
                              {roomConfig.hostUsername}
                            </span>{" "}
                            to
                            {scoreboardMetadata.gameWinnerID
                              ? " return to room"
                              : " start the next round"}
                          </span>
                          <div className="loadingDots ml-1.5">
                            <div></div>
                            <div></div>
                            <div></div>
                          </div>
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        key={"startRoundCountdown"}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.5 }}
                        className="baseFlex gap-2"
                      >
                        {countdownType === "startRound" ? (
                          <p>Next round starting in</p>
                        ) : (
                          <p>Returning to room in</p>
                        )}
                        <AnimatedNumbers
                          value={countdownValue}
                          fontSize={16}
                          padding={2}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                )}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    );
  }

  const winnerBanner = scoreboardMetadata && (
    <div
      style={{
        opacity: showWinningPlayerMessage ? 1 : 0,
        pointerEvents: showWinningPlayerMessage ? "auto" : "none",
        backgroundColor:
          playerColorVariants[
            scoreboardMetadata.gameWinnerID ?? scoreboardMetadata.roundWinnerID
          ]?.baseColor ?? "black",
      }}
      className={`baseFlex relative gap-3 rounded-md py-3 transition-all duration-300 ${useSplitScoreboard ? "mt-auto w-full px-8 text-center" : "px-16"}`}
    >
      {/* left confetti cannon */}
      <AnimatePresence>
        {showConfettiPoppers && (
          <motion.div
            initial={{ opacity: 0, width: 0, scale: 0 }}
            animate={{ opacity: 1, width: "auto", scale: 1 }}
            exit={{ opacity: 0, width: 0, scale: 0 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            className="baseFlex pointer-events-none absolute inset-y-0 top-1 left-3 z-[500]"
          >
            <Image
              ref={leftConfettiCannonRef}
              style={{
                filter: "drop-shadow(rgba(0,0,0, 0.10) 0px 0px 0.5rem)",
                transform: leftCannonTransform,
              }}
              className="size-6 transition-transform"
              src={confettiPopper}
              alt={"left celebratory confetti cannon"}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <PlayerIcon
        avatarPath={
          playerMetadata[
            scoreboardMetadata.gameWinnerID ?? scoreboardMetadata.roundWinnerID
          ]?.avatarPath ?? "/avatars/rabbit.svg"
        }
        borderColor={
          playerMetadata[
            scoreboardMetadata.gameWinnerID ?? scoreboardMetadata.roundWinnerID
          ]?.color ?? "oklch(64.02% 0.171 15.38)"
        }
        size={"2.25rem"}
        avatarPadding="0.35rem"
      />
      <div
        style={{
          color:
            playerColorVariants[
              scoreboardMetadata.gameWinnerID ??
                scoreboardMetadata.roundWinnerID
            ]?.textColor ?? "black",
        }}
        className={
          useSplitScoreboard
            ? "min-w-0 text-sm font-medium break-words"
            : "text-lg font-medium"
        }
      >
        <PlayerName
          iconAlignment="center"
          player={
            playerMetadata[
              scoreboardMetadata.gameWinnerID ??
                scoreboardMetadata.roundWinnerID
            ]
          }
        />
        {` won the ${scoreboardMetadata.gameWinnerID ? "game" : "round"}!`}
      </div>

      {/* right confetti cannon */}
      <AnimatePresence>
        {showConfettiPoppers && (
          <motion.div
            initial={{ opacity: 0, width: 0, scale: 0 }}
            animate={{ opacity: 1, width: "auto", scale: 1 }}
            exit={{ opacity: 0, width: 0, scale: 0 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            className="baseFlex pointer-events-none absolute inset-y-0 top-1 right-3 z-[500]"
          >
            <Image
              ref={rightConfettiCannonRef}
              style={{
                filter: "drop-shadow(rgba(0,0,0, 0.10) 0px 0px 0.5rem)",
                transform: rightCannonTransform,
              }}
              className="size-6 transition-transform"
              src={confettiPopper}
              alt={"right celebratory confetti cannon"}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  return (
    <motion.div
      key={"tabletPlusScoreboardDialog"}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.25 }}
    >
      <div
        className={`max-h-[95dvh] w-[95dvw] overflow-y-auto rounded-lg border-2 border-lightGreen bg-gradient-to-br from-green-800 to-green-850 p-4 text-lightGreen shadow-md ${desktopWidth}`}
      >
        {dialogHeading}

        {scoreboardMetadata?.playerRoundDetails && (
          <div className="baseVertFlex relative h-full gap-2 tablet:gap-6">
            <header className="flex w-full items-center justify-between gap-3">
              <div className="text-2xl font-semibold">Scoreboard</div>
              <div className="flex items-center gap-2 whitespace-nowrap opacity-80">
                <span>Round {gameData.currentRound}</span>
                <span
                  aria-hidden="true"
                  className="h-4 w-px bg-lightGreen/50"
                />
                <span>Goal: {roomConfig.pointsToWin}</span>
              </div>
            </header>

            <div
              className={
                useSplitScoreboard
                  ? "grid w-full grid-cols-[minmax(0,1fr)_18rem] gap-4"
                  : "baseFlex h-full max-h-[400px] w-full gap-2 xl:gap-4"
              }
            >
              {useSplitScoreboard && (
                <div className="flex min-w-0 flex-col gap-3">
                  <div
                    className="flex flex-col gap-1"
                    role="group"
                    aria-label="Player scores"
                  >
                    <div className="grid grid-cols-[3rem_minmax(0,1fr)_3rem] items-center gap-2 px-2 pb-1 text-sm font-semibold">
                      <span>
                        <FaTrophy
                          aria-hidden="true"
                          className="mx-auto size-4"
                        />
                        <span className="sr-only">Rank</span>
                      </span>
                      <span>Player</span>
                      <span className="text-right">Total</span>
                    </div>
                    {rankedPlayers.map((player) => (
                      <motion.button
                        key={player.playerID}
                        type="button"
                        aria-pressed={selectedPlayerID === player.playerID}
                        onClick={() => selectPlayer(player.playerID)}
                        layout="position"
                        transition={{ layout: rankTransition }}
                        style={{
                          backgroundColor:
                            playerColorVariants[player.playerID]?.baseColor,
                          color:
                            playerColorVariants[player.playerID]?.textColor,
                        }}
                        className="grid min-h-8 grid-cols-[3rem_minmax(0,1fr)_3rem] items-center gap-2 rounded-md px-2 text-left text-sm font-semibold hover:brightness-110 aria-pressed:ring-1 aria-pressed:ring-white aria-pressed:ring-inset"
                      >
                        <span className="text-center">
                          {ranking[
                            showNewRankings
                              ? player.newRanking
                              : player.oldRanking
                          ] ?? "-"}
                        </span>
                        <span className="truncate">
                          <PlayerName
                            player={playerMetadata[player.playerID]}
                            iconAlignment="center"
                          />
                        </span>
                        <span className="text-right tabular-nums">
                          {animateTotalValue
                            ? player.newScore
                            : player.oldScore}
                        </span>
                      </motion.button>
                    ))}
                  </div>
                  {winnerBanner}
                </div>
              )}
              {(useSplitScoreboard
                ? rankedPlayers.filter(
                    (player) => player.playerID === selectedPlayerID,
                  )
                : rankedPlayers
              ).map((player) => (
                <motion.div
                  key={player.playerID}
                  role="group"
                  aria-label={`${playerMetadata[player.playerID]?.username ?? "Player"} score breakdown`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  layout={useSplitScoreboard ? false : "position"}
                  transition={{
                    duration: useSplitScoreboard ? 0.15 : 0.75,
                    layout: rankTransition,
                  }}
                  style={{
                    backgroundColor:
                      playerColorVariants[player.playerID]?.baseColor ??
                      "white",
                  }}
                  className="baseVertFlex h-full w-full max-w-md min-w-0 rounded-md shadow-md"
                >
                  {/* avatar + username */}
                  <div className="baseVertFlex w-full gap-2 pt-3 pb-1 font-semibold">
                    <PlayerIcon
                      avatarPath={
                        playerMetadata[player.playerID]?.avatarPath ??
                        "/avatars/rabbit.svg"
                      }
                      borderColor={
                        playerMetadata[player.playerID]?.color ??
                        "oklch(64.02% 0.171 15.38)"
                      }
                      size={"3rem"}
                    />
                    <div
                      style={{
                        color:
                          playerColorVariants[player.playerID]?.textColor ??
                          "black",
                      }}
                    >
                      <PlayerName
                        player={playerMetadata[player.playerID]}
                        iconAlignment="center"
                      />
                    </div>
                  </div>

                  {/* anim. scores + cards */}
                  <div
                    style={{
                      backgroundColor:
                        playerColorVariants[player.playerID]
                          ?.animatedCardsBackgroundColor ?? "white",
                      color:
                        playerColorVariants[player.playerID]?.textColor ??
                        "black",
                    }}
                    className="relative z-[1] flex h-full w-full flex-col overflow-hidden"
                  >
                    <div
                      style={{
                        backgroundColor:
                          playerColorVariants[player.playerID]
                            ?.pointsBackgroundColor ?? "white",
                      }}
                      className="baseVertFlex bg-opacity-30 z-[3] w-full bg-black p-2 xl:px-3 2xl:px-5"
                    >
                      <div className="flex w-full items-center justify-between gap-1 text-lg leading-6 whitespace-nowrap">
                        Cards played
                        <div className="baseFlex shrink-0">
                          <div
                            style={{
                              opacity: animateCardsPlayedValue ? 1 : 0,
                            }}
                            className="mr-1 transition-opacity"
                          >
                            +
                          </div>
                          <AnimatedNumbers
                            value={
                              animateCardsPlayedValue
                                ? player.cardsPlayed.length
                                : 0
                            }
                            padding={6}
                            fontSize={18}
                          />
                        </div>
                      </div>

                      <div className="flex w-full items-center justify-between gap-1 text-sm leading-6 whitespace-nowrap">
                        <SqueakModifierLabel modifier={player.squeakModifier} />
                        <div className="baseFlex">
                          <div
                            style={{
                              opacity: animateSqueakModifierValue ? 1 : 0,
                            }}
                            className="mr-1 transition-opacity"
                          >
                            {player.squeakModifier > 0 ? "+" : ""}
                          </div>
                          <AnimatedNumbers
                            value={
                              animateSqueakModifierValue
                                ? player.squeakModifier
                                : 0
                            }
                            padding={6}
                            fontSize={18}
                          />
                        </div>
                      </div>

                      <div className="mt-1 flex w-full items-center justify-between text-xl font-medium">
                        Total
                        <AnimatedNumbers
                          value={
                            animateTotalValue
                              ? player.newScore
                              : player.oldScore
                          }
                          padding={4}
                          fontSize={22}
                        />
                      </div>
                    </div>

                    <AnimatedCardContainer
                      cards={player.cardsPlayed}
                      playerID={player.playerID}
                      animateOnMount={
                        animateOpeningCards && player.playerID === userID
                      }
                      onSlideComplete={finishOpeningCards}
                    />
                  </div>

                  {/* ranking */}
                  <div
                    style={{
                      color:
                        playerColorVariants[player.playerID]?.textColor ??
                        "black",
                    }}
                    className="grid w-full grid-cols-1 items-center justify-items-center gap-2 p-2"
                  >
                    <AnimatePresence mode={"wait"}>
                      {showNewRankings && (
                        <motion.div
                          key={`newRanking${player.playerID}`}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.15 }}
                          className="col-start-1 row-start-1 font-semibold drop-shadow-md"
                        >
                          {formatPlace(player.newRanking)}
                        </motion.div>
                      )}
                    </AnimatePresence>
                    <AnimatePresence mode={"wait"}>
                      {!showNewRankings && (
                        <motion.div
                          key={`oldRanking${player.playerID}`}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.15 }}
                          className="col-start-1 row-start-1 font-semibold drop-shadow-md"
                        >
                          {formatPlace(player.oldRanking)}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.div>
              ))}
            </div>

            {!useSplitScoreboard && winnerBanner}

            <div
              style={{
                opacity: showActionArea ? 1 : 0,
                pointerEvents: showActionArea ? "auto" : "none",
              }}
              className="baseFlex gap-2 transition-all"
            >
              {userID === roomConfig.hostUserID && (
                <AnimatePresence mode="wait">
                  {!showCountdown ? (
                    <motion.div
                      key={"waitingForHostToStart"}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.5 }}
                      onPointerEnter={() => {
                        setHoveringOnHostActionButton(true);
                      }}
                      onPointerLeave={() => {
                        setHoveringOnHostActionButton(false);
                      }}
                      onPointerCancel={() => {
                        setHoveringOnHostActionButton(false);
                      }}
                      className="baseFlex"
                    >
                      <Button
                        disabled={hostActionButtonText === "Loading"}
                        onClick={handleHostAction}
                        className="h-11 w-[14rem] font-medium"
                      >
                        <AnimatePresence mode={"popLayout"} initial={false}>
                          <motion.div
                            key={hostActionButtonText}
                            initial={{ opacity: 0, y: -20 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 20 }}
                            transition={{
                              duration: 0.25,
                            }}
                            className="baseFlex h-11 w-[14rem] gap-2"
                          >
                            {hostActionButtonText}
                            {hostActionButtonText !== "Loading" && (
                              <BiArrowBack
                                className={`relative size-4 scale-x-flip transition-all ${hoveringOnHostActionButton ? "translate-x-1" : ""}`}
                              />
                            )}
                            {hostActionButtonText === "Loading" && (
                              <div
                                className="ml-1 inline-block size-4 animate-spin rounded-full border-[2px] border-darkGreen border-t-transparent text-darkGreen"
                                role="status"
                                aria-label="loading"
                              >
                                <span className="sr-only">Loading...</span>
                              </div>
                            )}
                          </motion.div>
                        </AnimatePresence>
                      </Button>
                    </motion.div>
                  ) : (
                    <motion.div
                      key={"startRoundCountdown"}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.5 }}
                      className="baseFlex h-11 gap-2"
                    >
                      {countdownType === "startRound" ? (
                        <p>Next round starting in</p>
                      ) : (
                        <p>Returning to room in</p>
                      )}
                      <AnimatedNumbers
                        value={countdownValue}
                        fontSize={16}
                        padding={2}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              )}

              {userID !== roomConfig.hostUserID && (
                <AnimatePresence mode="wait">
                  {!showCountdown ? (
                    <motion.div
                      key={"waitingForHostToStart"}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.5 }}
                      className="!inline-block !items-baseline gap-1"
                    >
                      <div className="inline-block items-baseline text-center">
                        <span>
                          waiting for{" "}
                          <span className="font-semibold">
                            {roomConfig.hostUsername}
                          </span>{" "}
                          to
                          {scoreboardMetadata.gameWinnerID
                            ? " return to room"
                            : " start the next round"}
                        </span>
                        <div className="loadingDots ml-1.5">
                          <div></div>
                          <div></div>
                          <div></div>
                        </div>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key={"startRoundCountdown"}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.5 }}
                      className="baseFlex gap-2"
                    >
                      {countdownType === "startRound" ? (
                        <p>Next round starting in</p>
                      ) : (
                        <p>Returning to room in</p>
                      )}
                      <AnimatedNumbers
                        value={countdownValue}
                        fontSize={16}
                        padding={2}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              )}
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}

export default Scoreboard;
