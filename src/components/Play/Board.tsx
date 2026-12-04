import { Fragment } from "react";
import { useRoomStoreFields } from "../../context/RoomContext";
import useTrackHoverOverBoardCells from "../../hooks/useTrackHoverOverBoardCells";
import BoardCell from "./BoardCell";
import classes from "./Play.module.css";

export interface IGetBoxShadowStyles {
  id: string;
  rowIdx?: number;
  colIdx?: number;
  squeakStackIdx?: number;
}

function Board() {
  const {
    board,
    holdingADeckCard,
    holdingASqueakCard,
    proposedCardBoxShadow,
    hoveredCell,
    deckVariant,
    viewportLabel,
  } = useRoomStoreFields((state) => ({
    board: state.gameData.board,
    holdingADeckCard: state.holdingADeckCard,
    holdingASqueakCard: state.holdingASqueakCard,
    proposedCardBoxShadow: state.proposedCardBoxShadow,
    hoveredCell: state.hoveredCell,
    deckVariant: state.deckVariant,
    viewportLabel: state.viewportLabel,
  }));

  useTrackHoverOverBoardCells();

  function getBoxShadowStyles({
    id,
    rowIdx,
    colIdx,
  }: IGetBoxShadowStyles): string {
    if (holdingADeckCard || holdingASqueakCard) {
      return `0px 0px 4px ${
        hoveredCell?.[0] === rowIdx && hoveredCell?.[1] === colIdx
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
      id={"board"}
      role="region"
      aria-label="Game board"
      tabIndex={viewportLabel.includes("mobile") ? 0 : undefined}
      style={{
        border: "4px ridge hsl(120deg 100% 86%)",
        boxShadow: "inset 0px 0px 16px 0px hsl(106deg 100% 5%)",
      }}
      className={`${classes.board} grid w-full select-none grid-cols-5 gap-2 rounded-xl bg-gradient-to-br from-green-800 to-green-850 p-2 mobileLarge:gap-4 desktop:gap-1`}
    >
      {board?.map((row, rowIdx) => (
        <Fragment key={`boardRow${rowIdx}`}>
          {row.map((cell, colIdx) => (
            <div
              key={`board${rowIdx}${colIdx}`}
              id={`parentCell${rowIdx}${colIdx}`}
              data-board-row={rowIdx}
              data-board-column={colIdx}
              style={{
                boxShadow: getBoxShadowStyles({
                  id: `cell${rowIdx}${colIdx}`,
                  rowIdx,
                  colIdx,
                }),
                opacity:
                  hoveredCell?.[0] === rowIdx &&
                  hoveredCell?.[1] === colIdx &&
                  (holdingADeckCard || holdingASqueakCard)
                    ? 0.35
                    : 1,
              }}
              className={`${classes.boardCell} baseFlex z-0 h-[73px] min-h-fit w-[58px] min-w-fit select-none rounded-md p-1 transition-[box-shadow,opacity] mobileLarge:h-[78px] mobileLarge:w-[62px] tablet:h-[82px] tablet:w-[65px] desktop:h-[95px] desktop:w-[75px]`}
            >
              <div
                id={`cell${rowIdx}${colIdx}`}
                className="relative h-full w-full"
              >
                <BoardCell
                  rowIdx={rowIdx}
                  colIdx={colIdx}
                  card={cell}
                  deckVariant={deckVariant}
                />
              </div>
            </div>
          ))}
        </Fragment>
      ))}
    </div>
  );
}

export default Board;
