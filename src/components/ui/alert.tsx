import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { CircleAlert, TriangleAlert, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

const alertVariants = cva(
  "group/alert relative grid w-full gap-0.5 rounded-lg border px-2.5 py-2 text-left text-sm has-data-[slot=alert-action]:relative has-data-[slot=alert-action]:pr-18 has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-2 *:[svg]:row-span-2 *:[svg]:translate-y-0.5 *:[svg]:text-current *:[svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-card text-card-foreground",
        warning: "bg-card text-card-foreground *:[svg]:text-warning",
        destructive:
          "bg-card text-destructive *:data-[slot=alert-description]:text-destructive/90 *:[svg]:text-current",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
)

type AlertVariant = NonNullable<VariantProps<typeof alertVariants>["variant"]>

// Ajout du projet au composant shadcn : chaque ton porte son icône, `icon` la remplace.
const VARIANT_ICONS: Record<AlertVariant, LucideIcon | null> = {
  default: null,
  warning: TriangleAlert,
  destructive: CircleAlert,
}

function Alert({
  className,
  variant = "default",
  icon: Icon = VARIANT_ICONS[variant] ?? undefined,
  children,
  ...props
}: React.ComponentProps<"div"> & { variant?: AlertVariant; icon?: LucideIcon }) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      {Icon ? <Icon aria-hidden /> : null}
      {children}
    </div>
  )
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "font-medium group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground",
        className,
      )}
      {...props}
    />
  )
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "text-sm text-balance text-muted-foreground md:text-pretty [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4",
        className,
      )}
      {...props}
    />
  )
}

function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="alert-action" className={cn("absolute top-2 right-2", className)} {...props} />
  )
}

export { Alert, AlertTitle, AlertDescription, AlertAction }
