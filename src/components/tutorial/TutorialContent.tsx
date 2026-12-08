import Image from "next/image";
import type { ReactNode } from "react";
import { GiClubs, GiHearts, GiSpades } from "react-icons/gi";
import boardPlacementExample from "public/tutorial/boardPlacementExample.jpg";
import labeledPlayerContainer from "public/tutorial/labeledPlayerContainer.png";
import mobileLabeledPlayerContainer from "public/tutorial/mobileLabeledPlayerContainer.png";
import squeakStackPlacementExample from "public/tutorial/squeakStackPlacementExample.png";

const screenshotClassName =
  "h-auto max-w-full rounded-md border border-white shadow-lg";

export default function TutorialContent({
  heading = "h2",
}: {
  heading?: "h2" | "h3";
}) {
  return (
    <>
      <TutorialSection title="Preparation" heading={heading}>
        <p>
          Each player starts with their own standard deck of cards. Shuffle and
          deal 13 cards into your Squeak deck, then deal four face-up cards from
          the remaining deck to start your four Squeak piles. Cards are drawn
          from the player&apos;s deck to their hand three at a time, however
          only the top card from the player&apos;s hand is available for play.
        </p>
        <picture className="max-w-full self-center">
          <source
            media="(min-width: 1024px) and (min-height: 700px)"
            srcSet={labeledPlayerContainer.src}
            width={labeledPlayerContainer.width}
            height={labeledPlayerContainer.height}
          />
          <Image
            unoptimized
            src={mobileLabeledPlayerContainer}
            alt="The player's deck, hand, Squeak deck, and four Squeak piles"
            className={screenshotClassName}
          />
        </picture>
      </TutorialSection>

      <TutorialSection title="Objective" heading={heading}>
        <p>
          The goal of each round is to accrue as many points as possible and
          empty your Squeak deck, which reveals your Squeak button. When
          pressed, it ends the current round and adds ten extra points to your
          total. You may delay pressing the Squeak button indefinitely if you
          think you can still get more points.
        </p>
      </TutorialSection>

      <TutorialSection title="Rules" heading={heading}>
        <ul className="list-disc space-y-8 pl-4">
          <li>
            <div className="flex flex-col items-start gap-4 sm:flex-row sm:gap-8">
              <p>
                To earn points, you must place cards on piles on the board. Each
                pile must start with an ace, and every card placed afterwards on
                that pile must be of the{" "}
                <span className="font-semibold underline underline-offset-2">
                  same suit
                </span>{" "}
                and be{" "}
                <span className="font-semibold underline underline-offset-2">
                  one rank higher
                </span>{" "}
                than the previous card (ex. A
                <span className="inline-flex font-semibold underline underline-offset-2">
                  <GiClubs size="0.7rem" className="ml-0.5" />
                </span>{" "}
                , 2
                <span className="inline-flex font-semibold underline underline-offset-2">
                  <GiClubs size="0.7rem" className="ml-0.5" />
                </span>{" "}
                , 3
                <span className="inline-flex font-semibold underline underline-offset-2">
                  <GiClubs size="0.7rem" className="mx-0.5" />
                </span>
                ). Each card placed is worth one point.
              </p>
              <Image
                unoptimized
                src={boardPlacementExample}
                alt={"Example of a card being placed on the board"}
                width={263}
                height={203}
                className={screenshotClassName}
                placeholder="blur"
              />
            </div>
          </li>
          <li>
            <div className="flex flex-col items-start gap-4 sm:flex-row sm:gap-8">
              <p>
                You may place cards on your squeak piles as well, however each
                card must be of{" "}
                <span className="font-semibold underline underline-offset-2">
                  opposite color
                </span>{" "}
                and{" "}
                <span className="font-semibold underline underline-offset-2">
                  one rank lower
                </span>{" "}
                than the previous card, similar to Solitaire (ex. J
                <span className="inline-flex font-semibold underline underline-offset-2">
                  <GiSpades size="0.7rem" className="ml-0.5" />
                </span>{" "}
                , 10
                <span className="inline-flex font-semibold underline underline-offset-2">
                  <GiHearts size="0.7rem" className="ml-0.5" />
                </span>{" "}
                , 9
                <span className="inline-flex font-semibold underline underline-offset-2">
                  <GiClubs size="0.7rem" className="mx-0.5" />
                </span>
                ). Only the last card in your squeak pile is able to be played
                on the board, however you can move a group of cards between
                piles as long as the stacking rules are followed.
              </p>
              <Image
                unoptimized
                src={squeakStackPlacementExample}
                alt={"Example of a card being placed on the board"}
                width={302}
                height={186}
                className={screenshotClassName}
                placeholder="blur"
              />
            </div>
          </li>
          <li>
            <p className="w-full">
              There are no turns in Squeak, you may place cards anywhere at any
              time as long as they follow the above rules.
            </p>
          </li>
        </ul>
      </TutorialSection>

      <TutorialSection title="Scoring" heading={heading}>
        <ul className="list-disc space-y-4 pl-4">
          <li>
            Points are calculated after the end of each round. Each card a
            player placed onto a board pile is worth one point.
          </li>
          <li>
            The player who Squeaked receives an additional ten points, other
            players lose a point for every card left in their Squeak deck.
          </li>
          <li>
            When a player reaches the room&apos;s predetermined point threshold,
            that player has won and the game is over.
          </li>
        </ul>
      </TutorialSection>

      <TutorialSection title="Voting" heading={heading}>
        <ul className="list-disc space-y-4 pl-4">
          <li>
            If a player feels that no one has a valid move to make, they may
            start a vote to rotate everyone&apos;s deck by one card. This should
            increase the chance for more valid moves to be made.
          </li>
          <li>
            If the decks have been rotated multiple times and it feels like the
            game is at a standstill, players may vote to end the round where it
            is. Note that nobody will receive the Squeak bonus if this vote
            passes.
          </li>
          <li>Votes require every player to agree in order to pass.</li>
        </ul>
      </TutorialSection>
    </>
  );
}

function TutorialSection({
  title,
  heading: Heading,
  children,
}: {
  title: string;
  heading: "h2" | "h3";
  children: ReactNode;
}) {
  return (
    <section className="flex w-full flex-col gap-2 px-2 text-left text-sm text-lightGreen lg:text-base">
      <Heading className="text-base font-medium underline underline-offset-2">
        {title}
      </Heading>
      {children}
    </section>
  );
}
