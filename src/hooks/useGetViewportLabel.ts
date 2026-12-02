import { useEffect, useLayoutEffect } from "react";
import { type ViewportLabel } from "~/store/roomStore";

function useGetViewportLabel(setViewportLabel: (label: ViewportLabel) => void) {
  const useIsomorphicLayoutEffect =
    typeof window !== "undefined" ? useLayoutEffect : useEffect;

  useIsomorphicLayoutEffect(() => {
    function handleResize() {
      let viewportLabel: ViewportLabel = "mobile";

      // TODO: experiment with this
      if (window.innerHeight >= 667) {
        viewportLabel = "mobileLarge";
      }

      if (window.innerWidth >= 1024 && window.innerHeight >= 700) {
        viewportLabel = "tablet";
      }

      if (window.innerWidth >= 1500 && window.innerHeight >= 800) {
        viewportLabel = "desktop";
      }

      setViewportLabel(viewportLabel);
    }

    handleResize();

    window.addEventListener("resize", handleResize);

    return () => window.removeEventListener("resize", handleResize);
  }, [setViewportLabel]);
}

export default useGetViewportLabel;
