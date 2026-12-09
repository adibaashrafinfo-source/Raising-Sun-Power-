import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { ChevronDown, MoreHorizontal } from "lucide-react"
import { Link } from "react-router-dom"

import { MenuBadge, type MenuPanelItem } from "@/components/layout/MegaMenu"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

export type NavItem = {
  key: string
  label: string
  to: string
  /** Small pill over the label, e.g. HOT or FREE. */
  badge?: string
  /** Entries for the dropdown this item opens on hover. */
  panel?: MenuPanelItem[]
  /** Never moved into the "More" overflow, however narrow the bar gets. */
  pinned?: boolean
}

/** Room kept free for the "More" button once anything has to move into it. */
const MORE_RESERVE = 40

const ITEM_BASE =
  "relative inline-flex items-center whitespace-nowrap rounded-lg py-2 font-bold uppercase text-text no-underline transition-colors hover:text-orange-500"
/**
 * How tightly the labels are set. The bar starts roomy and steps down to tighter spacing and a smaller
 * size before it ever moves a menu into "More", so every menu stays on the one line.
 */
const DENSITY_CLASS = [
  "gap-0.5 px-1.5 text-[12px] tracking-[0.02em] xl:gap-1 xl:px-2.5 xl:text-[13.5px]",
  "gap-0.5 px-1.5 text-[12px] tracking-[0.01em]",
  "gap-0.5 px-1 text-[11px] tracking-normal",
  "gap-0 px-0.5 text-[10.5px] tracking-normal",
]

/** The "More" overflow panel sits in the portal root, outside the header's
 *  forced-light scope, so it needs its own light styling to match the bar
 *  rather than following the page theme (dark mode would otherwise hand it
 *  the page's dark surface tokens while the header row stays light). */
const MORE_PANEL_CLASS =
  "min-w-[180px] rounded-2xl border border-black/10 bg-white p-1.5 text-black shadow-[0_24px_60px_rgba(0,0,0,.18)]"
const MORE_ITEM_CLASS = "rounded-xl text-black hover:bg-black/[.05] focus:bg-black/[.05] data-[highlighted]:bg-black/[.05]"

/**
 * The header's primary navigation. It stays on one line: the row measures
 * itself and anything that does not fit moves into a "More" dropdown, so adding
 * categories from the admin panel can never wrap the bar. The dropdown panels
 * are drawn by the header, because this row clips its own overflow.
 */
export function MainNav({
  items,
  openKey,
  onOpen,
  onClose,
}: {
  items: NavItem[]
  openKey: string | null
  onOpen: (key: string, anchor: HTMLElement) => void
  onClose: () => void
}) {
  const rowRef = useRef<HTMLDivElement>(null)
  // Keys of the items that did not fit and live in "More". Every item is always rendered (a hidden
  // one is taken out of the flow but keeps its width), so each pass can measure all of them.
  const [hiddenKeys, setHiddenKeys] = useState<string[]>([])
  const [pass, setPass] = useState(0)
  const [density, setDensity] = useState(0)

  useEffect(() => {
    const row = rowRef.current
    if (!row) return
    const observer = new ResizeObserver(() => {
      setDensity(0) // re-measure from the roomiest setting whenever the width changes
      setPass((p) => p + 1)
    })
    observer.observe(row)
    return () => observer.disconnect()
  }, [items.length])

  // A different set of menus (categories added in the admin) also starts from the roomy setting.
  useEffect(() => {
    setDensity(0)
  }, [items.length])

  useLayoutEffect(() => {
    const row = rowRef.current
    if (!row) return
    const els = new Map<string, HTMLElement>()
    for (const el of Array.from(row.children) as HTMLElement[]) {
      if (el.dataset.nav === "item" && el.dataset.key) els.set(el.dataset.key, el)
    }
    if (els.size < items.length) return

    const total = row.clientWidth
    const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0
    const width = (key: string) => (els.get(key)?.offsetWidth ?? 0) + gap
    const all = items.reduce((sum, item) => sum + width(item.key), 0)

    // Too wide: tighten the labels one step and measure again, before giving anything up.
    if (all > total && density < DENSITY_CLASS.length - 1) {
      setDensity(density + 1)
      return
    }

    const hidden: string[] = []
    if (all > total) {
      // Pinned items (Calculator, Services…) never go into "More": the items that give way are
      // the unpinned ones, last first, until what is left fits beside the "More" button.
      let used = all + MORE_RESERVE
      for (let i = items.length - 1; i >= 0 && used > total; i--) {
        if (items[i].pinned) continue
        hidden.push(items[i].key)
        used -= width(items[i].key)
      }
    }
    setHiddenKeys((prev) => (prev.length === hidden.length && prev.every((k, i) => k === hidden[i]) ? prev : hidden))
  }, [items, pass, density])

  const overflow = items.filter((item) => hiddenKeys.includes(item.key))

  return (
    <div ref={rowRef} className="flex items-center justify-between gap-0 overflow-hidden py-2">
      {items.map((item) => {
        const isOpen = openKey === item.key
        const isHidden = hiddenKeys.includes(item.key)
        return (
          <div
            key={item.key}
            data-nav="item"
            data-key={item.key}
            aria-hidden={isHidden || undefined}
            className={cn("shrink-0", isHidden && "pointer-events-none invisible absolute")}
            onMouseEnter={item.panel ? (e) => onOpen(item.key, e.currentTarget) : undefined}
            onMouseLeave={item.panel ? onClose : undefined}
          >
            <Link to={item.to} className={cn(ITEM_BASE, DENSITY_CLASS[density], isOpen && "text-orange-500")}>
              {item.label}
              {item.panel && (
                <ChevronDown className={cn("size-3 transition-transform duration-200", isOpen && "rotate-180")} />
              )}
              {item.badge && (
                <span className="absolute -top-1.5 right-0.5">
                  <MenuBadge label={item.badge} />
                </span>
              )}
            </Link>
          </div>
        )
      })}
      {overflow.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="More menu items" className={`${ITEM_BASE} ${DENSITY_CLASS[density]} shrink-0 outline-none`}>
            <MoreHorizontal className="size-[18px]" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className={MORE_PANEL_CLASS}>
            {overflow.map((item) => (
              <DropdownMenuItem key={item.key} asChild className={MORE_ITEM_CLASS}>
                <Link to={item.to} className="flex items-center gap-2">
                  {item.label}
                  {item.badge && <MenuBadge label={item.badge} />}
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}
