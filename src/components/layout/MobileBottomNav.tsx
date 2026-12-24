import { useState } from "react"
import { Home, LayoutGrid, Search, ShieldCheck, ShoppingCart, User } from "lucide-react"
import { Link, useLocation } from "react-router-dom"

import { MobileCategorySheet } from "@/components/layout/MobileCategorySheet"
import { adminLandingPath, isAdminRole } from "@/lib/admin-access"
import { useAuth } from "@/lib/auth-provider"
import { cn } from "@/lib/utils"
import { useCartStore } from "@/store/cart-store"

export function MobileBottomNav() {
  const location = useLocation()
  const { profile } = useAuth()
  const isStaff = isAdminRole(profile?.role)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const openMobileMenu = useCartStore((s) => s.openMobileMenu)
  const openCart = useCartStore((s) => s.openCart)
  const cartCount = useCartStore((s) => s.cartCount())

  const tabClass = (active: boolean) =>
    cn(
      "flex flex-1 flex-col items-center gap-0.5 py-1 text-[10.5px] font-semibold",
      active ? "text-blue" : "text-muted",
    )

  return (
    <>
      <MobileCategorySheet open={categoriesOpen} onClose={() => setCategoriesOpen(false)} />
      <nav className="fixed inset-x-0 bottom-0 z-[70] flex justify-around border-t border-border bg-[var(--surface)]/85 px-1 pb-[calc(8px+env(safe-area-inset-bottom))] pt-2 backdrop-blur-xl lg:hidden">
        <Link to="/" className={tabClass(location.pathname === "/")}>
          <Home className="size-[21px]" />
          Home
        </Link>
        <button
          onClick={() => setCategoriesOpen((v) => !v)}
          aria-expanded={categoriesOpen}
          className={tabClass(categoriesOpen)}
        >
          <LayoutGrid className="size-[21px]" />
          Categories
        </button>
        <button onClick={openMobileMenu} className={tabClass(false)}>
          <Search className="size-[21px]" />
          Search
        </button>
        <button onClick={openCart} className={cn(tabClass(false), "relative")}>
          <span className="relative">
            <ShoppingCart className="size-[21px]" />
            {cartCount > 0 && (
              <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gradient-to-r from-orange-500 to-orange-400 px-1 text-[10px] font-bold text-white">
                {cartCount}
              </span>
            )}
          </span>
          Cart
        </button>
        {isStaff ? (
          <Link to={adminLandingPath(profile?.role)} className={tabClass(false)}>
            <ShieldCheck className="size-[21px]" />
            Admin
          </Link>
        ) : (
          <Link to="/account" className={tabClass(location.pathname.startsWith("/account"))}>
            <User className="size-[21px]" />
            Account
          </Link>
        )}
      </nav>
    </>
  )
}
