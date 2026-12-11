import * as React from "react";

import { cn } from "~/lib/utils";

const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => {
  return (
    <input
      type={type}
      className={cn(
        "flex h-10 rounded-md border border-darkGreen/60 bg-background px-2 py-1 text-darkGreen ring-2 ring-transparent ring-offset-2 ring-offset-transparent transition-shadow duration-150 ease-out file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:ring-darkGreen focus-visible:ring-offset-background focus-visible:outline-hidden enabled:hover:border-darkGreen disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
        className,
      )}
      ref={ref}
      {...props}
    />
  );
});
Input.displayName = "Input";

export { Input };
