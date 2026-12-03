import { AnimatePresence, motion } from "framer-motion";
import { memo } from "react";
import { type ICard } from "../../utils/generateDeckAndSqueakCards";
import StaticCard from "~/components/Play/StaticCard";

interface IBoardCell {
  card: ICard | null;
  rowIdx: number;
  colIdx: number;
  deckVariant: string;
}

function BoardCell({ card, rowIdx, colIdx, deckVariant }: IBoardCell) {
  return (
    <AnimatePresence>
      {card && (
        <motion.div
          key={`board${rowIdx}${colIdx}AnimatedCell`}
          exit={{ opacity: 0, scale: 0.85 }}
          transition={{ duration: 0.55 }}
          className="relative h-full w-full select-none"
        >
          <div data-round-card className="h-full w-full">
            <StaticCard
              suit={card.suit}
              value={card.value}
              deckVariant={deckVariant}
            />
          </div>
        </motion.div>
      )}

      <div
        id={`cell${rowIdx}${colIdx}PlusOneBackground`}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.classList.remove(
              "plusOneBackground",
              "kingScaleDown",
            );
          }
        }}
        className={`baseFlex absolute left-0 top-0 z-[500] h-full w-full select-none rounded-sm bg-darkGreen/[0.55] text-xl tracking-wider text-lightGreen opacity-0 [text-shadow:_0_1px_3px_rgb(0_0_0)] desktop:text-[26px]`}
      >
        <div
          id={`cell${rowIdx}${colIdx}PlusOne`}
          onAnimationEnd={(event) => {
            event.currentTarget.classList.remove("springPlusOne");
          }}
          className={`baseFlex h-full w-full select-none opacity-0`}
        >
          +1
        </div>
      </div>
    </AnimatePresence>
  );
}

export default memo(BoardCell);
