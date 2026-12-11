import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { GiClubs, GiDiamonds, GiHearts, GiSpades } from "react-icons/gi";

import { IoIosArrowForward } from "react-icons/io";
import { cn } from "~/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-md text-base font-normal ring-offset-background transition-[background-color,border-color,color,filter,scale] motion-reduce:transition-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 overflow-hidden",

  {
    variants: {
      variant: {
        default:
          "bg-lightGreen text-darkGreen disabled:cursor-not-allowed disabled:select-none",
        destructive:
          "relative border-2 border-red-700 bg-white text-red-700 hover:border-transparent hover:bg-red-700 hover:text-white active:border-transparent active:bg-red-800 active:text-white",
        outline:
          "border-2 border-darkGreen bg-white text-darkGreen hover:border-transparent hover:bg-green-200 active:border-transparent active:bg-green-300",
        secondary:
          "select-none border-2 border-lightGreen bg-darkGreen text-lightGreen hover:border-transparent hover:bg-lightGreen hover:text-darkGreen data-active:border-transparent data-active:bg-lightGreen data-active:text-darkGreen",
        ghost:
          "hover:bg-accent hover:text-accent-foreground active:bg-gray-200 active:text-accent-foreground",
        link: "text-lightGreen underline-offset-4 hover:underline active:brightness-75",
        text: "relative text-lightGreen hover:brightness-90 active:brightness-75",
        drawer:
          "relative w-full rounded-none border-darkGreen/20 bg-white py-4 text-darkGreen hover:bg-green-50 active:bg-green-100",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 px-3",
        lg: "h-11 px-8",
        icon: "h-10 w-10",
      },
    },
    compoundVariants: [
      {
        variant: [
          "default",
          "destructive",
          "outline",
          "secondary",
          "ghost",
          "drawer",
        ],
        className: "active:scale-97",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  forceActive?: boolean;
  disabled?: boolean;
  showCardSuitAccents?: boolean;
  showArrow?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      className,
      variant,
      size,
      forceActive,
      showCardSuitAccents,
      showArrow,
      ...props
    },
    ref,
  ) => {
    const hasSuitAccents = variant === "secondary" && showCardSuitAccents;

    return (
      <ButtonPrimitive
        ref={ref}
        {...props}
        data-active={variant === "secondary" && forceActive ? true : undefined}
        className={cn(
          buttonVariants({ variant, size }),
          variant === "secondary" && "relative p-0",
          hasSuitAccents && "group/button px-6 py-[1.15rem]",
          className,
        )}
      >
        {children}
        {hasSuitAccents && (
          <CardSuitAccents
            className={
              forceActive
                ? "opacity-100"
                : "opacity-0 group-hover/button:opacity-100"
            }
          />
        )}
        {variant === "drawer" && showArrow && (
          <IoIosArrowForward
            aria-hidden="true"
            size="1rem"
            className="absolute right-4"
          />
        )}
      </ButtonPrimitive>
    );
  },
);
Button.displayName = "Button";

function CardSuitAccents({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 text-darkGreen",
        className,
      )}
    >
      <GiClubs className="absolute top-1 left-1 size-[0.9rem] rotate-[315deg]" />
      <GiDiamonds className="absolute top-1 right-1 size-[0.9rem] rotate-[45deg]" />
      <GiHearts className="absolute bottom-1 left-1 size-[0.9rem] rotate-[225deg]" />
      <GiSpades className="absolute right-1 bottom-1 size-[0.9rem] rotate-[135deg]" />
    </span>
  );
}

export { Button, buttonVariants, CardSuitAccents };
