import { useState, useEffect } from "react";
import { useRoomStoreFields } from "../../context/RoomContext";
import useResponsiveCardDimensions from "../../hooks/useResponsiveCardDimensions";
import Card from "./Card";
import { FaRedoAlt } from "react-icons/fa";
import classes from "./OtherPlayersCardContainers.module.css";
import Buzzer from "./Buzzer";
import { AnimatePresence, motion } from "framer-motion";
import DisconnectIcon from "~/components/ui/DisconnectIcon";
import StaticCard from "~/components/Play/StaticCard";
import TablePlayerIcon from "./TablePlayerIcon";

interface IOtherPlayersCardContainers {
  orderedClassNames: (string | undefined)[];
  otherPlayerIDs: string[];
}

const internalOrderedGridClassNames = [
  classes.topInnerGridContainer,
  classes.leftInnerGridContainer,
  classes.rightInnerGridContainer,
  classes.topInnerGridContainer,
];

const cardClassMap = {
  0: classes.squeakHand0,
  1: classes.squeakHand1,
  2: classes.squeakHand2,
  3: classes.squeakHand3,
};

const rotationOrder = [180, 90, 270, 180];
const identityPositionBySeat = [
  classes.topIdentity,
  classes.leftIdentity,
  classes.rightIdentity,
  classes.secondTopIdentity,
];
const bottomEdgeBySeat = ["top", "left", "right", "top"] as const;

function OtherPlayersCardContainers({
  orderedClassNames,
  otherPlayerIDs,
}: IOtherPlayersCardContainers) {
  const {
    playerMetadata,
    gameData,
    decksAreBeingRotated,
    setDecksAreBeingRotated,
    cardsBeingMovedProgrammatically,
    roomConfig,
    squeakStackDragAlterations,
    viewportLabel,
    otherPlayerIDsDrawingFromDeck,
  } = useRoomStoreFields((state) => ({
    playerMetadata: state.playerMetadata,
    gameData: state.gameData,
    decksAreBeingRotated: state.decksAreBeingRotated,
    setDecksAreBeingRotated: state.setDecksAreBeingRotated,
    cardsBeingMovedProgrammatically: state.cardsBeingMovedProgrammatically,
    roomConfig: state.roomConfig,
    squeakStackDragAlterations: state.squeakStackDragAlterations,
    viewportLabel: state.viewportLabel,
    otherPlayerIDsDrawingFromDeck: state.otherPlayerIDsDrawingFromDeck,
  }));

  const [topOffsetsFromBoard, setTopOffsetsFromBoard] = useState([
    -9999, -9999, -9999, -9999,
  ]); // making sure that the inital render doesn't for a brief moment show
  // the other player's cards on the screen

  useEffect(() => {
    function updateOffsets() {
      const boardElement = document.getElementById("board");
      if (!boardElement) return;

      const { top, left } = boardElement.getBoundingClientRect();
      setTopOffsetsFromBoard([top + 10, left + 10, left + 10, top + 10]);
    }

    window.addEventListener("resize", updateOffsets);

    updateOffsets();

    return () => {
      window.removeEventListener("resize", updateOffsets);
    };
  }, []);

  const cardDimensions = useResponsiveCardDimensions();

  const getCardBackVariant = (playerID: string) =>
    playerMetadata[playerID]?.cardBackVariant || "Standard";

  function getDynamicTopValue(
    squeakStackIdx: number,
    squeakStackLength: number,
    cardIdx: number,
    playerID: string,
  ) {
    const draggedData = squeakStackDragAlterations[playerID];

    // early return if no dragged data, since we don't need to calculate anything
    if (!draggedData) {
      return `${(20 - squeakStackLength) * cardIdx}px`;
    }

    const draggedStack = draggedData?.draggedStack ?? null;
    const squeakStackDepthAlterations =
      draggedData?.squeakStackDepthAlterations ?? null;

    // special handling for squeak stack being dragged, since it's possible
    // only a part of the stack is being dragged

    if (
      squeakStackIdx === draggedStack?.squeakStackIdx &&
      cardIdx >= draggedStack?.indexWithinStartStack
    ) {
      squeakStackLength = draggedStack.lengthOfTargetStack;
    }

    // otherwise, part of regular squeak stacks
    else if (squeakStackDepthAlterations) {
      squeakStackLength += squeakStackDepthAlterations[squeakStackIdx] ?? 0;
    }

    return `${(20 - squeakStackLength) * cardIdx}px`;
  }

  if (viewportLabel !== "desktop") {
    return (
      <>
        {otherPlayerIDs.map((playerID, idx) => (
          <div
            key={playerID}
            style={{
              opacity: gameData.playerIDsThatLeftMidgame.includes(playerID)
                ? 0.25
                : 1,
            }}
            className={`${orderedClassNames[idx]} relative select-none`}
          >
            <div
              id={`${playerID}container`}
              data-seat-rotation={rotationOrder[idx]}
              className={`${internalOrderedGridClassNames[idx]} relative block select-none`}
            >
              <div
                style={{
                  width: `${cardDimensions.width}px`,
                  height: `${cardDimensions.height}px`,
                  top: `${topOffsetsFromBoard[idx]}px`,
                  left: `${-cardDimensions.width / 2}px`,
                }}
                className="absolute"
              >
                {gameData.players[playerID]?.squeakHand.map(
                  (cards, squeakStackIdx) => (
                    <div
                      key={`${playerID}squeakStack${squeakStackIdx}`}
                      className={`absolute left-0 top-0 h-full w-full select-none`}
                    >
                      <div
                        id={`${playerID}squeakHand${squeakStackIdx}`}
                        data-round-card
                        style={{
                          height:
                            cards.length === 0 || cards.length === 1
                              ? `${cardDimensions.height}px`
                              : `${
                                  (cards.length - 1) * (20 - cards.length) +
                                  cardDimensions.height
                                }px`,
                        }}
                        className="absolute h-full w-full select-none"
                      >
                        {cards.map((card, cardIdx) => (
                          <div
                            key={`${playerID}squeakCard${card.suit}${card.value}`}
                            id={`${playerID}squeakStack${squeakStackIdx}${cardIdx}`}
                            className={
                              "cardDimenions absolute left-0 top-0 select-none"
                            }
                          >
                            <Card
                              value={card.value}
                              suit={card.suit}
                              draggable={false}
                              origin={"squeakHand"}
                              squeakStackLocation={[squeakStackIdx, cardIdx]}
                              ownerID={playerID}
                              hueRotation={
                                playerMetadata[playerID]?.deckHueRotation || 0
                              }
                              startID={`${playerID}squeakStack${squeakStackIdx}${cardIdx}`}
                              rotation={rotationOrder[idx] as number}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ),
                )}

                <div
                  id={`${playerID}squeakDeck`}
                  data-round-deck
                  className={`${classes.squeakDeck} baseFlex h-full w-full select-none`}
                >
                  {gameData.players[playerID]!.squeakDeck.length > 0 && (
                    <div className="relative h-full w-full">
                      {gameData.players[playerID]?.squeakDeck.map(
                        (card, cardIdx) => (
                          <div
                            key={`${playerID}squeakDeckCard${card.suit}${card.value}`}
                            style={{
                              zIndex:
                                cardIdx ===
                                  gameData.players[playerID]!.squeakDeck
                                    .length -
                                    1 &&
                                cardsBeingMovedProgrammatically.squeakDeck.includes(
                                  playerID,
                                )
                                  ? 150
                                  : 90,
                            }}
                            className="absolute left-0 top-0 h-full w-full select-none"
                          >
                            <Card
                              value={card.value}
                              suit={card.suit}
                              showCardBack={true} // this would need to be changed halfway through card flip
                              cardBackVariant={getCardBackVariant(playerID)}
                              draggable={false}
                              ownerID={playerID}
                              hueRotation={
                                playerMetadata[playerID]?.deckHueRotation || 0
                              }
                              startID={`${playerID}squeakDeck`}
                              origin={"squeakDeck"}
                              rotation={rotationOrder[idx] as number}
                            />
                          </div>
                        ),
                      )}
                    </div>
                  )}

                  {viewportLabel !== "tablet" &&
                    gameData.players[playerID]!.squeakDeck.length === 0 && (
                      <div
                        className="absolute left-0"
                        style={{ top: -(topOffsetsFromBoard[idx] ?? 0) }}
                      >
                        <Buzzer
                          playerID={playerID}
                          roomCode={roomConfig.code}
                          interactive={false}
                        />
                      </div>
                    )}
                </div>

                <div
                  id={`${playerID}hand`}
                  data-round-card
                  style={{
                    zIndex: cardsBeingMovedProgrammatically.hand.includes(
                      playerID,
                    )
                      ? 150
                      : 100,
                  }}
                  className={`absolute left-0 top-0 h-full w-full select-none`}
                >
                  {gameData.players[playerID]?.hand.map(
                    (card) =>
                      card !== null && (
                        <div
                          key={`${playerID}handCard${card.suit}${card.value}`}
                          className="absolute left-0 top-0 select-none"
                        >
                          <Card
                            value={card.value}
                            suit={card.suit}
                            draggable={false}
                            origin={"hand"}
                            ownerID={playerID}
                            hueRotation={
                              playerMetadata[playerID]?.deckHueRotation || 0
                            }
                            startID={`${playerID}hand`}
                            rotation={rotationOrder[idx] as number}
                          />
                        </div>
                      ),
                  )}
                </div>

                <div className={`${classes.playerDeck} select-none`}>
                  <div
                    id={`${playerID}deck`}
                    data-round-deck
                    className="h-full w-full"
                  >
                    {gameData?.players[playerID]?.deck.length ? (
                      <div className="relative h-full w-full select-none">
                        {gameData?.players[playerID]?.deck.map((card) => (
                          <div
                            key={`${playerID}deckCard${card.suit}${card.value}`}
                            className="absolute left-0 top-0 h-full w-full select-none"
                          >
                            <Card
                              value={card.value}
                              suit={card.suit}
                              showCardBack={true} // separate state inside overrides this halfway through flip
                              cardBackVariant={getCardBackVariant(playerID)}
                              draggable={false}
                              ownerID={playerID}
                              hueRotation={
                                playerMetadata[playerID]?.deckHueRotation || 0
                              }
                              origin={"deck"}
                              startID={`${playerID}deck`}
                              rotation={rotationOrder[idx] as number}
                            />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="grid select-none grid-cols-1 items-center justify-items-center">
                        <div className="col-start-1 row-start-1">
                          <FaRedoAlt className="size-6 scale-x-flip" />
                        </div>
                        <div className="col-start-1 row-start-1 select-none opacity-25">
                          <StaticCard
                            showCardBack={true}
                            cardBackVariant={getCardBackVariant(playerID)}
                            hueRotation={
                              playerMetadata[playerID]?.deckHueRotation || 0
                            }
                            suit={"S"} // placeholder
                            value={"2"} // placeholder
                            deckVariant={"Simple"} // placeholder
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
            {viewportLabel === "tablet" &&
              (gameData.players[playerID]!.squeakDeck.length === 0 ? (
                <div
                  id={`${playerID}icon`}
                  className={`${classes.seatIdentity} ${identityPositionBySeat[idx]} ${classes.seatBuzzer}`}
                >
                  <Buzzer
                    playerID={playerID}
                    roomCode={roomConfig.code}
                    interactive={false}
                  />
                </div>
              ) : (
                <TablePlayerIcon
                  id={`${playerID}icon`}
                  className={`${classes.seatIdentity} ${identityPositionBySeat[idx]}`}
                  player={playerMetadata[playerID]}
                  size="2.25rem"
                />
              ))}
          </div>
        ))}
      </>
    );
  }

  return (
    <>
      {otherPlayerIDs.map((playerID, idx) => (
        <div
          key={playerID}
          className={`${orderedClassNames[idx]} select-none rounded-md bg-gradient-to-br from-green-800 to-green-850`}
        >
          <div
            id={`${playerID}container`}
            data-seat-rotation={rotationOrder[idx]}
            style={{
              opacity: gameData.playerIDsThatLeftMidgame.includes(playerID)
                ? 0.25
                : 1,
            }}
            className={`${internalOrderedGridClassNames[idx]} relative select-none`}
          >
            {gameData.players[playerID]?.squeakHand.map(
              (cards, squeakStackIdx) => (
                <div
                  key={`${playerID}squeakStack${squeakStackIdx}`}
                  // @ts-expect-error asdf
                  className={`${cardClassMap[squeakStackIdx]} relative h-full w-full select-none`}
                >
                  <div
                    id={`${playerID}squeakHand${squeakStackIdx}`}
                    data-round-card
                    style={{
                      height:
                        cards.length === 0 || cards.length === 1
                          ? `${cardDimensions.height}px`
                          : `${
                              (cards.length - 1) * (20 - cards.length) +
                              cardDimensions.height
                            }px`,
                    }}
                    className="absolute h-full w-full select-none"
                  >
                    {cards.map((card, cardIdx) => (
                      <div
                        key={`${playerID}squeakCard${card.suit}${card.value}`}
                        id={`${playerID}squeakStack${squeakStackIdx}${cardIdx}`}
                        style={{
                          top: getDynamicTopValue(
                            squeakStackIdx,
                            cards.length,
                            cardIdx,
                            playerID,
                          ),
                          transition: "top 0.25s ease-in-out",
                        }}
                        className={"cardDimensions absolute left-0 select-none"}
                      >
                        <Card
                          value={card.value}
                          suit={card.suit}
                          draggable={false}
                          origin={"squeakHand"}
                          squeakStackLocation={[squeakStackIdx, cardIdx]}
                          ownerID={playerID}
                          hueRotation={
                            playerMetadata[playerID]?.deckHueRotation || 0
                          }
                          startID={`${playerID}squeakStack${squeakStackIdx}${cardIdx}`}
                          rotation={rotationOrder[idx] as number}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ),
            )}

            <div
              id={`${playerID}squeakDeck`}
              data-round-deck
              className={`${classes.squeakDeck} baseFlex h-full w-full select-none`}
            >
              {gameData.players[playerID]!.squeakDeck.length > 0 && (
                <div className="relative h-full w-full">
                  {gameData.players[playerID]?.squeakDeck.map(
                    (card, squeakDeckIdx) => (
                      <div
                        key={`${playerID}squeakDeckCard${card.suit}${card.value}`}
                        style={{
                          bottom: `${squeakDeckIdx * (viewportLabel.includes("mobile") ? 0.15 : 0.3)}px`,
                          zIndex:
                            cardsBeingMovedProgrammatically.squeakDeck.includes(
                              playerID,
                            )
                              ? 140 // 140 since the card shouldn't be above any moving cards, which are at 150
                              : 90, // otherwise default to 90 so regular cards fly above this whole deck
                        }}
                        className="absolute left-0 h-full w-full select-none transition-[bottom]"
                      >
                        <Card
                          value={card.value}
                          suit={card.suit}
                          showCardBack={true} // this would need to be changed halfway through card flip
                          cardBackVariant={getCardBackVariant(playerID)}
                          draggable={false}
                          ownerID={playerID}
                          hueRotation={
                            playerMetadata[playerID]?.deckHueRotation || 0
                          }
                          startID={`${playerID}squeakDeck`}
                          origin={"squeakDeck"}
                          rotation={rotationOrder[idx] as number}
                        />
                      </div>
                    ),
                  )}
                </div>
              )}

              <AnimatePresence mode={"popLayout"}>
                {gameData.players[playerID]!.squeakDeck.length === 0 && (
                  <Buzzer
                    playerID={playerID}
                    roomCode={roomConfig.code}
                    interactive={false}
                  />
                )}
              </AnimatePresence>
            </div>

            <div
              id={`${playerID}hand`}
              data-round-card
              style={{
                zIndex:
                  cardsBeingMovedProgrammatically.hand.includes(playerID) ===
                  true
                    ? 150
                    : 100,
              }}
              className={`${classes.playerHand} cardDimensions relative select-none`}
            >
              <>
                {gameData.players[playerID]?.hand.map(
                  (card, handIdx) =>
                    card !== null && (
                      <div
                        key={`${playerID}handCard${card.suit}${card.value}`}
                        style={{
                          bottom: `${handIdx * (viewportLabel.includes("mobile") ? 0.15 : 0.3)}px`,
                        }}
                        className="absolute left-0 select-none transition-[bottom]"
                      >
                        <Card
                          value={card.value}
                          suit={card.suit}
                          draggable={false}
                          origin={"hand"}
                          ownerID={playerID}
                          hueRotation={
                            playerMetadata[playerID]?.deckHueRotation || 0
                          }
                          startID={`${playerID}hand`}
                          rotation={rotationOrder[idx] as number}
                        />
                      </div>
                    ),
                )}
              </>
            </div>

            <div
              style={{
                filter: otherPlayerIDsDrawingFromDeck.includes(playerID)
                  ? "brightness(0.8)"
                  : "none",
                transform: otherPlayerIDsDrawingFromDeck.includes(playerID)
                  ? "scale(0.95)"
                  : "none",
                transition:
                  "transform 115ms ease-in-out, filter 75ms ease-in-out",
                zIndex: cardsBeingMovedProgrammatically.deck.includes(playerID)
                  ? 150
                  : 100,
              }}
              className={`${classes.playerDeck} cardDimensions select-none`}
            >
              <div
                id={`${playerID}deck`}
                data-round-deck
                style={{
                  zIndex: gameData.players[playerID]?.deck?.length
                    ? cardsBeingMovedProgrammatically.deck.includes(playerID) ||
                      gameData.players[playerID]?.deck?.length > 35 // special case for drawing initial squeak stack cards
                      ? 150
                      : "auto"
                    : "auto", // otherwise default to auto so regular cards fly above this whole deck
                }}
                className="h-full w-full"
              >
                <AnimatePresence mode={"popLayout"} initial={false}>
                  {gameData?.players[playerID]?.deck.length ? (
                    <motion.div
                      key={`animated${playerID}Deck`}
                      initial={{ opacity: 0, scale: 0.75 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.15, ease: "easeInOut" }}
                      className="relative h-full w-full select-none"
                    >
                      <>
                        <div className="absolute left-0 top-0 h-full w-full select-none">
                          <>
                            <div
                              onAnimationEnd={() =>
                                setDecksAreBeingRotated(false)
                              }
                              className={`${
                                decksAreBeingRotated
                                  ? "rotateDeckByACardAnimation"
                                  : ""
                              } absolute left-0 top-0 h-full w-full select-none`}
                            >
                              <Card
                                value={"2"} // placeholder
                                suit={"S"} // placeholder
                                showCardBack={true}
                                cardBackVariant={getCardBackVariant(playerID)}
                                draggable={false}
                                ownerID={""} // placeholder
                                hueRotation={
                                  playerMetadata[playerID]?.deckHueRotation || 0
                                }
                                origin={"deck"}
                                startID={`${playerID}deck`}
                                rotation={0}
                              />
                            </div>

                            {gameData?.players[playerID]?.deck.map(
                              (card, deckIdx) => (
                                <div
                                  key={`${playerID}deckCard${card.suit}${card.value}`}
                                  style={{
                                    bottom: `${deckIdx * (viewportLabel.includes("mobile") ? 0.15 : 0.3)}px`,
                                  }}
                                  className="absolute left-0 h-full w-full select-none transition-[bottom]"
                                >
                                  <Card
                                    value={card.value}
                                    suit={card.suit}
                                    showCardBack={true} // separate state inside overrides this halfway through flip
                                    cardBackVariant={getCardBackVariant(
                                      playerID,
                                    )}
                                    draggable={false}
                                    ownerID={playerID}
                                    hueRotation={
                                      playerMetadata[playerID]
                                        ?.deckHueRotation || 0
                                    }
                                    origin={"deck"}
                                    startID={`${playerID}deck`}
                                    rotation={rotationOrder[idx] as number}
                                    zIndexOffset={
                                      gameData.players[playerID]?.deck?.length // special case for drawing initial squeak stack cards
                                        ? gameData.players[playerID]?.deck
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
                        <div className="absolute left-0 top-0 z-[1] h-full w-full select-none">
                          <StaticCard
                            showCardBack={true}
                            cardBackVariant={getCardBackVariant(playerID)}
                            hueRotation={
                              playerMetadata[playerID]?.deckHueRotation || 0
                            }
                            suit={"S"} // placeholder
                            value={"2"} // placeholder
                            deckVariant={"Simple"} // placeholder
                          />
                        </div>
                      </>
                    </motion.div>
                  ) : (
                    <motion.div
                      key={`animated${playerID}DeckReset`}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.75 }}
                      transition={{ duration: 0.15, ease: "easeInOut" }}
                      className="grid select-none grid-cols-1 items-center justify-items-center"
                    >
                      <div className="col-start-1 row-start-1">
                        <FaRedoAlt className="size-[18px] scale-x-flip tablet:size-5 desktop:size-6" />
                      </div>
                      <div className="col-start-1 row-start-1 select-none opacity-25">
                        <StaticCard
                          showCardBack={true}
                          cardBackVariant={getCardBackVariant(playerID)}
                          hueRotation={
                            playerMetadata[playerID]?.deckHueRotation || 0
                          }
                          suit={"S"} // placeholder
                          value={"2"} // placeholder
                          deckVariant={"Simple"} // placeholder
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>

          <TablePlayerIcon
            id={`${playerID}icon`}
            className={`${classes.seatIdentity} ${identityPositionBySeat[idx]}`}
            player={playerMetadata[playerID]}
            alignWith={bottomEdgeBySeat[idx]}
            dimmed={gameData.playerIDsThatLeftMidgame.includes(playerID)}
          />

          {gameData.playerIDsThatLeftMidgame.includes(playerID) && (
            <DisconnectIcon className="absolute left-1/2 top-1/2 size-14 -translate-x-1/2 -translate-y-1/2" />
          )}
        </div>
      ))}
    </>
  );
}

export default OtherPlayersCardContainers;
