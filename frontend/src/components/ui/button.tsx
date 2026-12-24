import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "group inline-flex cursor-pointer items-center justify-center gap-2.5 whitespace-nowrap rounded-full text-sm font-semibold transition-[color,background-color,border-color,transform] duration-200 ease-smooth active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-[#083349]",
        secondary: "bg-secondary text-foreground border border-border hover:border-primary/40 hover:bg-[#dae7f2]",
        outline: "border border-border bg-card text-foreground hover:border-primary/50 hover:bg-surface",
        ghost: "text-muted-foreground hover:bg-secondary hover:text-foreground",
        destructive: "bg-red-50 text-red-800 border border-red-200 hover:bg-red-100",
      },
      size: { default: "h-11 px-5", sm: "h-9 px-4 text-[13px]", icon: "size-10 p-0" },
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