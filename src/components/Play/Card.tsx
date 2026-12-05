import { useState, useRef, useCallback, useEffect } from "react";
import { socket } from "~/lib/socket";
import { useUserIDContext } from "../../context/UserIDContext";
import { useGetRoomState, useRoomStoreFields } from "../../context/RoomContext";
import cardPlacementIsValid from "../../utils/cardPlacementIsValid";
import useCardDrawFromDeck from "../../hooks/useCardDrawFromDeck";
import useCardDrawFromSqueakDeck from "../../hooks/useCardDrawFromSqueakDeck";
import useCardDropApproved from "../../hooks/useCardDropApproved";
import useCardDropDenied from "../../hooks/useCardDropDenied";
import { adjustCoordinatesByRotation } from "../../utils/adjustCoordinatesByRotation";
import useInitialCardDrawForSqueakStack from "~/hooks/useInitialCardDrawForSqueakStack";
import { getCardAssetPath } from "~/utils/getCardAssetPath";
import { getCardBackStyle } from "~/utils/getCardBackStyle";
import useCardDragTilt from "~/hooks/useCardDragTilt";
import classes from "./Card.module.css";

function getTransitionStyles(
  heldStackOffset: IPosition | null,
  holdingThisSqueakStack: boolean,
  cardOffsetPosition: IPosition,
  ownerID: string,
  userID: string,
) {
  let transitionStyles = "";

  if (
    heldStackOffset &&
    (!holdingThisSqueakStack ||
      (heldStackOffset.x === 0 && heldStackOffset.y === 0) ||
      (heldStackOffset.x === cardOffsetPosition.x &&
        heldStackOffset.y === cardOffsetPosition.y))
  ) {
    transitionStyles = "transform 375ms ease-out";
  } else if (ownerID === userID) {
    transitionStyles = "filter 188ms ease-in-out";
  } else {
    transitionStyles = "none";
  }

  return transitionStyles;
}

interface IPosition {
  x: number;
  y: number;
}

function formatOffsetPosition(offset: IPosition | undefined) {
  if (offset === undefined) {
    return "translate(0px, 0px)";
  }
  return `translate(${offset.x}px, ${offset.y}px)`;
}

export interface IMoveCard {
  newPosition: { x: number; y: number };
  pseudoVerticalDepthDifferential?: number;
  flip: boolean;
  callbackFunction?: () => void;
}

interface ICardComponent {
  value?: string;
  suit?: string;
  showCardBack?: boolean;
  cardBackVariant?: string;
  draggable: boolean;
  origin: "deck" | "hand" | "squeakHand" | "squeakDeck";
  ownerID: string;
  startID: string;
  squeakStackLocation?: [number, number];
  rotation: number;
  hueRotation: number;
  width?: number;
  height?: number;
  zIndexOffset?: number;
}

function Card({
  value,
  suit,
  showCardBack,
  cardBackVariant,
  draggable,
  startID,
  origin,
  ownerID,
  rotation,
  squeakStackLocation,
  hueRotation,
  width,
  height,
  zIndexOffset,
}: ICardComponent) {
  const userID = useUserIDContext();
  const getRoomState = useGetRoomState();

  const {
    heldStackOffset,
    holdingThisSqueakStack,
    setProposedCardBoxShadow,
    setHeldSqueakStackLocation,
    setCardsBeingMovedProgrammatically,
    deckVariant,
    setHoldingADeckCard,
    setHoldingASqueakCard,
    setSqueakStackDragAlterations,
  } = useRoomStoreFields((state) => {
    const heldStack = state.heldSqueakStackLocation?.[ownerID];
    const heldStackOffset =
      heldStack &&
      squeakStackLocation &&
      heldStack.squeakStack[0] === squeakStackLocation[0] &&
      heldStack.squeakStack[1] < squeakStackLocation[1]
        ? heldStack.location
        : null;

    return {
      heldStackOffset,
      holdingThisSqueakStack:
        heldStackOffset !== null && state.holdingASqueakCard,
      setProposedCardBoxShadow: state.setProposedCardBoxShadow,
      setHeldSqueakStackLocation: state.setHeldSqueakStackLocation,
      setCardsBeingMovedProgrammatically:
        state.setCardsBeingMovedProgrammatically,
      deckVariant: state.deckVariant,
      setHoldingADeckCard: state.setHoldingADeckCard,
      setHoldingASqueakCard: state.setHoldingASqueakCard,
      setSqueakStackDragAlterations: state.setSqueakStackDragAlterations,
    };
  });

  const [isDragging, setIsDragging] = useState(false);
  const [cardOffsetPosition, setCardOffsetPosition] = useState<IPosition>({
    x: 0,
    y: 0,
  });
  const [dragStart, setDragStart] = useState<IPosition>({ x: 0, y: 0 });
  const [forceShowCardFront, setForceShowCardFront] = useState(false);
  const [flippingSqueakDraw, setFlippingSqueakDraw] = useState(false);

  const [applyZIndexOffset, setApplyZIndexOffset] = useState(false);

  const cardRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const { tiltRef, startTilt, updateTilt, endTilt } = useCardDragTilt();
  const canTilt =
    ownerID === userID && (origin === "hand" || origin === "squeakHand");

  const inMovingSqueakStack = heldStackOffset !== null;

  const initSqueakStackResetComplete = useRef(false);

  useEffect(() => {
    if (
      squeakStackLocation === undefined ||
      initSqueakStackResetComplete.current
    )
      return;
    initSqueakStackResetComplete.current = true;

    // A fresh card can follow an interrupted animation or land during a live drag.
    if (ownerID === userID && getRoomState().holdingASqueakCard) return;

    setHeldSqueakStackLocation((prev) => ({ ...prev, [ownerID]: null }));
    setSqueakStackDragAlterations((prev) => ({
      ...prev,
      [ownerID]: { squeakStackDepthAlterations: [0, 0, 0, 0] },
    }));
  }, [
    getRoomState,
    ownerID,
    setHeldSqueakStackLocation,
    squeakStackLocation,
    setSqueakStackDragAlterations,
    userID,
  ]);

  const moveCard = useCallback(
    ({
      newPosition,
      flip,
      callbackFunction,
      pseudoVerticalDepthDifferential = 0,
    }: IMoveCard) => {
      if (!cardRef.current || !imageRef.current) return;
      const {
        gameData,
        hoveredCell,
        hoveredSqueakStack,
        originIndexForHeldSqueakCard,
      } = getRoomState();

      const returningToOrigin = newPosition.x === 0 && newPosition.y === 0;
      const source = returningToOrigin
        ? null
        : origin === "squeakDeck"
          ? cardRef.current.parentElement
          : document.getElementById(startID);
      if (!returningToOrigin && !source) return;

      const playContainer = cardRef.current.closest("#playContainer");
      let start: number | undefined;
      let done = false;
      let flipTimer: ReturnType<typeof setTimeout> | undefined;
      let heldStackDestination: IPosition | undefined;

      function animationEndHandler() {
        clearTimeout(flipTimer);
        if (playContainer && !playContainer.isConnected) return;

        const squeakStackContainerIndex =
          origin === "squeakHand" && squeakStackLocation?.[0] !== undefined
            ? squeakStackLocation[0]
            : null;

        const squeakStackContainerID =
          squeakStackContainerIndex !== null
            ? `${ownerID}squeakHand${squeakStackContainerIndex}`
            : null;

        if (squeakStackContainerID) {
          const squeakStackContainer = document.getElementById(
            squeakStackContainerID,
          );

          if (cardRef.current && squeakStackContainer) {
            // loop through all of the cards including/below the one being moved
            for (
              let i = squeakStackLocation![1];
              i < squeakStackContainer.children.length;
              i++
            ) {
              const cardContainer = squeakStackContainer.children[
                i
              ] as HTMLDivElement;

              const card = cardContainer.firstElementChild as HTMLDivElement;
              const image = card.querySelector("img");
              if (!image) continue;

              card.style.transition = "none";
              card.style.pointerEvents = "auto";
              card.style.willChange = "auto";

              image.style.willChange = "auto";
            }
          }
        } else if (cardRef.current && imageRef.current) {
          cardRef.current.style.transition = "none";
          cardRef.current.style.pointerEvents = "auto";
          cardRef.current.style.willChange = "auto";

          imageRef.current.style.willChange = "auto";
        }

        if (origin === "hand" || origin === "squeakHand") {
          setCardsBeingMovedProgrammatically((prev) => {
            return {
              ...prev,
              hand: prev.hand.filter((id) => id !== ownerID),
            };
          });
        } else if (origin === "deck") {
          setCardsBeingMovedProgrammatically((prev) => {
            return {
              ...prev,
              deck: prev.deck.filter((id) => id !== ownerID),
            };
          });
        } else if (origin === "squeakDeck") {
          setCardsBeingMovedProgrammatically((prev) => {
            return {
              ...prev,
              squeakDeck: prev.squeakDeck.filter((id) => id !== ownerID),
            };
          });
        }

        callbackFunction?.();
        if (flip) {
          if (origin === "squeakDeck") setFlippingSqueakDraw(false);
          else setForceShowCardFront(false);
        }

        if (origin === "deck") {
          setCardOffsetPosition({
            x: 0,
            y: 0,
          });
        }

        if (heldStackDestination) {
          setHeldSqueakStackLocation((prev) =>
            prev?.[ownerID]?.location === heldStackDestination
              ? { ...prev, [ownerID]: null }
              : prev,
          );
        }
      }

      // kind of hacky, but due to z-index stacking issues, we actually want the cards
      // to initially use their default z-index, but then once they start to "fan out"
      // while moving to their respective locations, we want to apply a z-index offset
      // to keep later "drawn" cards on top of earlier "drawn" cards for realism.
      if (
        origin === "deck" &&
        gameData?.players?.[ownerID]?.deck &&
        gameData?.players?.[ownerID].deck.length > 35
      ) {
        setTimeout(() => {
          setApplyZIndexOffset(true);
        }, 50);
      }

      if (origin === "hand" || origin === "squeakHand") {
        setCardsBeingMovedProgrammatically((prev) => {
          return {
            ...prev,
            hand: [...prev.hand, ownerID],
          };
        });
      } else if (origin === "deck") {
        setCardsBeingMovedProgrammatically((prev) => {
          return {
            ...prev,
            deck: [...prev.deck, ownerID],
          };
        });
      } else if (origin === "squeakDeck") {
        setCardsBeingMovedProgrammatically((prev) => {
          return {
            ...prev,
            squeakDeck: [...prev.squeakDeck, ownerID],
          };
        });
      }

      const squeakStackContainerIndex =
        origin === "squeakHand" && squeakStackLocation?.[0] !== undefined
          ? squeakStackLocation[0]
          : null;

      const squeakStackContainerID =
        squeakStackContainerIndex !== null
          ? `${ownerID}squeakHand${squeakStackContainerIndex}`
          : null;

      if (squeakStackContainerID) {
        const squeakStackContainer = document.getElementById(
          squeakStackContainerID,
        );

        if (squeakStackContainer) {
          // loop through all of the cards including/below the one being moved
          for (
            let i = squeakStackLocation![1];
            i < squeakStackContainer.children.length;
            i++
          ) {
            const cardContainer = squeakStackContainer.children[
              i
            ] as HTMLDivElement;

            const card = cardContainer.firstElementChild as HTMLDivElement;
            const image = card.querySelector("img");
            if (!image) continue;

            card.style.willChange = "transform";

            if (origin === "deck" || origin === "squeakDeck") {
              image.style.willChange = "transform, filter, boxShadow";
            } else {
              image.style.willChange = "transform, filter";
            }

            card.style.transition = "all 375ms ease-out, filter 188ms";
            if (origin === "deck" || origin === "squeakDeck") {
              image.style.transition =
                "transform 188ms ease-out, boxShadow 188ms ease-out";
            } else {
              image.style.transition = "transform 188ms ease-out";
            }
            image.style.transform = "scale(1)";
          }
        }
      } else {
        cardRef.current.style.willChange = "transform";
        imageRef.current.style.willChange = "transform, filter";

        cardRef.current.style.transition = "all 375ms ease-out, filter 188ms";
        imageRef.current.style.transition = "transform 188ms ease-out";
        imageRef.current.style.transform = "scale(1)";
      }

      const currentImageTransform = imageRef.current.style.transform;

      if (origin === "hand" && ownerID === userID) {
        setHoldingADeckCard(false);
      } else if (origin === "squeakHand" && ownerID === userID) {
        setHoldingASqueakCard(false);
      }

      let destination: IPosition;
      if (returningToOrigin) {
        if (hoveredCell) {
          setProposedCardBoxShadow({
            id: `cell${hoveredCell[0]}${hoveredCell[1]}`,
            boxShadowValue: `0px 0px 4px 3px rgba(227, 12, 5, 1)`,
            durationMs: 250,
          });
        } else if (
          hoveredSqueakStack !== null &&
          originIndexForHeldSqueakCard !== hoveredSqueakStack
        ) {
          setProposedCardBoxShadow({
            id: `${userID}squeakHand${hoveredSqueakStack}`,
            boxShadowValue: `0px 0px 4px 3px rgba(227, 12, 5, 1)`,
            durationMs: 250,
          });
        }

        destination = { x: 0, y: 0 };
      } else {
        if (!source) return;
        const { x: currentX, y: currentY } = source.getBoundingClientRect();

        const { x: endXCoordinate, y: endYCoordinate } =
          adjustCoordinatesByRotation(
            newPosition.x - currentX,
            newPosition.y - currentY,
            rotation,
            pseudoVerticalDepthDifferential,
          );

        destination = { x: endXCoordinate, y: endYCoordinate };
      }

      setCardOffsetPosition(destination);
      if (squeakStackLocation) {
        heldStackDestination = destination;
        setHeldSqueakStackLocation((prev) => ({
          ...prev,
          [ownerID]: { squeakStack: squeakStackLocation, location: destination },
        }));
      }

      // helps to differentiate the moving card from the rest of the deck. previously
      // I had box shadows on all moving cards but I think it caused performance issues
      if (origin === "deck") {
        imageRef.current.style.boxShadow = "0px 0px 4px 0px rgb(0, 0, 0)";
      }

      if (flip && origin === "squeakDeck") {
        setFlippingSqueakDraw(true);
      } else if (flip) {
        if (!cardRef.current) return;

        imageRef.current.style.transform =
          currentImageTransform + " rotateY(90deg)";

        flipTimer = setTimeout(() => {
          if (!imageRef.current) return;

          setForceShowCardFront(true);

          imageRef.current.style.transform = currentImageTransform.replace(
            "rotateY(90deg)",
            "rotateY(0deg)",
          );

          if (origin === "deck") {
            imageRef.current.style.boxShadow = "none";
          }
        }, 188);
      }

      function step(timestamp: number) {
        if (start === undefined) {
          start = timestamp;
        }
        const elapsed = timestamp - start;

        // 375ms is the duration of the card movement animation
        // FYI: we had a +25ms "buffer" on this value before, but I really don't
        // know if it was helping at all
        if (elapsed <= 375) {
          if (!done) {
            window.requestAnimationFrame(step);
          }
        } else {
          animationEndHandler();
          done = true;
        }
      }

      window.requestAnimationFrame(step);
    },
    [
      origin,
      squeakStackLocation,
      rotation,
      startID,
      userID,
      ownerID,
      getRoomState,
      setHeldSqueakStackLocation,
      setHoldingADeckCard,
      setHoldingASqueakCard,
      setProposedCardBoxShadow,
      setCardsBeingMovedProgrammatically,
    ],
  );

  // hooks to handle socket emits from server
  useCardDrawFromDeck({
    value,
    suit,
    ownerID: origin === "deck" ? ownerID : undefined,
    moveCard,
  });

  useCardDrawFromSqueakDeck({
    value,
    suit,
    ownerID: origin === "squeakDeck" ? ownerID : undefined,
    moveCard,
  });

  useInitialCardDrawForSqueakStack({
    value,
    suit,
    ownerID: origin === "deck" ? ownerID : undefined,
    moveCard,
  });

  useCardDropApproved({
    value,
    suit,
    userID,
    ownerID: origin === "hand" || origin === "squeakHand" ? ownerID : undefined,
    rotation,
    moveCard,
  });

  useCardDropDenied({
    value,
    suit,
    ownerID,
    moveCard,
  });

  const moveCardBackToOriginWithSound = useCallback(
    (originSqueakStackIndex?: number) => {
      moveCard({
        newPosition: { x: 0, y: 0 },
        flip: false,
      });

      const {
        audioContext,
        masterVolumeGainNode,
        notAllowedMoveBuffer,
        hoveredSqueakStack,
      } = getRoomState();
      if (!audioContext || !masterVolumeGainNode) return;

      // dropping squeak stack card back on original stack is allowed, therefore
      // don't play the not allowed sound
      if (hoveredSqueakStack !== originSqueakStackIndex) {
        const source = audioContext.createBufferSource();
        source.buffer = notAllowedMoveBuffer;
        source.detune.value = -650;

        source.connect(masterVolumeGainNode);
        source.start();
      }
    },
    [getRoomState, moveCard],
  );

  const dropHandler = useCallback(() => {
    const {
      gameData,
      roomConfig,
      holdingADeckCard,
      holdingASqueakCard,
      hoveredCell,
      hoveredSqueakStack,
      originIndexForHeldSqueakCard,
    } = getRoomState();

    // hand start + board end
    if (holdingADeckCard && hoveredCell && value && suit) {
      const [row, col] = hoveredCell;

      const boardCell = gameData?.board?.[row]?.[col] || null;

      if (cardPlacementIsValid(boardCell, value, suit, true)) {
        socket.emit("proposedCardDrop", {
          card: {
            value,
            suit,
          },
          handStart: true,
          boardEndLocation: { row, col },
          playerID: userID,
          roomCode: roomConfig.code,
        });
      } else {
        moveCardBackToOriginWithSound();
      }
    }

    // hand start + squeak end
    else if (holdingADeckCard && hoveredSqueakStack !== null && value && suit) {
      const idx = hoveredSqueakStack;

      const bottomSqueakStackCard =
        gameData.players?.[userID]?.squeakHand?.[idx]?.slice(-1)[0] || null;

      if (cardPlacementIsValid(bottomSqueakStackCard, value, suit, false)) {
        socket.emit("proposedCardDrop", {
          card: {
            value,
            suit,
          },
          handStart: true,
          squeakStackEndIndex: idx,
          playerID: userID,
          roomCode: roomConfig.code,
        });
      } else {
        moveCardBackToOriginWithSound();
      }
    }

    // squeak start + board end
    else if (
      holdingASqueakCard &&
      hoveredCell &&
      originIndexForHeldSqueakCard !== null &&
      value &&
      suit
    ) {
      const [row, col] = hoveredCell;

      const boardCell = gameData?.board?.[row]?.[col] || null;

      // making sure that the card being moved is the bottom card in the stack
      // since it's not legal to move a card from the middle of a stack to the board
      if (
        squeakStackLocation &&
        squeakStackLocation[1] ===
          gameData.players[userID]!.squeakHand[squeakStackLocation[0]]!.length -
            1 &&
        cardPlacementIsValid(boardCell, value, suit, true)
      ) {
        socket.emit("proposedCardDrop", {
          card: {
            value,
            suit,
          },
          squeakStackStartIndex: originIndexForHeldSqueakCard,
          boardEndLocation: { row, col },
          playerID: userID,
          roomCode: roomConfig.code,
        });
      } else {
        moveCardBackToOriginWithSound();
      }
    }

    // squeak start + squeak end
    else if (
      holdingASqueakCard &&
      hoveredSqueakStack !== null &&
      originIndexForHeldSqueakCard !== null &&
      value &&
      suit
    ) {
      const idx = hoveredSqueakStack;

      const parentSqueakStackCard =
        gameData?.players?.[userID!]?.squeakHand?.[idx]?.slice(-1)[0] || null;

      if (cardPlacementIsValid(parentSqueakStackCard, value, suit, false)) {
        socket.emit("proposedCardDrop", {
          card: {
            value,
            suit,
          },
          squeakStackStartIndex: originIndexForHeldSqueakCard,
          squeakStackEndIndex: hoveredSqueakStack,
          playerID: userID,
          roomCode: roomConfig.code,
        });
      } else {
        moveCardBackToOriginWithSound(squeakStackLocation?.[0]);
      }
    }

    // dropping card over anywhere else on the screen
    else {
      moveCard({
        newPosition: { x: 0, y: 0 },
        flip: false,
      });
    }
  }, [
    getRoomState,
    moveCard,
    moveCardBackToOriginWithSound,
    squeakStackLocation,
    suit,
    userID,
    value,
  ]);

  const dragHandler = useCallback(
    (x: number, y: number) => {
      setCardOffsetPosition({
        x,
        y,
      });

      if (squeakStackLocation) {
        setHeldSqueakStackLocation((prev) => {
          return {
            ...prev,
            [ownerID]: {
              squeakStack: squeakStackLocation,
              location: {
                x,
                y,
              },
            },
          };
        });
      }
    },
    [ownerID, setHeldSqueakStackLocation, squeakStackLocation],
  );

  const handleDragStart = useCallback(
    (clientX: number, clientY: number) => {
      if (!draggable) return;
      setIsDragging(true);
      startTilt(clientX, clientY);
      setDragStart({
        x: clientX - cardOffsetPosition.x,
        y: clientY - cardOffsetPosition.y,
      });

      if (squeakStackLocation) {
        setHeldSqueakStackLocation((prev) => {
          return {
            ...prev,
            [ownerID]: {
              squeakStack: squeakStackLocation,
              location: {
                x: 0,
                y: 0,
              },
            },
          };
        });
      }
    },
    [
      draggable,
      cardOffsetPosition,
      ownerID,
      setHeldSqueakStackLocation,
      squeakStackLocation,
      startTilt,
    ],
  );

  const handleDragMove = useCallback(
    (clientX: number, clientY: number) => {
      if (!isDragging) return;
      const newX = clientX - dragStart.x;
      const newY = clientY - dragStart.y;
      dragHandler(newX, newY);
      updateTilt(clientX, clientY);
    },
    [dragStart, dragHandler, isDragging, updateTilt],
  );

  const handleDragEnd = useCallback(() => {
    setIsDragging(false);
    endTilt();
    dropHandler();
  }, [dropHandler, endTilt]);

  const handleDragCancel = useCallback(() => {
    setIsDragging(false);
    endTilt();
    moveCard({ newPosition: { x: 0, y: 0 }, flip: false });
  }, [endTilt, moveCard]);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      handleDragStart(e.clientX, e.clientY);
    },
    [handleDragStart],
  );

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      handleDragMove(e.clientX, e.clientY);
    },
    [handleDragMove],
  );

  const handleTouchStart = useCallback(
    (e: React.TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;

      handleDragStart(touch.clientX, touch.clientY);
    },
    [handleDragStart],
  );

  const handleTouchMove = useCallback(
    (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;

      handleDragMove(touch.clientX, touch.clientY);
    },
    [handleDragMove],
  );

  useEffect(() => {
    if (isDragging) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleDragEnd);
      window.addEventListener("touchmove", handleTouchMove);
      window.addEventListener("touchend", handleDragEnd);
      window.addEventListener("touchcancel", handleDragCancel);
    }

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleDragEnd);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleDragEnd);
      window.removeEventListener("touchcancel", handleDragCancel);
    };
  }, [
    isDragging,
    handleMouseMove,
    handleDragEnd,
    handleDragCancel,
    handleTouchMove,
  ]);

  const showsBack = showCardBack && !forceShowCardFront;
  const frontSrc =
    !showsBack || flippingSqueakDraw
      ? getCardAssetPath({
          suit: suit ?? "C",
          value: value ?? "A",
          deckVariant,
        }).src
      : undefined;
  const image = (
    <img
      ref={imageRef}
      data-play-card={
        (origin === "hand" || origin === "squeakHand") && value && suit
          ? `${value}${suit}`
          : undefined
      }
      fetchPriority="high"
      style={{
        width: width,
        height: height,
        ...(showsBack
          ? getCardBackStyle(cardBackVariant, hueRotation)
          : { filter: "none" }),
        transform:
          userID === ownerID &&
          origin !== "deck" &&
          origin !== "squeakDeck" &&
          (isDragging ||
            inMovingSqueakStack ||
            cardOffsetPosition.x !== 0 ||
            cardOffsetPosition.y !== 0)
            ? "scale(1.05)"
            : "scale(1)",
        transition: "transform 375ms ease-out",
      }}
      className={`cardDimensions pointer-events-none relative left-0 top-0 select-none rounded-[0.2rem] ${flippingSqueakDraw ? classes.squeakDrawBack : ""}`}
      src={
        showsBack
          ? getCardAssetPath({
              suit: suit ?? "C",
              value: value ?? "A",
              deckVariant,
              showCardBack: true,
              cardBackVariant,
            }).src
          : frontSrc
      }
      alt={showsBack ? "Back of card" : `${value}${suit} card`}
      draggable="false"
    />
  );

  return (
    <div
      ref={cardRef}
      style={{
        width: width,
        height: height,
        transition: getTransitionStyles(
          heldStackOffset,
          holdingThisSqueakStack,
          cardOffsetPosition,
          ownerID,
          userID,
        ),
        willChange:
          cardOffsetPosition.x === 0 && cardOffsetPosition.y === 0
            ? "auto"
            : "transform",
        zIndex:
          inMovingSqueakStack ||
          cardOffsetPosition.x !== 0 ||
          cardOffsetPosition.y !== 0
            ? 150 + (applyZIndexOffset ? zIndexOffset || 0 : 0)
            : origin === "deck"
              ? 100
              : origin === "squeakDeck" || origin === "squeakHand"
                ? 90
                : 110,
        transform: formatOffsetPosition(heldStackOffset ?? cardOffsetPosition),
        touchAction: "none",
      }}
      className={`baseFlex relative h-full w-full select-none !items-start ${
        draggable && "cursor-grab hover:active:cursor-grabbing"
      }`}
      onMouseDown={handleMouseDown}
      onTouchStart={handleTouchStart}
    >
      {canTilt ? (
        <div
          ref={tiltRef}
          className={`pointer-events-none transition-transform ease-out ${isDragging ? "duration-75" : "duration-150"}`}
        >
          {image}
        </div>
      ) : (
        <>
          {image}
          {flippingSqueakDraw && (
            // eslint-disable-next-line @next/next/no-img-element -- Use the preloaded card asset during the flip.
            <img
              aria-hidden="true"
              alt=""
              draggable="false"
              fetchPriority="high"
              src={frontSrc}
              className={`${classes.squeakDrawFront} cardDimensions pointer-events-none absolute left-0 top-0 rounded-[0.2rem]`}
            />
          )}
        </>
      )}
    </div>
  );
}

export default Card;
