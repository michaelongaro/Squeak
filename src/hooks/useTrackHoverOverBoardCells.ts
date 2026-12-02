import { useEffect, useRef } from "react";
import { useGetRoomState } from "../context/RoomContext";

interface IBoundingRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  cellCoords: [number, number];
}

function useTrackHoverOverBoardCells() {
  const getRoomState = useGetRoomState();
  const boardCellBoundingRectsRef = useRef<IBoundingRect[]>([]);
  const rafIdRef = useRef<number>(0);
  const resizeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    function resizeHandler() {
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
      }

      rafIdRef.current = requestAnimationFrame(() => {
        if (resizeTimeoutRef.current) {
          clearTimeout(resizeTimeoutRef.current);
        }

        resizeTimeoutRef.current = setTimeout(() => {
          const newBoardCellBoundingRects: IBoundingRect[] = [];

          for (let i = 0; i < 4; i++) {
            for (let j = 0; j < 5; j++) {
              const cell = document
                .getElementById(`parentCell${i}${j}`)
                ?.getBoundingClientRect();

              if (cell) {
                newBoardCellBoundingRects.push({
                  left: cell.left,
                  right: cell.right,
                  top: cell.top,
                  bottom: cell.bottom,
                  cellCoords: [i, j],
                });
              }
            }
          }

          boardCellBoundingRectsRef.current = newBoardCellBoundingRects;
        }, 100);
      });
    }

    resizeHandler();

    window.addEventListener("resize", resizeHandler);

    return () => {
      window.removeEventListener("resize", resizeHandler);
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
      }
      if (resizeTimeoutRef.current) {
        clearTimeout(resizeTimeoutRef.current);
      }
    };
  }, []);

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

      let newHoveredCell: [number, number] | null = null;

      for (const rect of boardCellBoundingRectsRef.current) {
        if (
          clientX >= rect.left &&
          clientX <= rect.right &&
          clientY >= rect.top &&
          clientY <= rect.bottom
        ) {
          newHoveredCell = rect.cellCoords;
          break;
        }
      }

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
