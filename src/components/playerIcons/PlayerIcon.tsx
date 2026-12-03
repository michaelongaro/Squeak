import { useRef, useState, type CSSProperties } from "react";
import { socket } from "~/lib/socket";
import { motion } from "framer-motion";
import { useUserIDContext } from "../../context/UserIDContext";
import { useRoomStoreFields } from "../../context/RoomContext";
import { type IRoomPlayer } from "~/types/socket";
import { AiOutlinePlus, AiOutlineClose } from "react-icons/ai";
import { FaCrown } from "react-icons/fa6";
import { FiCheck } from "react-icons/fi";
import { Button } from "~/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { Sheet, SheetTrigger, SheetContent } from "~/components/ui/sheet";
import { FiMail } from "react-icons/fi";
import PlayerName, { getPlayerDisplayName } from "./PlayerName";

const SIZE_DUR = 0.2;
const FADE_DUR = 0.2;

interface IPlayerIcon {
  avatarPath?: string;
  borderColor?: string;
  size: string;
  username?: string;
  truncateUsername?: boolean;
  playerID?: string;
  showAddFriendButton?: boolean;
  showRemovePlayerFromRoomButton?: boolean;
  onlineStatus?: boolean;
  playerMetadata?: IRoomPlayer;
  showBotDifficulty?: boolean;
  roomHostIsRendering?: boolean;
  playerIsHost?: boolean;
  style?: CSSProperties;
  transparentBackground?: boolean;
  forWhilePlayingSheet?: boolean;
  animatePresence?: boolean;
  animateLayout?: boolean;
}

function PlayerIcon({
  avatarPath,
  borderColor,
  size,
  truncateUsername,
  showAddFriendButton,
  playerID,
  showRemovePlayerFromRoomButton,
  onlineStatus,
  playerMetadata,
  username = playerMetadata?.username ?? "",
  showBotDifficulty,
  roomHostIsRendering,
  playerIsHost,
  style,
  transparentBackground,
  forWhilePlayingSheet,
  animatePresence,
  animateLayout = true,
}: IPlayerIcon) {
  const userID = useUserIDContext();
  const namedPlayer = { username, botDifficulty: playerMetadata?.botDifficulty };

  const { roomConfig, viewportLabel } = useRoomStoreFields((state) => ({
    roomConfig: state.roomConfig,
    viewportLabel: state.viewportLabel,
  }));

  const [friendInviteSent, setFriendInviteSent] = useState(false);
  const [kickTooltip, setKickTooltip] = useState<"hint" | "confirm" | null>(null);
  const kickButtonRef = useRef<HTMLButtonElement>(null);
  const [sendFriendInviteSheetOpen, setSendFriendInviteSheetOpen] =
    useState(false);

  const isMobile = viewportLabel.includes("mobile");
  const expandedMargin = animatePresence
    ? isMobile
      ? "1rem"
      : "0 1rem"
    : "0";

  return (
    <>
      {avatarPath && borderColor && (
        <motion.div
          key={`playerIcon${playerID}`}
          layout={animateLayout ? "position" : undefined}
          // layout-affecting animation (size + margin)
          initial={{
            width: animatePresence ? 0 : "auto",
            height: animatePresence ? 0 : "auto",
            margin: animatePresence ? expandedMargin : 0,
          }}
          animate={{
            width: "auto",
            height: "auto",
            margin: expandedMargin,
            transition: {
              width: { duration: SIZE_DUR, ease: "easeOut" },
              height: { duration: SIZE_DUR, ease: "easeOut" },
              margin: { duration: SIZE_DUR, ease: "easeOut" },
            },
          }}
          exit={{
            width: 0,
            height: 0,
            margin: 0,
            transition: {
              // wait for inner fade to finish, then collapse size
              width: { duration: SIZE_DUR, ease: "easeOut", delay: FADE_DUR },
              height: { duration: SIZE_DUR, ease: "easeOut", delay: FADE_DUR },
              margin: { duration: SIZE_DUR, ease: "easeOut", delay: FADE_DUR },
            },
          }}
          style={{
            ...style,
          }}
          className={`baseVertFlex shrink-0 ${
            forWhilePlayingSheet ? "text-darkGreen" : "text-lightGreen"
          }`}
        >
          <motion.div
            initial={{
              opacity: 0,
              scale: 0.85,
            }}
            animate={{
              opacity: 1,
              scale: 1,
              transition: {
                // size first, then reveal
                delay: animatePresence ? 0.25 : 0,
                duration: 0.12,
                ease: "easeOut",
              },
            }}
            exit={{
              opacity: 0,
              scale: 0.85,
              transition: {
                // hide immediately
                duration: 0.12,
                ease: "easeOut",
              },
            }}
            className="baseVertFlex"
          >
            <div
              style={{
                outline: `4px solid ${borderColor}`,
                backgroundColor: transparentBackground
                  ? "transparent"
                  : "rgba(255, 255, 255, 0.8)",
              }}
              className="relative rounded-[50%] bg-opacity-80"
            >
              <img
                style={{
                  width: size,
                  height: size,
                }}
                className="p-2"
                src={avatarPath}
                alt={"Player Icon"}
                draggable="false"
              />

              {showAddFriendButton && (
                <>
                  {isMobile ? (
                    <div className="absolute left-0 top-0 h-0 w-0">
                      <Sheet
                        open={sendFriendInviteSheetOpen}
                        onOpenChange={(open) => {
                          if (!open) setSendFriendInviteSheetOpen(false);
                        }}
                      >
                        <SheetTrigger asChild>
                          <Button
                            variant={"secondary"}
                            disabled={friendInviteSent}
                            className="absolute left-[-1rem] top-[-0.75rem] h-[30px] w-[30px] rounded-[50%] p-0"
                            onClick={() => {
                              setSendFriendInviteSheetOpen(true);
                            }}
                          >
                            {friendInviteSent ? (
                              <FiCheck size={"1rem"} />
                            ) : (
                              <AiOutlinePlus size={"1rem"} />
                            )}
                          </Button>
                        </SheetTrigger>
                        <SheetContent>
                          <div className="baseVertFlex gap-4 p-4">
                            <p className="max-w-64 text-center text-lg text-darkGreen">
                              Send friend invite to &ldquo;
                              <PlayerName player={namedPlayer} />&rdquo;?
                            </p>
                            <Button
                              variant={"secondary"}
                              disabled={friendInviteSent}
                              className="gap-2 !px-8"
                              onClick={() => {
                                socket.emit("modifyFriendData", {
                                  action: "sendFriendInvite",
                                  initiatorID: userID,
                                  targetID: playerID,
                                });

                                setFriendInviteSent(true);
                                setTimeout(() => {
                                  setFriendInviteSent(false);
                                  setSendFriendInviteSheetOpen(false);
                                }, 1000);
                              }}
                            >
                              {friendInviteSent ? "Sent!" : "Send"}
                              <FiMail size={"1rem"} />
                            </Button>
                          </div>
                        </SheetContent>
                      </Sheet>
                    </div>
                  ) : (
                    <div className="absolute left-0 top-0 h-0 w-0">
                      <TooltipProvider delayDuration={500}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant={"secondary"}
                              disabled={friendInviteSent}
                              includeMouseEvents
                              className="absolute left-[-1rem] top-[-0.75rem] h-[30px] w-[30px] rounded-[50%] p-0"
                              onClick={() => {
                                socket.emit("modifyFriendData", {
                                  action: "sendFriendInvite",
                                  initiatorID: userID,
                                  targetID: playerID,
                                });

                                setFriendInviteSent(true);
                                setTimeout(() => {
                                  setFriendInviteSent(false);
                                }, 1000);
                              }}
                            >
                              {friendInviteSent ? (
                                <FiCheck size={"1rem"} />
                              ) : (
                                <AiOutlinePlus size={"1rem"} />
                              )}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent
                            side={"bottom"}
                            className="border-2 border-lightGreen bg-gradient-to-br from-green-800 to-green-850 text-lightGreen"
                          >
                            <p>Send friend invite</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </div>
                  )}
                </>
              )}

              {showRemovePlayerFromRoomButton && playerID ? (
                <div
                  className={`absolute top-[-0.75rem] h-0 w-0 ${isMobile ? "left-8" : "right-4"}`}
                  onBlur={() => setKickTooltip(null)}
                  onPointerLeave={(event) => {
                    if (event.pointerType === "mouse") setKickTooltip(null);
                  }}
                >
                  <TooltipProvider delayDuration={500} disableHoverableContent>
                    <Tooltip
                      open={kickTooltip !== null}
                      onOpenChange={(open) => {
                        // Radix closes tooltips on trigger presses. Confirm stays
                        // visible until the next press or an explicit dismissal.
                        setKickTooltip((current) => {
                          if (current === "confirm") return current;
                          return open ? "hint" : null;
                        });
                      }}
                    >
                      <TooltipTrigger asChild>
                        <Button
                          ref={kickButtonRef}
                          type="button"
                          variant="destructive"
                          disabled={!isMobile && friendInviteSent}
                          includeMouseEvents={!isMobile}
                          aria-label={
                            kickTooltip === "confirm"
                              ? "Confirm kick"
                              : "Kick player"
                          }
                          className="absolute right-0 top-0 h-[30px] w-[30px] rounded-[50%] p-0"
                          onClick={() => {
                            if (kickTooltip !== "confirm") {
                              setKickTooltip("confirm");
                              return;
                            }

                            setKickTooltip(null);
                            socket.emit("leaveRoom", {
                              playerID,
                              roomCode: roomConfig.code,
                              playerWasKicked: true,
                            });
                          }}
                        >
                          <AiOutlineClose size="1rem" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent
                        side="bottom"
                        className="pointer-events-none border-2 border-[hsl(0,84%,60%)] bg-[hsl(0,84%,98%)] text-[hsl(0,84%,40%)]"
                        onEscapeKeyDown={() => setKickTooltip(null)}
                        onPointerDownOutside={(event) => {
                          const target = event.detail.originalEvent.target;
                          if (
                            !(target instanceof Node) ||
                            !kickButtonRef.current?.contains(target)
                          ) {
                            setKickTooltip(null);
                          }
                        }}
                      >
                        <p>
                          {kickTooltip === "confirm" ? "Confirm?" : "Kick player"}
                        </p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
              ) : null}

              {onlineStatus !== undefined && (
                <div
                  className={`absolute -bottom-1 -right-1 size-4 rounded-full shadow-xl ${
                    onlineStatus
                      ? "bg-gradient-to-br from-green-500 to-green-700"
                      : "bg-gradient-to-br from-red-500 to-red-700"
                  }`}
                ></div>
              )}
            </div>

            {username && (
              <div
                className={`baseFlex mt-2 gap-1.5 whitespace-nowrap text-nowrap ${truncateUsername ? "mb-[var(--badge-name-margin,0px)]" : ""} ${forWhilePlayingSheet ? "mb-4" : ""}`}
              >
                {playerIsHost && (
                  <FaCrown size={"0.9rem"} className="mb-[0.1rem] shrink-0" />
                )}
                {truncateUsername ? (
                  <span
                    className="relative max-w-28 truncate"
                    title={getPlayerDisplayName(namedPlayer)}
                  >
                    <PlayerName player={namedPlayer} trackBaseline />
                  </span>
                ) : (
                  <span>
                    <PlayerName player={namedPlayer} />
                  </span>
                )}
              </div>
            )}

            {/* difficulty toggle button that rotates through easy, medium, hard, and expert */}
            {showBotDifficulty && playerMetadata?.botDifficulty && (
              <div className="baseVertFlex relative mt-2 w-24 gap-1">
                <div className="baseFlex w-full gap-2">
                  <div
                    className={`h-2 w-full rounded-md transition-all ${forWhilePlayingSheet ? "bg-darkGreen" : "bg-lightGreen"}`}
                  ></div>
                  <div
                    className={`${
                      ["Medium", "Hard", "Expert"].includes(
                        playerMetadata.botDifficulty,
                      )
                        ? `${forWhilePlayingSheet ? "bg-darkGreen" : "bg-lightGreen"}`
                        : `${forWhilePlayingSheet ? "bg-darkGreen/20" : "bg-lightGreen/20"}`
                    } h-2 w-full rounded-md transition-all`}
                  ></div>
                  <div
                    className={`${
                      ["Hard", "Expert"].includes(playerMetadata.botDifficulty)
                        ? `${forWhilePlayingSheet ? "bg-darkGreen" : "bg-lightGreen"}`
                        : `${forWhilePlayingSheet ? "bg-darkGreen/20" : "bg-lightGreen/20"}`
                    } h-2 w-full rounded-md transition-all`}
                  ></div>
                  <div
                    className={`${
                      playerMetadata.botDifficulty === "Expert"
                        ? `${forWhilePlayingSheet ? "bg-darkGreen" : "bg-lightGreen"}`
                        : `${forWhilePlayingSheet ? "bg-darkGreen/20" : "bg-lightGreen/20"}`
                    } h-2 w-full rounded-md transition-all`}
                  ></div>
                </div>

                {roomHostIsRendering ? (
                  <Button
                    variant={"secondary"}
                    onClick={() => {
                      if (!playerID) return;
                      socket.emit("updatePlayerMetadata", {
                        playerID,
                        roomCode: roomConfig.code,
                        newPlayerMetadata: {
                          ...playerMetadata,
                          botDifficulty:
                            playerMetadata.botDifficulty === "Easy"
                              ? "Medium"
                              : playerMetadata.botDifficulty === "Medium"
                                ? "Hard"
                                : playerMetadata.botDifficulty === "Hard"
                                  ? "Expert"
                                  : "Easy",
                        },
                      });
                    }}
                    className="mt-2 h-4 w-20 !px-2 !py-3 text-sm"
                  >
                    {playerMetadata.botDifficulty}
                  </Button>
                ) : (
                  <p className="mt-1 text-sm">{playerMetadata.botDifficulty}</p>
                )}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </>
  );
}

export default PlayerIcon;
