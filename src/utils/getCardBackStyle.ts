import type { CSSProperties } from "react";

function correctedBack(
  hue: number,
  brightness: number,
  playerHue: string,
): CSSProperties {
  // The filter also affects the edge, so compensate to keep it light gray.
  const gray = Math.round(212 / brightness);
  return {
    filter: `hue-rotate(${hue}deg) brightness(${brightness}) ${playerHue}`,
    outline: `1px solid rgb(${gray} ${gray} ${gray})`,
    outlineOffset: -1,
  };
}

export function getCardBackStyle(
  variant: string | undefined,
  hueRotation: number,
): CSSProperties {
  // Bring the newer patterns closer to the green base used by the player palette.
  const playerHue = `hue-rotate(${hueRotation}deg)`;
  switch (variant) {
    case "Orbit":
    case "Mosaic":
      return correctedBack(-24, 1.7, playerHue);
    case "Filigree":
      return correctedBack(-17, 1.13, playerHue);
    case "Gingham":
      return correctedBack(-8, 1, playerHue);
    default:
      return { filter: playerHue };
  }
}
