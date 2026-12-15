import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]/40 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-[var(--color-primary)] text-[var(--color-primary-foreground)] shadow-sm hover:brightness-110',
        destructive: 'bg-red-500/90 text-white shadow-sm hover:bg-red-500',
        outline: 'border border-[var(--color-input)] bg-transparent hover:bg-[var(--color-muted)]',
        secondary: 'bg-[var(--color-secondary)] text-[var(--color-foreground)] hover:brightness-125',
        ghost: 'text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)] hover:bg-[var(--color-muted)]',
        link: 'text-[var(--color-primary)] underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-8 px-3 text-xs [&_svg]:h-3.5 [&_svg]:w-3.5',
        sm: 'h-7 px-2.5 text-[11px] [&_svg]:h-3.5 [&_svg]:w-3.5',
        lg: 'h-9 px-4 text-sm [&_svg]:h-4 [&_svg]:w-4',
        icon: 'h-7 w-7 [&_svg]:h-3.5 [&_svg]:w-3.5',
        'icon-sm': 'h-6 w-6 [&_svg]:h-3 [&_svg]:w-3',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => (
    <button ref={ref} type={type} className={cn(buttonVariants({ variant, size, className }))} {...props} />
  ),
);
Button.displayName = 'Button';
