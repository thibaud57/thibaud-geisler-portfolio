import { useCallback, useState } from "react"

// `clientWidth` exclut la barre de défilement. Mesuré dès l'attache, pendant le commit : la mise à jour passe avant le premier affichage.
export function useClientWidth() {
  const [width, setWidth] = useState(0)
  const ref = useCallback((node: HTMLElement | null) => {
    if (!node) return
    setWidth(node.clientWidth)
    const observer = new ResizeObserver(() => {
      setWidth(node.clientWidth)
    })
    observer.observe(node)
    return () => {
      observer.disconnect()
    }
  }, [])
  return [ref, width] as const
}
