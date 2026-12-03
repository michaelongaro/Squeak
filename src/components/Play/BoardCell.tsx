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
    </AnimatePresence>
  );
}

export default memo(BoardCell);
