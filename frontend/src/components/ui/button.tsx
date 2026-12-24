import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "@radix-ui/react-slot";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "group/button relative inline-flex cursor-pointer select-none items-center justify-center gap-2.5 whitespace-nowrap rounded-full text-sm font-semibold transition-[color,background-color,border-color,transform,box-shadow] duration-300 ease-expo active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-[#00111e]",
        secondary: "bg-secondary text-foreground hover:bg-[#d3e2ee]",
        outline: "border border-border bg-card text-foreground hover:border-primary hover:text-primary",
        ghost: "text-muted-foreground hover:bg-secondary hover:text-foreground",
        destructive: "bg-red-50 text-red-800 hover:bg-red-100",
        danger: "bg-red-700 text-white hover:bg-red-800",
        light: "bg-white text-foreground hover:bg-primary hover:text-primary-foreground",
      },
      size: { default: "h-11 px-5", lg: "h-12 px-6 text-[15px]", sm: "h-9 px-4 text-[13px]", icon: "size-11 p-0" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Component = asChild ? Slot : "button";
  return <Component className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

/**
 * Round arrow badge for primary links. On hover the arrow exits up-right and a fresh one slides in
 * from the lower left — the reference site's signature button move.
 */
export function ButtonArrow({ tone = "light", className }: { tone?: "light" | "dark"; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative -mr-2 grid size-7 shrink-0 place-items-center overflow-hidden rounded-full",
        tone === "light" ? "bg-white text-primary" : "bg-primary text-white",
        className,
      )}
    >
      <ArrowUpRight
        size={14}
        className="transition-transform duration-500 ease-expo group-hover/button:-translate-y-6 group-hover/button:translate-x-6 group-focus-visible/button:-translate-y-6 group-focus-visible/button:translate-x-6"
      />
      <ArrowUpRight
        size={14}
        className="absolute -translate-x-6 translate-y-6 transition-transform duration-500 ease-expo group-hover/button:translate-x-0 group-hover/button:translate-y-0 group-focus-visible/button:translate-x-0 group-focus-visible/button:translate-y-0"
      />
    </span>
  );
}
