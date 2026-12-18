// Site footer. Swappable section (see README: GetLayers).
import Link from "next/link";
import { LogoMark } from "../Logo";
import { SHOP_CITY, SHOP_NAME } from "@/lib/config";
import { accountHref } from "@/lib/routes";

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-line bg-ivory">
      <div className="container-page grid gap-10 py-12 sm:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2.5">
            <LogoMark />
            <span className="font-display text-xl font-semibold text-cocoa">{SHOP_NAME}</span>
          </div>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-cocoa-soft">
            A small home bakery in {SHOP_CITY}. Every cake is baked to order, so please order ahead: most cakes need 24 to 48 hours.
          </p>
        </div>
        <nav aria-label="Shop">
          <h2 className="text-sm font-semibold text-cocoa">Shop</h2>
          <ul className="mt-3 space-y-2 text-sm text-cocoa-soft">
            <li><Link className="hover:text-cocoa" href="/#menu">All cakes</Link></li>
            <li><Link className="hover:text-cocoa" href="/cart/">Your cart</Link></li>
            <li><Link className="hover:text-cocoa" href={accountHref()}>My orders</Link></li>
          </ul>
        </nav>
        <div>
          <h2 className="text-sm font-semibold text-cocoa">Delivery</h2>
          <ul className="mt-3 space-y-2 text-sm text-cocoa-soft">
            <li>Across {SHOP_CITY}, in two-hour slots</li>
            <li>Payments by Cashfree: UPI, cards, net banking</li>
            <li>Ingredients and allergens listed on every cake</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line">
        <p className="container-page py-5 text-xs text-cocoa-soft">
          © {new Date().getFullYear()} {SHOP_NAME}. Made with butter and care.
        </p>
      </div>
    </footer>
  );
}
