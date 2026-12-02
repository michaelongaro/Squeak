import { getCardAssetPath } from "~/utils/getCardAssetPath";
import { getCardBackStyle } from "~/utils/getCardBackStyle";

interface IStaticCard {
  suit: string;
  value: string;
  deckVariant: string;
  showCardBack?: boolean;
  cardBackVariant?: string;
  hueRotation?: number;
  width?: number;
  height?: number;
}

function StaticCard({
  suit,
  value,
  deckVariant,
  showCardBack = false,
  cardBackVariant,
  hueRotation = 0,
  width,
  height,
}: IStaticCard) {
  return (
    <img
      fetchPriority="high"
      style={{
        ...(width !== undefined &&
          height !== undefined && {
            width: `${width}px`,
            height: `${height}px`,
          }),
        ...getCardBackStyle(
          showCardBack ? cardBackVariant : undefined,
          hueRotation,
        ),
      }}
      className="cardDimensions rounded-[0.2rem]"
      src={
        getCardAssetPath({
          suit,
          value,
          deckVariant,
          showCardBack,
          cardBackVariant,
        }).src
      }
      alt={showCardBack ? "Back of card" : `${value}${suit} card`}
      draggable="false"
    />
  );
}

export default StaticCard;
