import { OpeningShopLoader } from "@/components/opening-shop-loader";

/**
 * Route + storefront opening screen.
 *
 * One gesture: the shop door swings open and its light spills onto the
 * pavement. The scene is CSS in `globals.css` (`.kiosk-shop-*`). It waits
 * ~120ms before it appears, so a route that resolves quickly never flashes it.
 * Reduced motion holds the open door still.
 *
 * A paying shop can turn the screen off, or paint its own name on the sign,
 * from Business settings. The public flags already hide that choice from a
 * shop that has not paid, so visitors keep the Kiosk sign.
 */
export default function Loading() {
  return <OpeningShopLoader />;
}
