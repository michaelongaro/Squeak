import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { socket } from "~/lib/socket";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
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
import { Drawer, DrawerTrigger, DrawerContent } from "~/components/ui/drawer";
import { FiMail } from "react-icons/fi";
import PlayerName, { getPlayerDisplayName } from "./PlayerName";

interface IPlayerIcon {
  avatarPath?: string;
  borderColor?: string;
  size: string;
  avatarPadding?: string;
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
  animateLayout?: boolean;
}

function PlayerIcon({
  avatarPath,
  borderColor,
  size,
  avatarPadding,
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
  animateLayout = true,
}: IPlayerIcon) {
  const userID = useUserIDContext();
  const namedPlayer = { username, botDifficulty: playerMetadata?.botDifficulty };

  const { roomConfig, viewportLabel } = useRoomStoreFields((state) => ({
    roomConfig: state.roomConfig,
    viewportLabel: state.viewportLabel,
  }));

  const [friendInviteSent, setFriendInviteSent] = useState(false);
  const [kickTooltip, setKickTooltip] = useState({
    open: false,
    confirm: false,
  });
  const [sendFriendInviteDrawerOpen, setSendFriendInviteDrawerOpen] =
    useState(false);

  const isMobile = viewportLabel.includes("mobile");
  const confirmingKick = kickTooltip.open && kickTooltip.confirm;

  function closeKickTooltip() {
    setKickTooltip((current) =>
      current.open ? { ...current, open: false } : current,
    );
  }

  return (
    <>
      {avatarPath && borderColor && (
        <motion.div
          key={`playerIcon${playerID}`}
          layout={animateLayout ? "position" : undefined}
          style={style}
          className={`baseVertFlex max-w-full shrink-0 ${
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
                duration: 0.12,
                ease: "easeOut",
              },
            }}
            exit={{
              opacity: 0,
              scale: 0.85,
              transition: {
                duration: 0.12,
                ease: "easeOut",
              },
            }}
            className="baseVertFlex max-w-full"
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
                  padding: avatarPadding,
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
                      <Drawer
                        open={sendFriendInviteDrawerOpen}
                        onOpenChange={setSendFriendInviteDrawerOpen}
                      >
                        <DrawerTrigger
                          render={
                            <Button
                              variant={"secondary"}
                              disabled={friendInviteSent}
                              className="absolute left-[-1rem] top-[-0.75rem] h-[30px] w-[30px] rounded-[50%] p-0"
                              aria-label="Send friend invite"
                            >
                              {friendInviteSent ? (
                                <FiCheck size={"1rem"} />
                              ) : (
                                <AiOutlinePlus size={"1rem"} />
                              )}
                            </Button>
                          }
                        />
                        <DrawerContent title="Send friend invite">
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
                                  setSendFriendInviteDrawerOpen(false);
                                }, 1000);
                              }}
                            >
                              {friendInviteSent ? "Sent!" : "Send"}
                              <FiMail size={"1rem"} />
                            </Button>
                          </div>
                        </DrawerContent>
                      </Drawer>
                    </div>
                  ) : (
                    <div className="absolute left-0 top-0 h-0 w-0">
                      <TooltipProvider delay={500}>
                        <Tooltip>
                          <TooltipTrigger
                            aria-label="Send friend invite"
                            render={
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
                            }
                          />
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
                  onBlur={closeKickTooltip}
                  onPointerLeave={(event) => {
                    if (event.pointerType === "mouse") closeKickTooltip();
                  }}
                >
                  <Tooltip
                    open={kickTooltip.open}
                    disableHoverablePopup
                    onOpenChange={(open) => {
                      if (open) {
                        setKickTooltip((current) =>
                          current.open
                            ? current
                            : { open: true, confirm: false },
                        );
                      } else {
                        closeKickTooltip();
                      }
                    }}
                  >
                    <TooltipTrigger
                      delay={0}
                      closeOnClick={false}
                      render={
                        <Button
                          type="button"
                          variant="destructive"
                          disabled={!isMobile && friendInviteSent}
                          aria-label={
                            confirmingKick
                              ? "Confirm kick"
                              : "Kick player"
                          }
                          className="absolute right-0 top-0 h-[30px] w-[30px] rounded-[50%] p-0"
                          onClick={() => {
                            if (!confirmingKick) {
                              setKickTooltip({ open: true, confirm: true });
                              return;
                            }

                            closeKickTooltip();
                            socket.emit("leaveRoom", {
                              playerID,
                              roomCode: roomConfig.code,
                              playerWasKicked: true,
                            });
                          }}
                        >
                          <AiOutlineClose size="1rem" />
                        </Button>
                      }
                    />
                    <TooltipContent
                      side="bottom"
                      className="pointer-events-none border-2 border-[hsl(0,84%,60%)] bg-[hsl(0,84%,98%)] text-[hsl(0,84%,40%)]"
                    >
                      <KickTooltipLabel confirm={kickTooltip.confirm} />
                    </TooltipContent>
                  </Tooltip>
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
                className={`baseFlex mt-2 max-w-full gap-1.5 whitespace-nowrap text-nowrap ${truncateUsername ? "mb-[var(--badge-name-margin,0px)]" : ""} ${forWhilePlayingSheet ? "mb-4" : ""}`}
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

function KickTooltipLabel({ confirm }: { confirm: boolean }) {
  const kickLabelRef = useRef<HTMLSpanElement>(null);
  const confirmLabelRef = useRef<HTMLSpanElement>(null);
  const labelRef = confirm ? confirmLabelRef : kickLabelRef;
  const [width, setWidth] = useState<number>();
  const reduceMotion = useReducedMotion();

  useLayoutEffect(() => {
    const label = labelRef.current;
    if (!label) return;

    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(label);
    return () => observer.disconnect();
  }, [labelRef]);

  return (
    <div
      className="grid grid-cols-1 transition-[width] duration-200 ease-in-out motion-reduce:transition-none"
      style={{ width }}
    >
      <AnimatePresence initial={false}>
        <motion.span
          key={confirm ? "confirm" : "kick"}
          ref={labelRef}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeInOut" }}
          className="col-start-1 row-start-1 w-max justify-self-center whitespace-nowrap"
        >
          {confirm ? "Confirm?" : "Kick player"}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

export default PlayerIcon;
