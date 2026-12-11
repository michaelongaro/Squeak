import Link from "next/link";
import TutorialContent from "~/components/tutorial/TutorialContent";
import { buttonVariants } from "~/components/ui/button";

export default function HowToPlay() {
  return (
    <div className="w-full px-4 pt-16 pb-8">
      <article className="selectable-content mx-auto flex w-full max-w-3xl flex-col gap-8 rounded-md border-2 border-white bg-gradient-to-br from-green-800 to-green-850 p-5 text-lightGreen shadow-lg sm:p-8">
        <header className="space-y-3">
          <Link
            href="/"
            className="inline-block text-sm underline underline-offset-4 select-none hover:text-white"
          >
            Back to Squeak
          </Link>
          <h1 className="text-2xl font-bold sm:text-3xl">How to Play Nerts</h1>
          <p className="text-sm leading-relaxed lg:text-base">
            Nerts, also spelled Nertz, is multiplayer solitaire. In Squeak, 2–8
            players race to play cards on a shared board and empty their own
            Squeak deck.
          </p>
        </header>

        <TutorialContent />

        <Link
          href="/create"
          className={buttonVariants({
            className: "self-center select-none hover:brightness-90",
          })}
        >
          Create room
        </Link>
      </article>
    </div>
  );
}
