"use client"

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// Valeurs de la fiche FloatingPanel du design system, en px car le déplacement et le redimensionnement calculent en px
const DEFAULT_SIZE = { width: 380, height: 520 } as const
const DEFAULT_TOP = 64
const DEFAULT_RIGHT = 16
const MIN_SIZE = { width: 320, height: 360 } as const
// Hauteur de l'en-tête admin (h-14) : la fenêtre ne glisse pas dessous
const MIN_TOP = 56

interface Size {
  readonly width: number
  readonly height: number
}
interface Rect extends Size {
  readonly x: number
  readonly y: number
}
type Transform = (start: Rect, dx: number, dy: number, bounds: Size) => Rect
interface Gesture {
  readonly pointerId: number
  readonly originX: number
  readonly originY: number
  readonly start: Rect
  readonly transform: Transform
}

// Le minimum l'emporte quand le viewport est plus petit que lui : jamais à gauche de 0 ni sous MIN_TOP
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max))

const viewport = (): Size => ({ width: window.innerWidth, height: window.innerHeight })

const initialRect = ({ width, height }: Size): Rect => ({
  x: Math.max(0, width - DEFAULT_SIZE.width - DEFAULT_RIGHT),
  y: DEFAULT_TOP,
  width: Math.min(DEFAULT_SIZE.width, width),
  height: Math.min(DEFAULT_SIZE.height, height - DEFAULT_TOP),
})

const move: Transform = (start, dx, dy, bounds) => ({
  ...start,
  x: clamp(start.x + dx, 0, bounds.width - start.width),
  y: clamp(start.y + dy, MIN_TOP, bounds.height - start.height),
})

const fit = (rect: Rect, bounds: Size): Rect =>
  move(
    {
      ...rect,
      width: clamp(rect.width, MIN_SIZE.width, bounds.width),
      height: clamp(rect.height, MIN_SIZE.height, bounds.height - MIN_TOP),
    },
    0,
    0,
    bounds,
  )

const resizeFromRight: Transform = (start, dx, dy, bounds) => ({
  ...start,
  width: clamp(start.width + dx, MIN_SIZE.width, bounds.width - start.x),
  height: clamp(start.height + dy, MIN_SIZE.height, bounds.height - start.y),
})

const resizeFromLeft: Transform = (start, dx, dy, bounds) => {
  const width = clamp(start.width - dx, MIN_SIZE.width, start.x + start.width)
  return {
    ...start,
    x: Math.max(0, start.x + start.width - width),
    width,
    height: clamp(start.height + dy, MIN_SIZE.height, bounds.height - start.y),
  }
}

interface FloatingPanelProps {
  title: string
  icon?: ReactNode
  /** Boutons d'en-tête avant la croix de fermeture. */
  actions?: ReactNode
  /** Épinglé sous le corps : le champ de saisie. */
  footer?: ReactNode
  onClose: () => void
  children: ReactNode
}

const resizeHandleClass = "absolute bottom-0 z-10 size-3.5 touch-none"

const RESIZE_HANDLES = [
  { key: "left", className: "left-0 cursor-nesw-resize", transform: resizeFromLeft },
  { key: "right", className: "right-0 cursor-nwse-resize", transform: resizeFromRight },
] as const satisfies readonly { key: string; className: string; transform: Transform }[]

/**
 * Fenêtre non modale qui flotte au-dessus de la page, déplacée par son en-tête et redimensionnée
 * par ses coins bas. Sous l'en-tête, les menus, les popovers et les modales (z-20 contre z-50).
 * Montée à l'ouverture seulement : sa position initiale lit la fenêtre du navigateur, et elle se
 * re-borne quand celle-ci rétrécit.
 */
export function FloatingPanel({
  title,
  icon,
  actions,
  footer,
  onClose,
  children,
}: FloatingPanelProps) {
  const [rect, setRect] = useState(() => initialRect(viewport()))
  const gesture = useRef<Gesture | null>(null)

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      // Une modale ou un menu ouvert par-dessus consomme déjà Échap
      if (event.key === "Escape" && !event.defaultPrevented) onClose()
    }
    window.addEventListener("keydown", closeOnEscape)
    return () => {
      window.removeEventListener("keydown", closeOnEscape)
    }
  }, [onClose])

  useEffect(() => {
    const keepInViewport = () => {
      setRect((current) => fit(current, viewport()))
    }
    window.addEventListener("resize", keepInViewport)
    return () => {
      window.removeEventListener("resize", keepInViewport)
    }
  }, [])

  const begin = (event: PointerEvent<HTMLElement>, transform: Transform) => {
    if (event.button !== 0) return
    if (event.target instanceof Element && event.target.closest("button")) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    gesture.current = {
      pointerId: event.pointerId,
      originX: event.clientX,
      originY: event.clientY,
      start: rect,
      transform,
    }
  }

  const track = (event: PointerEvent<HTMLElement>) => {
    const current = gesture.current
    if (current?.pointerId !== event.pointerId) return
    setRect(
      current.transform(
        current.start,
        event.clientX - current.originX,
        event.clientY - current.originY,
        viewport(),
      ),
    )
  }

  const end = (event: PointerEvent<HTMLElement>) => {
    if (gesture.current?.pointerId === event.pointerId) gesture.current = null
  }

  return (
    <section
      role="dialog"
      aria-modal="false"
      aria-label={title}
      data-slot="floating-panel"
      className="fixed z-20 flex flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-lg"
      style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
      onPointerMove={track}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <header
        data-slot="floating-panel-header"
        className="flex h-10 shrink-0 cursor-move touch-none items-center gap-2 border-b border-border pr-1.5 pl-3 select-none"
        onPointerDown={(event) => {
          begin(event, move)
        }}
      >
        {icon ? (
          <span
            aria-hidden="true"
            className="inline-flex size-4 shrink-0 text-muted-foreground [&>svg]:size-4"
          >
            {icon}
          </span>
        ) : null}
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
        <span className="flex items-center gap-1">
          {actions}
          <Button variant="ghost" size="icon-xs" aria-label="Fermer" onClick={onClose}>
            <XIcon className="size-3.5" />
          </Button>
        </span>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
      {footer ? <div className="shrink-0 px-3 pt-2 pb-3">{footer}</div> : null}
      {RESIZE_HANDLES.map(({ key, className, transform }) => (
        <span
          key={key}
          aria-hidden="true"
          className={cn(resizeHandleClass, className)}
          onPointerDown={(event) => {
            begin(event, transform)
          }}
        />
      ))}
    </section>
  )
}
