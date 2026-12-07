import { type ICard } from "../../../utils/generateDeckAndSqueakCards";
import { useRoomStore } from "../../../context/RoomContext";
import { motion } from "framer-motion";
import StaticCard from "~/components/Play/StaticCard";

interface IAnimatedCardContainer {
  cards: ICard[];
  playerID: string;
  animateOnMount: boolean;
  onSlideComplete: () => void;
}

export const cardSlideDurationMs = 4000;

function AnimatedCardContainer({
  cards,
  playerID,
  animateOnMount,
  onSlideComplete,
}: IAnimatedCardContainer) {
  const deckVariant = useRoomStore((state) => state.deckVariant);
  const staggerInterval =
    cardSlideDurationMs / 1000 / Math.max(cards.length, 1);

  return (
    <div
      key={animateOnMount ? "dropping" : "landed"}
      id={`scoreboardAnimatedCardContainer${playerID}`}
      style={{ perspective: "450px", transformStyle: "preserve-3d" }}
      className="relative z-[2] min-h-[115px] w-full tablet:h-[165px]"
    >
      {cards.map((card, index) => {
        const offset = (cards.length - 1) / 2 - index;
        return (
          <motion.div
            key={`${card.value}${card.suit}-${index}`}
            id={`scoreboardAnimatedCard${index}${playerID}`}
            className="absolute left-1/2 top-[20%]"
            style={{ marginTop: offset, x: "-43%", rotateX: 25, rotateZ: 50 }}
            initial={animateOnMount ? { y: -200 } : false}
            animate={animateOnMount ? { y: 0 } : undefined}
            onAnimationComplete={
              animateOnMount && index === cards.length - 1
                ? onSlideComplete
                : undefined
            }
            transition={{
              delay: staggerInterval * index,
              duration: staggerInterval,
              ease: "easeOut",
            }}
          >
            <StaticCard {...card} deckVariant={deckVariant} />
          </motion.div>
        );
      })}
    </div>
  );
}

export default AnimatedCardContainer;
