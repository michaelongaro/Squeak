import { useLayoutEffect, useRef } from "react";
import type { IRoomPlayer } from "~/types/socket";
import PlayerIcon from "../playerIcons/PlayerIcon";

function trimUsernameLineBox(
  badge: HTMLElement,
  context: CanvasRenderingContext2D,
) {
  const baseline = badge.querySelector<HTMLElement>("[data-username-baseline]");
  const label = baseline?.parentElement;
  const username = label?.title;
  if (!baseline || !label?.clientWidth || !username) return;

  const { fontStyle, fontWeight, fontSize, fontFamily } =
    getComputedStyle(label);
  context.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;

  let visibleName = username;
  if (label.scrollWidth > label.clientWidth) {
    const availableTextWidth = label.clientWidth - baseline.offsetLeft;
    let prefix = "";
    for (const { segment } of new Intl.Segmenter().segment(username)) {
      if (context.measureText(`${prefix}${segment}…`).width > availableTextWidth)
        break;
      prefix += segment;
    }
    visibleName = `${prefix}…`;
  }

  // The line box can extend below the lowest painted glyph.
  const { actualBoundingBoxDescent } = context.measureText(visibleName);
  const spareSpace =
    label.offsetHeight - baseline.offsetTop - actualBoundingBoxDescent;
  badge.style.setProperty(
    "--badge-name-margin",
    `${-Math.max(0, spareSpace)}px`,
  );
}

export default function TablePlayerIcon({
  id,
  className,
  player,
  size = "3rem",
  alignWith,
  dimmed,
}: {
  id: string;
  className: string;
  player?: IRoomPlayer;
  size?: string;
  alignWith?: "top" | "right" | "bottom" | "left";
  dimmed?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const badge = ref.current;
    const panel = badge?.parentElement;
    if (!badge || !panel || !alignWith) return;
    const textContext =
      alignWith === "bottom"
        ? document.createElement("canvas").getContext("2d")
        : null;

    const keepEdgeVisible = () => {
      const edge = panel.getBoundingClientRect()[alignWith];
      const clearance =
        alignWith === "bottom"
          ? window.innerHeight - edge
          : alignWith === "right"
            ? window.innerWidth - edge
            : edge;
      // Keep the avatar outline in view when the panel extends past the viewport.
      badge.style.setProperty(
        "--badge-edge-inset",
        `${Math.max(0, 4 - clearance)}px`,
      );
      if (textContext) trimUsernameLineBox(badge, textContext);
    };

    keepEdgeVisible();
    const observer = new ResizeObserver(keepEdgeVisible);
    observer.observe(panel);
    const table = panel.closest("#playContainer");
    if (table) observer.observe(table);
    window.addEventListener("resize", keepEdgeVisible);
    if (alignWith === "bottom") {
      document.fonts.addEventListener("loadingdone", keepEdgeVisible);
    }
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", keepEdgeVisible);
      document.fonts.removeEventListener("loadingdone", keepEdgeVisible);
    };
  }, [alignWith, player?.username, player?.botDifficulty]);

  return (
    <div
      ref={ref}
      id={id}
      className={className}
      style={{ opacity: dimmed ? 0.25 : undefined }}
    >
      <PlayerIcon
        avatarPath={player?.avatarPath || "/avatars/rabbit.svg"}
        borderColor={player?.color || "oklch(64.02% 0.171 15.38)"}
        playerMetadata={player}
        size={size}
        animateLayout={false}
        truncateUsername
      />
    </div>
  );
}
