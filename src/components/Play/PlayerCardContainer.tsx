import { useContext, useState, useEffect, useRef } from "react";
import { socket } from "~/lib/socket";
import { useUserIDContext } from "../../context/UserIDContext";
import { useRoomStoreFields } from "../../context/RoomContext";
import Card from "./Card";
import { FaRedoAlt } from "react-icons/fa";
import classes from "./PlayerCardContainer.module.css";
import playClasses from "./Play.module.css";
import { type IGetBoxShadowStyles } from "./Board";
import TablePlayerIcon from "./TablePlayerIcon";
import { AnimatePresence, motion } from "framer-motion";
import { IoSettingsSharp } from "react-icons/io5";
import Buzzer from "./Buzzer";
import StaticCard from "~/components/Play/StaticCard";
import { DrawerTrigger } from "~/components/ui/drawer";
import { SettingsDrawerContext } from "~/components/drawers/SettingsDrawerContext";
interface IPlayerCardContainer {
  cardContainerClass: string | undefined;
}

const squeakPileClasses = [
  classes.squeakHand0,
  classes.squeakHand1,
  classes.squeakHand2,
  classes.squeakHand3,
];

function PlayerCardContainer({ cardContainerClass }: IPlayerCardContainer) {
  const userID = useUserIDContext();
  const settingsDrawer = useContext(SettingsDrawerContext);

  const {
    mirrorPlayerContainer,
    roomConfig,
    playerMetadata,
    gameData,
    holdingASqueakCard,
    hoveredSqueakStack,
    holdingADeckCard,
    proposedCardBoxShadow,
    decksAreBeingRotated,
    setDecksAreBeingRotated,
    originIndexForHeldSqueakCard,
    firstHeldSqueakCardIndex,
    setHoldingADeckCard,
    setOriginIndexForHeldSqueakCard,
    setHoldingASqueakCard,
    setHoveredSqueakStack,
    squeakStackDragAlterations,
    setHoveredCell,
    currentPlayerIsDrawingFromDeck,
    setCurrentPlayerIsDrawingFromDeck,
    fallbackPlayerIsDrawingFromDeckTimerIdRef,
    cardsBeingMovedProgrammatically,
    viewportLabel,
    showPreFirstDeckDrawPulse,
  } = useRoomStoreFields((state) => ({
    mirrorPlayerContainer: state.mirrorPlayerContainer,
    roomConfig: state.roomConfig,
    playerMetadata: state.playerMetadata,
    gameData: state.gameData,
    holdingASqueakCard: state.holdingASqueakCard,
    hoveredSqueakStack: state.hoveredSqueakStack,
    holdingADeckCard: state.holdingADeckCard,
    proposedCardBoxShadow: state.proposedCardBoxShadow,
    decksAreBeingRotated: state.decksAreBeingRotated,
    setDecksAreBeingRotated: state.setDecksAreBeingRotated,
    originIndexForHeldSqueakCard: state.originIndexForHeldSqueakCard,
    firstHeldSqueakCardIndex: state.holdingASqueakCard
      ? state.heldSqueakStackLocation?.[userID]?.squeakStack[1]
      : undefined,
    setHoldingADeckCard: state.setHoldingADeckCard,
    setOriginIndexForHeldSqueakCard: state.setOriginIndexForHeldSqueakCard,
    setHoldingASqueakCard: state.setHoldingASqueakCard,
    setHoveredSqueakStack: state.setHoveredSqueakStack,
    squeakStackDragAlterations: state.squeakStackDragAlterations,
    setHoveredCell: state.setHoveredCell,
    currentPlayerIsDrawingFromDeck: state.currentPlayerIsDrawingFromDeck,
    setCurrentPlayerIsDrawingFromDeck: state.setCurrentPlayerIsDrawingFromDeck,
    fallbackPlayerIsDrawingFromDeckTimerIdRef:
      state.fallbackPlayerIsDrawingFromDeckTimerIdRef,
    cardsBeingMovedProgrammatically: state.cardsBeingMovedProgrammatically,
    viewportLabel: state.viewportLabel,
    showPreFirstDeckDrawPulse: state.showPreFirstDeckDrawPulse,
  }));

  const [hoveringOverDeck, setHoveringOverDeck] = useState(false);
  const [pointerDownOnDeck, setPointerDownOnDeck] = useState(false);
  const deckPress = useRef({ held: false, animating: false });

  const allowDeckHoverEffect = !viewportLabel.includes("mobile");

  function releaseDeckPress() {
    deckPress.current.held = false;
    // A quick tap must reach the pressed scale before it can animate back out.
    if (!deckPress.current.animating) setPointerDownOnDeck(false);
  }

  useEffect(() => {
    if (!holdingADeckCard && !holdingASqueakCard) {
      setHoveredCell(null);
      setHoveredSqueakStack(null);
    }
  }, [
    holdingADeckCard,
    holdingASqueakCard,
    setHoveredCell,
    setHoveredSqueakStack,
  ]);

  function pointerMoveHandler(clientX: number, clientY: number) {
    if (userID === null || (!holdingADeckCard && !holdingASqueakCard)) return;

    const squeakHand0 = document
      .getElementById(`${userID}squeakHand0`)
      ?.getBoundingClientRect();
    const squeakHand1 = document
      .getElementById(`${userID}squeakHand1`)
      ?.getBoundingClientRect();
    const squeakHand2 = document
      .getElementById(`${userID}squeakHand2`)
      ?.getBoundingClientRect();
    const squeakHand3 = document
      .getElementById(`${userID}squeakHand3`)
      ?.getBoundingClientRect();

    if (squeakHand0 && squeakHand1 && squeakHand2 && squeakHand3) {
      if (
        clientX > squeakHand0.left &&
        clientX < squeakHand0.right &&
        clientY > squeakHand0.top &&
        clientY < squeakHand0.bottom
      ) {
        setHoveredSqueakStack(0);
      } else if (
        clientX > squeakHand1.left &&
        clientX < squeakHand1.right &&
        clientY > squeakHand1.top &&
        clientY < squeakHand1.bottom
      ) {
        setHoveredSqueakStack(1);
      } else if (
        clientX > squeakHand2.left &&
        clientX < squeakHand2.right &&
        clientY > squeakHand2.top &&
        clientY < squeakHand2.bottom
      ) {
        setHoveredSqueakStack(2);
      } else if (
        clientX > squeakHand3.left &&
        clientX < squeakHand3.right &&
        clientY > squeakHand3.top &&
        clientY < squeakHand3.bottom
      ) {
        setHoveredSqueakStack(3);
      } else {
        setHoveredSqueakStack(null);
      }
    }
  }

  function getBoxShadowStyles({
    id,
    squeakStackIdx,
  }: IGetBoxShadowStyles): string {
    if (holdingADeckCard || holdingASqueakCard) {
      return `0px 0px 4px ${
        hoveredSqueakStack !== originIndexForHeldSqueakCard &&
        hoveredSqueakStack === squeakStackIdx
          ? "4px"
          : "2px"
      } rgba(184,184,184,1)`;
    } else if (proposedCardBoxShadow?.id === id) {
      return proposedCardBoxShadow.boxShadowValue;
    }

    return "none";
  }

  return (
    <div
      id={"playerContainer"}
      className={`${cardContainerClass} relative w-full rounded-md tablet:pr-8`}
      onMouseMove={(e) => pointerMoveHandler(e.clientX, e.clientY)}
      onTouchMove={(e) => {
        if (e.touches.length > 0) {
          const touch = e.touches[0];
          if (!touch) return;
          pointerMoveHandler(touch.clientX, touch.clientY);
        }
      }}
    >
      {userID && (
        <div
          className={`${
            mirrorPlayerContainer
              ? classes.reversedGridContainer
              : classes.gridContainer
          } bg-gradient-to-br from-green-800 to-green-850 select-none`}
        >
          {gameData?.players[userID]?.squeakHand.map(
            (cards, squeakStackIdx) => {
              const alteration = squeakStackDragAlterations[userID];
              const depthChange =
                alteration?.squeakStackDepthAlterations[squeakStackIdx] ?? 0;
              const movingStack =
                alteration?.draggedStack?.squeakStackIdx === squeakStackIdx
                  ? alteration.draggedStack
                  : undefined;
              const heldIndex =
                squeakStackIdx === originIndexForHeldSqueakCard
                  ? firstHeldSqueakCardIndex
                  : undefined;
              const visibleLength = Math.min(
                heldIndex ?? cards.length,
                cards.length + Math.min(0, depthChange),
              );
              const spacing = 20 - (visibleLength + Math.max(0, depthChange));
              const firstMovingIndex =
                movingStack?.indexWithinStartStack ?? heldIndex;
              const movingSpacing =
                20 - (movingStack?.lengthOfTargetStack ?? cards.length);

              return (
                <div
                  key={`${userID}squeakStack${squeakStackIdx}`}
                  data-round-card
                  className={`${squeakPileClasses[squeakStackIdx]} relative h-full w-[var(--card-width)] select-none`}
                >
                  <div
                    id={`${userID}squeakHand${squeakStackIdx}`}
                    style={{
                      boxShadow: getBoxShadowStyles({
                        id: `${userID}squeakHand${squeakStackIdx}`,
                        squeakStackIdx: -1,
                      }),
                      opacity:
                        hoveredSqueakStack !== originIndexForHeldSqueakCard &&
                        hoveredSqueakStack === squeakStackIdx &&
                        (holdingADeckCard || holdingASqueakCard)
                          ? 0.35
                          : 1,
                      paddingBottom: Math.max(0, (visibleLength - 1) * spacing),
                    }}
                    className={`${classes.squeakPileHighlight} absolute w-full rounded-[0.2rem] select-none`}
                  >
                    {cards.map((card, cardIdx) => (
                      <div
                        key={`${userID}squeakCard${card.suit}${card.value}`}
                        id={`${userID}squeakStack${squeakStackIdx}${cardIdx}`}
                        style={{
                          zIndex:
                            originIndexForHeldSqueakCard === squeakStackIdx
                              ? 150
                              : "auto",
                          top:
                            cardIdx *
                            (firstMovingIndex !== undefined &&
                            cardIdx >= firstMovingIndex
                              ? movingSpacing
                              : spacing),
                          transition: "top 0.25s ease-in-out",
                        }}
                        className={"cardDimensions absolute left-0 select-none"}
                        onPointerDown={() => {
                          setOriginIndexForHeldSqueakCard(squeakStackIdx);
                          setHoldingASqueakCard(true);
                          setHoveredSqueakStack(null);
                        }}
                        onPointerUp={() => {
                          // pointer events fire before the drop event in <Card />,
                          // so just waiting for next event loop tick
                          setTimeout(() => {
                            setHoldingASqueakCard(false);
                            setOriginIndexForHeldSqueakCard(null);
                          }, 0);
                        }}
                      >
                        <Card
                          value={card.value}
                          suit={card.suit}
                          draggable={true}
                          origin={"squeakHand"}
                          squeakStackLocation={[squeakStackIdx, cardIdx]}
                          ownerID={userID}
                          hueRotation={
                            playerMetadata[userID]?.deckHueRotation || 0
                          }
                          startID={`${userID}squeakStack${squeakStackIdx}${cardIdx}`}
                          rotation={0}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              );
            },
          )}

          <div
            id={`${userID}squeakDeck`}
            data-round-deck
            className={`${classes.squeakDeck} baseFlex h-full w-[var(--card-width)] select-none`}
          >
            {gameData.players[userID]!.squeakDeck.length > 0 && (
              <div className="relative h-full w-full">
                {gameData.players[userID]?.squeakDeck.map(
                  (card, squeakDeckIdx) => (
                    <div
                      key={`${userID}squeakDeckCard${card.suit}${card.value}`}
                      style={{
                        bottom: `${squeakDeckIdx * (viewportLabel.includes("mobile") ? 0.15 : 0.3)}px`,
                        zIndex:
                          cardsBeingMovedProgrammatically.squeakDeck.includes(
                            userID,
                          )
                            ? 150 // rendered after squeak hand cards so auto is enough here
                            : 90, // otherwise default to 90 so regular cards fly above this whole deck
                      }}
                      className="absolute left-0 h-full w-full transition-[bottom] select-none"
                    >
                      <Card
                        value={card.value}
                        suit={card.suit}
                        showCardBack={true} // separate state inside overrides this halfway through flip
                        cardBackVariant={
                          playerMetadata[userID]?.cardBackVariant || "Standard"
                        }
                        draggable={false}
                        ownerID={userID}
                        hueRotation={
                          playerMetadata[userID]?.deckHueRotation || 0
                        }
                        startID={`${userID}squeakDeck`}
                        origin={"squeakDeck"}
                        rotation={0}
                      />
                    </div>
                  ),
                )}
              </div>
            )}

            <AnimatePresence mode={"popLayout"}>
              {gameData.players[userID]!.squeakDeck.length === 0 && (
                <Buzzer
                  playerID={userID}
                  roomCode={roomConfig.code}
                  interactive={true}
                />
              )}
            </AnimatePresence>
          </div>

          <div
            id={`${userID}hand`}
            style={{
              zIndex: holdingADeckCard ? 150 : 100,
              opacity: decksAreBeingRotated ? 0 : 1,
            }}
            className={`${classes.playerHand} cardDimensions relative transition-opacity select-none`}
          >
            {gameData.players[userID]?.hand.map(
              (card, handIdx) =>
                card !== null && (
                  <div
                    key={`${userID}handCard${card.suit}${card.value}`}
                    data-round-card
                    style={{
                      bottom: `${handIdx * (viewportLabel.includes("mobile") ? 0.15 : 0.3)}px`,
                    }}
                    className="absolute left-0 transition-[bottom] select-none"
                    onPointerEnter={() => {
                      setHoveringOverDeck(false);
                    }}
                    onPointerDown={() => {
                      if (handIdx === gameData.players[userID]!.hand.length - 1)
                        setHoldingADeckCard(true);
                    }}
                    onPointerUp={() => {
                      // pointer events fire before the drop event in <Card />,
                      // so just waiting for next event loop tick
                      setTimeout(() => {
                        setHoldingADeckCard(false);
                      }, 0);
                    }}
                  >
                    <Card
                      value={card.value}
                      suit={card.suit}
                      draggable={
                        handIdx === gameData.players[userID]!.hand.length - 1
                      }
                      origin={"hand"}
                      ownerID={userID}
                      hueRotation={playerMetadata[userID]?.deckHueRotation || 0}
                      startID={`${userID}hand`}
                      rotation={0}
                    />
                  </div>
                ),
            )}
          </div>

          <div
            data-round-deck
            className={`${classes.playerDeck} cardDimensions relative select-none ${currentPlayerIsDrawingFromDeck ? "z-[100]" : ""}`}
          >
            <AnimatePresence>
              {showPreFirstDeckDrawPulse &&
                gameData?.players[userID]?.hand.length === 0 &&
                gameData?.players[userID]?.deck.length === 35 && (
                  <motion.div
                    key={`animated${userID}DeckPulse`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.5, ease: "easeInOut" }}
                    // fyi: wouldn't render drop-shadow unless a background color was set. seems to never actually be visible though thankfully
                    className="initDeckPulse absolute top-0 left-0 z-0 size-full rounded-none bg-darkGreen select-none"
                  ></motion.div>
                )}
            </AnimatePresence>

            <div
              id={`${userID}deck`}
              style={{
                boxShadow:
                  allowDeckHoverEffect &&
                  hoveringOverDeck &&
                  !holdingADeckCard &&
                  !currentPlayerIsDrawingFromDeck &&
                  !pointerDownOnDeck
                    ? "0px 0px 4px 3px rgba(184,184,184,1)"
                    : "none",
                cursor: currentPlayerIsDrawingFromDeck ? "auto" : "pointer",
                pointerEvents: currentPlayerIsDrawingFromDeck ? "none" : "auto",
                filter: pointerDownOnDeck ? "brightness(0.8)" : "none",
                transition:
                  "box-shadow 150ms cubic-bezier(0.4, 0, 0.2, 1), filter 150ms ease-in-out",
                zIndex: gameData.players[userID]?.deck?.length
                  ? cardsBeingMovedProgrammatically.deck.includes(userID) ||
                    gameData.players[userID]?.deck?.length > 35 // special case for drawing initial squeak stack cards
                    ? 150
                    : 0
                  : 0, // otherwise default to 0 so regular cards fly above this whole deck
              }}
              className="relative h-full w-full rounded-[0.1rem] select-none"
              onPointerEnter={() => {
                if (currentPlayerIsDrawingFromDeck) return;
                if (!allowDeckHoverEffect) return;
                setHoveringOverDeck(true);
              }}
              onPointerLeave={() => {
                setHoveringOverDeck(false);
                releaseDeckPress();
              }}
              onPointerDown={() => {
                deckPress.current.held = true;
                if (!pointerDownOnDeck) {
                  deckPress.current.animating = true;
                  setPointerDownOnDeck(true);
                }
              }}
              onPointerUp={releaseDeckPress}
              onPointerCancel={releaseDeckPress}
              onClick={() => {
                if (currentPlayerIsDrawingFromDeck) return;

                setCurrentPlayerIsDrawingFromDeck(true);
                setHoldingADeckCard(false);

                fallbackPlayerIsDrawingFromDeckTimerIdRef.current = setTimeout(
                  () => {
                    setCurrentPlayerIsDrawingFromDeck(false);
                  },
                  500,
                );

                socket.emit("playerDrawFromDeck", {
                  playerID: userID,
                  roomCode: roomConfig.code,
                });
              }}
            >
              <motion.div
                animate={{ scale: pointerDownOnDeck ? 0.95 : 1 }}
                transition={{ duration: 0.15, ease: "easeInOut" }}
                onAnimationComplete={() => {
                  if (!pointerDownOnDeck) return;
                  deckPress.current.animating = false;
                  if (!deckPress.current.held) setPointerDownOnDeck(false);
                }}
                className="relative h-full w-full"
              >
                <AnimatePresence mode={"popLayout"} initial={false}>
                  {gameData?.players[userID]?.deck?.length ? (
                    <motion.div
                      key={`animated${userID}Deck`}
                      initial={{ opacity: 0, scale: 0.75 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.15, ease: "easeInOut" }}
                      className="relative h-full w-full select-none"
                    >
                      <div className="baseFlex h-full">
                        <div className="absolute top-0 left-0 h-full w-full select-none">
                          <>
                            <div
                              onAnimationEnd={() =>
                                setDecksAreBeingRotated(false)
                              }
                              className={`${
                                decksAreBeingRotated
                                  ? "rotateDeckByACardAnimation"
                                  : ""
                              } absolute top-0 left-0 h-full w-full select-none`}
                            >
                              <Card
                                value={"2"} // placeholder
                                suit={"S"} // placeholder
                                showCardBack={true}
                                cardBackVariant={
                                  playerMetadata[userID]?.cardBackVariant ||
                                  "Standard"
                                }
                                draggable={false}
                                ownerID={""} // placeholder
                                hueRotation={
                                  playerMetadata[userID]?.deckHueRotation || 0
                                }
                                origin={"deck"}
                                startID={`${userID}deck`}
                                rotation={0}
                              />
                            </div>

                            {gameData?.players[userID]?.deck?.map(
                              (card, deckIdx) => (
                                <div
                                  key={`${userID}deckCard${card.suit}${card.value}`}
                                  style={{
                                    bottom: `${deckIdx * (viewportLabel.includes("mobile") ? 0.15 : 0.3)}px`,
                                  }}
                                  className="absolute left-0 h-full w-full transition-[bottom] select-none"
                                >
                                  <Card
                                    value={card.value}
                                    suit={card.suit}
                                    showCardBack={true} // separate state inside overrides this halfway through flip
                                    cardBackVariant={
                                      playerMetadata[userID]?.cardBackVariant ||
                                      "Standard"
                                    }
                                    draggable={false}
                                    ownerID={userID}
                                    hueRotation={
                                      playerMetadata[userID]?.deckHueRotation ||
                                      0
                                    }
                                    origin={"deck"}
                                    startID={`${userID}deck`}
                                    rotation={0}
                                    zIndexOffset={
                                      gameData.players[userID]?.deck?.length // special case for drawing initial squeak stack cards
                                        ? gameData.players[userID]?.deck
                                            ?.length > 35
                                          ? -1 * deckIdx
                                          : 0
                                        : 0
                                    }
                                  />
                                </div>
                              ),
                            )}
                          </>
                        </div>

                        {/* dummy card for when deck is drawing last 1/2/3 cards so that the last cards that
                          are supposed to be moving with the top card that is animating don't get revealed
                          to be actually static during the animation.*/}
                        <div className="absolute top-0 left-0 z-[1] h-full w-full select-none">
                          <StaticCard
                            showCardBack={true}
                            cardBackVariant={
                              playerMetadata[userID]?.cardBackVariant ||
                              "Standard"
                            }
                            hueRotation={
                              playerMetadata[userID]?.deckHueRotation || 0
                            }
                            suit={"S"} // placeholder
                            value={"2"} // placeholder
                            deckVariant={"Simple"} // placeholder
                          />
                        </div>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key={`animated${userID}DeckReset`}
                      initial={{ opacity: 0, scale: 0.75 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.75 }}
                      transition={{ duration: 0.15, ease: "easeInOut" }}
                      className="baseFlex cursor-pointer select-none"
                    >
                      <div className="grid grid-cols-1 items-center justify-items-center">
                        <div className="col-start-1 row-start-1 select-none">
                          <FaRedoAlt className="size-[18px] scale-x-flip tablet:size-5 desktop:size-6" />
                        </div>
                        <div className="col-start-1 row-start-1 opacity-25 select-none">
                          <StaticCard
                            showCardBack={true}
                            cardBackVariant={
                              playerMetadata[userID]?.cardBackVariant ||
                              "Standard"
                            }
                            hueRotation={
                              playerMetadata[userID]?.deckHueRotation || 0
                            }
                            suit={"S"} // placeholder
                            value={"2"} // placeholder
                            deckVariant={"Simple"} // placeholder
                          />
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            </div>
          </div>

          <TablePlayerIcon
            id={`${userID}icon`}
            className={`${classes.playerAvatar} hidden tablet:block`}
            player={playerMetadata[userID]}
            alignWith="bottom"
          />

          {settingsDrawer && (
            <DrawerTrigger
              handle={settingsDrawer}
              aria-label="Settings"
              className={`${playClasses.settingsTrigger} group z-[150] grid size-11 place-items-center rounded-md text-lightGreen active:brightness-50 tablet:hidden`}
            >
              <IoSettingsSharp
                aria-hidden="true"
                className="size-5 transition-transform duration-200 group-active:rotate-[25deg] group-data-popup-open:rotate-[25deg]"
              />
            </DrawerTrigger>
          )}
        </div>
      )}
    </div>
  );
}

export default PlayerCardContainer;
