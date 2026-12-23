import { AnimatePresence } from "framer-motion";
import { useEffect, type ReactNode } from "react";
import { Montserrat } from "next/font/google";
import { Toaster, ToastBar } from "react-hot-toast";
import TopRightControls from "../TopRightControls/TopRightControls";
import { IoSadSharp } from "react-icons/io5";
import usePlayerLeftRoom from "~/hooks/usePlayerLeftRoom";
import useRejoinRoom from "~/hooks/useRejoinRoom";
import { useRoundPauseSync } from "~/hooks/useRoundPause";
import Head from "next/head";
import { useRouter } from "next/router";
import useResetPlayerStateUponPageLoad from "~/hooks/useResetPlayerStateUponPageLoad";
import { useInitializeAudioContext } from "~/hooks/useInitializeAudioContext";
import useGracefullyReconnectToSocket from "~/hooks/useGracefullyReconnectToSocket";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
} from "~/components/ui/alert-dialog";
import { useRoomStoreFields } from "~/context/RoomContext";
import { Button } from "~/components/ui/button";
import { useFriendUpdates } from "~/hooks/useFriends";
import useInitializeUserStats from "~/hooks/useInitializeUserStats";
import usePostSignUpRegistration from "~/hooks/usePostSignUpRegistration";
import { cardAssets } from "~/utils/cardAssetPaths";
import backgroundTexture from "public/backgroundTexture/backgroundTexture.webp";

const montserrat = Montserrat({
  weight: "variable",
  subsets: ["latin"],
});

const siteOrigin = "https://www.playsqueak.com";
const homeDescription =
  "Play Nerts online for free with Squeak, a multiplayer solitaire game for 2–8 players. Create a room for friends or practice against bots.";
const homeStructuredData = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebPage",
  url: `${siteOrigin}/`,
  primaryImageOfPage: `${siteOrigin}/squeak-search-preview.png`,
});

const publicPageMetadata: Partial<
  Record<string, { title: string; description: string }>
> = {
  "/": {
    title: "Play Nerts Online with Friends | Squeak",
    description: homeDescription,
  },
  "/how-to-play": {
    title: "How to Play Nerts | Squeak",
    description:
      "Learn how to play Nerts (Nertz) in Squeak, from setting up your cards and making legal moves to calling Squeak and scoring a round.",
  },
  "/create": {
    title: "Create a Nerts Room | Squeak",
    description:
      "Host a Squeak game, invite friends with a room code, or add bots to practice Nerts.",
  },
  "/join": {
    title: "Join a Nerts Room | Squeak",
    description:
      "Find a public Squeak room or enter a room code to play Nerts with friends.",
  },
  "/privacy": {
    title: "Privacy Policy | Squeak",
    description: "Learn how Squeak collects and uses information on its site.",
  },
};

const roomPageTitles: Partial<Record<string, string>> = {
  "/join/[...roomCode]": "Join Room | Squeak",
  "/game/[...roomCode]": "Play | Squeak",
};

interface GeneralLayout {
  children: ReactNode;
}

function GeneralLayout({ children }: GeneralLayout) {
  const { pathname } = useRouter();
  const pageMetadata = publicPageMetadata[pathname];
  const title = pageMetadata?.title ?? roomPageTitles[pathname] ?? "Squeak";
  const description = pageMetadata?.description ?? homeDescription;
  const canonicalUrl = pageMetadata ? `${siteOrigin}${pathname}` : undefined;

  const { showUserWasKickedDialog, setShowUserWasKickedDialog, deckVariant } =
    useRoomStoreFields((state) => ({
      showUserWasKickedDialog: state.showUserWasKickedDialog,
      setShowUserWasKickedDialog: state.setShowUserWasKickedDialog,
      deckVariant: state.deckVariant,
    }));

  useEffect(() => {
    // Prefetch only the selected deck to avoid fetching every card variant.
    let preloadedContainer: HTMLDivElement | undefined;
    const timer = setTimeout(() => {
      const preloadedImages = Object.entries(cardAssets)
        .filter(
          ([key]) =>
            key.endsWith(deckVariant) ||
            key.startsWith("cardBack") ||
            key.startsWith("squeakBuzzer"),
        )
        .map(([, imagePath]) => {
          const img = new Image();
          img.src = imagePath.src;
          img.width = 0;
          img.height = 0;
          img.style.visibility = "hidden"; // Ensure it's not visible even if somehow it tries to render
          return img;
        });

      // append images to a hidden container
      const container = document.createElement("div");
      container.style.display = "none";
      preloadedImages.forEach((img) => container.appendChild(img));
      document.body.appendChild(container);

      preloadedContainer = container;
    }, 2500);

    return () => {
      clearTimeout(timer);
      preloadedContainer?.remove();
    };
  }, [deckVariant]);

  useGracefullyReconnectToSocket();
  usePlayerLeftRoom();
  useRejoinRoom();
  useRoundPauseSync();
  useResetPlayerStateUponPageLoad();
  useInitializeAudioContext();
  useFriendUpdates();
  useInitializeUserStats();
  usePostSignUpRegistration();

  return (
    <>
      <main
        className={`${montserrat.className} baseVertFlex relative min-h-[100dvh] !justify-between`}
      >
        <Head>
          <style>{`
            html {
              font-family: ${montserrat.style.fontFamily};
            }
          `}</style>
          <link
            rel="preload"
            href={backgroundTexture.src}
            as="image"
            type="image/webp"
            fetchPriority="high"
          />
          <title>{title}</title>
          <meta name="description" content={description} />

          {/* PWA related */}
          <meta name="theme-color" content="hsl(120deg, 100%, 86%)" />
          <link rel="manifest" href="/manifest.json" />

          {/* makes it so page can't be overscrolled (which is the default iOS scrolling implemenation) */}
          <meta
            name="viewport"
            content="width=device-width, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0, user-scalable=no, height=device-height"
          ></meta>
          <link
            rel="icon"
            href="/favicon.ico"
            sizes="16x16 32x32 48x48 96x96"
          />
          {canonicalUrl && <link rel="canonical" href={canonicalUrl} />}
          <meta name="twitter:card" content="summary_large_image" />
          <meta property="og:site_name" content="Squeak" />
          <meta property="og:title" content={title} />
          {canonicalUrl && <meta property="og:url" content={canonicalUrl} />}
          <meta property="og:description" content={description} />
          <meta property="og:type" content="website" />
          <meta
            property="og:image"
            content={`${siteOrigin}/openGraphImage.png`}
          />
          <meta property="og:image:width" content="1200" />
          <meta property="og:image:height" content="630" />
          <meta
            property="og:image:alt"
            content="Three playing cards fanned above the Squeak logo on a green background"
          />
        </Head>

        {pathname === "/" && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: homeStructuredData }}
          />
        )}

        <TopRightControls>
          <AnimatePresence mode="wait">{children}</AnimatePresence>
        </TopRightControls>

        <AlertDialog open={showUserWasKickedDialog}>
          <AlertDialogContent>
            <AlertDialogTitle className="baseVertFlex gap-2 font-semibold">
              <IoSadSharp className="size-6" />
              You were kicked
            </AlertDialogTitle>

            <AlertDialogDescription
              render={<div />}
              className="baseVertFlex mb-4 text-center"
            >
              <p className="w-48 xs:w-auto">
                The room owner has kicked you from the room.
              </p>
            </AlertDialogDescription>

            <div className="baseFlex w-full">
              <Button
                onClick={() => setShowUserWasKickedDialog(false)}
                className="w-3/4"
              >
                I understand
              </Button>
            </div>
          </AlertDialogContent>
        </AlertDialog>

        <Toaster
          position={"top-center"}
          toastOptions={{
            duration: 30000,
          }}
        >
          {(t) => <ToastBar toast={t} />}
        </Toaster>
      </main>
    </>
  );
}

export default GeneralLayout;
