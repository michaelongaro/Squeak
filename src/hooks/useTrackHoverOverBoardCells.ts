import { useEffect } from "react";
import { useGetRoomState } from "../context/RoomContext";

function useTrackHoverOverBoardCells() {
  const getRoomState = useGetRoomState();

  useEffect(() => {
    let pendingMove: ReturnType<typeof setTimeout> | undefined;
    let lastMoveAt = 0;

    function updateHoveredCell(clientX: number, clientY: number) {
      const {
        holdingADeckCard,
        holdingASqueakCard,
        hoveredCell,
        setHoveredCell,
      } = getRoomState();
      if (!holdingADeckCard && !holdingASqueakCard) {
        if (hoveredCell !== null) setHoveredCell(null);
        return;
      }

      // The dragged card can be over the cell, and scrolling can clip cells.
      const cell = document
        .elementsFromPoint(clientX, clientY)
        .find((element) => element.hasAttribute("data-board-row"));
      const newHoveredCell: [number, number] | null = cell
        ? [
            Number(cell.getAttribute("data-board-row")),
            Number(cell.getAttribute("data-board-column")),
          ]
        : null;

      // only update hoveredCell if it has changed
      if (
        hoveredCell?.[0] !== newHoveredCell?.[0] ||
        hoveredCell?.[1] !== newHoveredCell?.[1]
      ) {
        setHoveredCell(newHoveredCell);
      }
    }

    function pointerMoveHandler(clientX: number, clientY: number) {
      clearTimeout(pendingMove);
      const delay = 16 - (Date.now() - lastMoveAt);

      function update() {
        lastMoveAt = Date.now();
        updateHoveredCell(clientX, clientY);
      }

      if (delay > 0) {
        pendingMove = setTimeout(update, delay);
      } else {
        update();
      }
    }

    // Mouse move handler
    function mouseMoveHandler(e: MouseEvent) {
      pointerMoveHandler(e.clientX, e.clientY);
    }

    // Touch move handler
    function touchMoveHandler(e: TouchEvent) {
      if (e.touches.length > 0) {
        const touch = e.touches[0];
        if (!touch) return;
        pointerMoveHandler(touch.clientX, touch.clientY);
      }
    }

    window.addEventListener("mousemove", mouseMoveHandler);
    window.addEventListener("touchmove", touchMoveHandler, { passive: true });

    return () => {
      clearTimeout(pendingMove);
      window.removeEventListener("mousemove", mouseMoveHandler);
      window.removeEventListener("touchmove", touchMoveHandler);
    };
  }, [getRoomState]);
}

export default useTrackHoverOverBoardCells;
