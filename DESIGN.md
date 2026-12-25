# Kiosk design system

**World:** the quiet Kenyan counter. Daylight, paper, ink, and one deep green
ledger line. Premium comes from space, restraint, and exact details, not from
ornament.

**Surfaces**

- **Persuade** (platform landing, signup, marketing): editorial serif display,
  generous white space, one decisive image, a single forest action.
- **Operate** (dashboard, cashier, inventory): the same palette and type
  families, but density and scanability lead. Page titles may use the display
  serif; tables, controls, and labels stay in the body sans.

## Palette

| Role | Token | Value |
|---|---|---|
| Ground | `--kiosk-bg` | `#F4F1EA` warm ivory |
| Raised | `--kiosk-elevated` | `#FCFAF5` |
| Panel | `--kiosk-panel` | `#EFEBE2` |
| Ink | `--kiosk-text` | `#121A16` |
| Muted ink | `--kiosk-text-muted` | `#556159` |
| Faint ink | `--kiosk-text-faint` | `#626D66` |
| Accent | `--kiosk-gold` | `#1D4B3B` deep forest |
| Accent hover | `--kiosk-gold-hover` | `#163B2E` |
| Highlight | `--kiosk-highlight` | `#A55237` terracotta, micro-moments only |
| Rule | `--kiosk-border` | `rgba(18,26,22,0.10)` |

The dark surface uses `#0D1713` ground with `#F2EDE1` ink and a pale sage
accent (`#B9D0C0`). Do not introduce a fourth hue; the green carries actions,
the terracotta carries one accent per view at most.

## Type

- **Body / UI / headings:** TT Norms Pro (`--font-tt-norms`; alias
  `--font-manrope`). Variable Thin→ExtraBlack. 15–17px body, 1.65 line height,
  65–75 character measure. Self-hosted from `app/fonts/tt-norms-pro/` — do not
  put the licensed family under `/public`.
- **Display (editorial only):** Cormorant Garamond (`--font-cormorant`).
  Landing heroes and deliberate page titles. Italic is the emphasis.
- **Condensed (opt-in):** Barlow Condensed (`--font-condensed`) for narrow POS /
  theatre titles that still need the compressed voice.
- **Meta:** Geist Mono (`--font-geist-mono`) for timestamps, labels, receipts,
  and tabular numerals. Never as a decorative "technical" costume.

Prefer TT Norms. Do not introduce Inter, Fraunces, or a script face into new
surfaces.

## Material and shape

- Hairline rules (`1px`, 6–12% ink) do the work that cards usually do.
- Cards only where elevation carries hierarchy. Radius: `2px` for controls and
  surfaces. Pills are reserved for small status chips, never primary buttons.
- Grain: `/public/textures/paper-grain.png` at 4–6% effective opacity on the
  landing ground. Do not use `feTurbulence` or line-grid overlays as texture.
- Shadows are tinted and wide, never a hard offset.

## Motion

- Interactions 180–280ms, `cubic-bezier(0.22, 1, 0.36, 1)`. Entrances may run
  to 600ms, once.
- Content is visible by default. Scroll reveals may translate, never hide the
  page behind `opacity: 0`.
- Respect `prefers-reduced-motion`. No infinite decorative loops.

## Composition rules

- No eyebrow/kicker above a heading. The heading carries its own weight.
- No section numbers unless the sequence itself is information.
- No split-header pattern (big left headline, small explanatory paragraph at
  right) as a default.
- Landing sections use at least four different layout families.
- One action label per intent: `Start free` everywhere for signup, not
  "Get started" / "Start selling" variants.
- Copy is specific and calm. No exclamation marks. Prefer a concrete noun over
  an adjective.

## Operator shell

The dashboard keeps the same materials but changes the density:

- Header fascia: `--op-bg` ivory, hairline bottom rule, forest logo stamp.
  Page title in Cormorant, 1.4–1.7rem; the branch/place line is TT Norms 10.5px
  sentence case, muted. No "Aisle" eyebrow.
- Navigation: one line, 44px tall, forest underline on the active tab. Hints
  belong in `title`, not in the visible row.
- Content: `--op-bg` ground, `--op-surface` cards, 2px radius, hairline rules.
  No shadows; no filled warning cards. Attention uses terracotta iconography
  and a hairline row.
- Primary action: one forest button per view. Secondary actions are text or
  hairline outlines.
- Hub data: flat two-column action lists, three-column work strip, hairline
  open-work rows. Keep table density where the task needs it.
- Plan-fit and billing notices: muted terracotta strip, never a full-bleed
  orange sale banner.

## Remaining surfaces

This pass covers the landing page, signup/onboarding modal, and the business
shell/hub. The auth pages, products, inventory, sales, customers, settings, and
storefront still need the same treatment surface by surface.

## Round 2 coverage

- `AppShell` and the dashboard main now inherit Manrope/Cormorant and the
  ivory/forest operator variables. Oxanium is no longer the operator voice.
- Business hub, products, stock, sales, settings, users, customers, analytics,
  inbox, expenses, tax, branches, credits, order, and support pages all share
  the same shell, page-header, surface, and input tokens. No horizontal
  overflow at 1440 or 390; console clean on the checked routes.
- Auth split shell uses the local counter photograph, ivory paper, forest CTA,
  and a 700-class reading measure. The new-business path is a quiet hairline
  row, not a highlighted card.
- Legal notices use the landing world: Cormorant headings, Manrope body, 700px
  measure, paper grain.
- Tenant storefronts intentionally keep their own theme and palette. Do not
  apply the platform chrome over a shop's chosen storefront identity.
- Still open: super-admin console, a few dense page-specific surfaces (order
  pad, inbox threads), and the storefront templates where the tenant has not
  chosen a theme.

## Round 3 coverage

- Super-admin console now uses `OPERATOR_SURFACE_STYLE` and a local
  `sa-console` token set: ivory ground, forest primary, paper sidebar, 2px
  controls. The Oxanium dependency is gone from the console shell.
- Super-admin sign-in is wrapped in the auth-shell tokens so the primary
  button is forest, the card is paper, and the heading is Cormorant.
- The overview is a three-column workspace. A **Work** menu on the left
  (Needs you, Till book, Sold, Moving, Shops) switches the centre board, which
  is itself columns. A **Go** menu on the right keeps live counts and the
  doors off the page (tenants, campaigns, support, adoptions, catalog, logs).
  Old hashes still select the matching board.
- Public marketplace uses the same paper/forest skin: serif marketplace
  heading, 2px product cards, forest selected states, muted platform logo.
- Tenant storefronts remain tenant-themed. Their colours, banners, and
  template belong to the shop; do not replace them with platform chrome.

## Still open for round 4

- A few dense super-admin theatres still use the shared floating-card
  composition; they are themed but need per-surface composition review.
- Tenant storefront templates where a shop has not chosen a theme; this should
  be an opt-in premium template, not an override.
- Order pad, inbox threads, and other deep work surfaces need a final
  component-level pass.

## Round 4 coverage

- Retired the old mint/teal utility classes across every `.tablet-app-root`
  surface (`#e6f4f0`, `#e7f3ee`, `#d9ede7`, `#0f766e`, and related). The order
  pad now reads as paper, forest, and terracotta instead of blue/mint.
- The business hub, products, stock, sales, settings, users, inbox, order, and
  support routes were rechecked after the utility cleanup; no overflow or
  console errors at 1440.
- Order pad: supplier roster, product cards, stepper, order slip, and disabled
  actions now use the operator palette.
- Tenant storefronts remain merchant-themed. The platform marketplace is the
  premium public storefront surface; a premium tenant storefront should be an
  opt-in template.

## Final verification

A 19-route verification pass (public, tenant, and super-admin) completed with
zero horizontal-overflow or console/API-error failures:

- Public: `/`, `/marketplace`, `/privacy`, `/login/staff`, `/signup`
- Tenant: `/business`, `/products`, `/inventory/stock`, `/sales`,
  `/business/settings`, `/users`, `/customers`, `/analytics`, `/inbox`,
  `/order`, `/support`
- Super-admin: `/super-admin`, `/super-admin/businesses`,
  `/super-admin/platform/subscription`

`tsc --noEmit` exits 0. ESLint has no errors on the changed files. The tenant
storefront remains merchant-themed (`data-store-theme-id="mart"` in the QA
shop, `--storefront-brand` still the merchant's blue); the platform
marketplace is the premium public storefront surface.

## Brand moments

- **404** (`app/not-found.tsx`): “This shelf is empty.” on the landing paper,
  with Back to the shop, Browse the marketplace, and Get help. The footer
  clears the mobile support launcher.
- **Loading** (`app/loading.tsx`): the shop opening, drawn in Kiosk forest on
  paper. A lit fascia carries the Kiosk mark above a striped awning; the door
  eases open, the interior warms, and light pools at the threshold — then the
  frame holds still. One gesture, one label, one hairline: the line under
  “Opening the shop” is the only continuous motion and stays indeterminate
  because a loader cannot know the distance left. All of it is CSS in
  `.kiosk-shop-*`; reduced motion holds the open door on a still frame.
- **Forbidden** (`app/forbidden.tsx`): “This door is locked.” in the same
  editorial frame, with a sign-in action and a way back to the shop.
- **Global error** (`app/global-error.tsx`): self-contained ivory/forest serif
  fallback that still works if the stylesheet fails.
- **OG card** (`app/opengraph-image.tsx`): ivory ground, Cormorant wordmark,
  Manrope description, terracotta kicker, bundled TTF fonts for reliable
  rendering.
- **PWA manifest**: forest theme colour and ivory background instead of the
  old green/white.
- **Motion/accessibility**: one forest keyboard focus treatment, warm
  selection colour, and a global `prefers-reduced-motion` guard.

## Kiosk Premium storefront preset (opt-in)

The premium storefront is a **personality preset**, not a platform override.
It lives in Business → Design → “Start from a mood” as **Kiosk Premium**:

- surface `#F4F1EA`
- sharp edges, solid buttons, cozy density
- new **Kiosk Editorial** font pairing: Cormorant display + Manrope body
  (`kiosk` pairing, mapped to the bundled storefront faces)
- the merchant’s logo, primary colour, copy, products, and chosen theme remain

Selecting it changes only the design draft; nothing is saved until the
merchant presses **Save design**. Verified in the running design studio and
with the “Preview my shop” draft URL.

## Drawers and sheets

- Shared `FormDrawer` and `Dialog` now carry a `premium-portal` token scope
  because Radix portals render outside `.tablet-app-root`.
- Header: ivory paper, hairline rule, Cormorant title, Manrope description,
  square 2px close control. No gradient orbs, no 5px brand rail.
- Panel: paper surface, 2px edges, soft one-direction shadow, 200ms slide.
- Phone bottom sheets: 2px top corners, grabber, full-width forest primary.
- Footer: paper, hairline top, one forest action; secondary actions stay
  quiet.
- `FormDrawerFields`, product creation, supplier guide, catalogue add/edit,
  filter sheets, super-admin panels, floor tape, and till gallery all inherit
  the same tokens.
- Tenant storefront dialogs use the same paper chrome; the merchant's page
  identity remains outside the portal.

## App menu and navigation sheets

- The mobile “More” menu now uses the forest operator accent even when the
  tenant brand is blue; the tenant logo remains next to the user’s initial.
- “Jump to” is a 3-column hairline grid with surface fillers for incomplete
  rows, so no dark empty cell remains.
- The super-admin mobile navigation uses the paper sidebar, forest active
  state, and the same close control.
- Storefront slide-overs (cart/checkout) stay on the merchant’s storefront
  tokens; they are shop UI, not platform chrome.

## More drawers

- Stock tools sheet: uniform paper tiles, hairline borders, forest icons,
  Cormorant “Inventory tools” title; the pastel six-tone palette is gone.
- Cashier draft-conflict and POS session/till-lock modals: paper panel, 2px
  edges, Cormorant titles, forest actions.
- Onboarding catalogue, cashier quantity popover, and Kiosk Guide panel carry
  the same portal and paper tokens.
- Supplier-portal mobile navigation uses the paper sheet and Cormorant
  wordmark.

## Drawer coverage close-out

- Shared `FormDrawer` and `Dialog` cover the form drawers, filters, product
  creation, catalogue, suppliers, super-admin, credits, and campaign panels.
- Custom operator overlays covered: stock tools, cashier draft/conflict and
  POS lock/session panels, onboarding catalogue, quantity popover, Kiosk
  Guide, payroll payslip, grocery invoice/cart, floor tape, till gallery,
  More menu, and super-admin navigation.
- Storefront slide-over chrome uses the merchant’s own palette; only its
  shape and motion were tightened. Merchant checkout sheets keep their
  storefront identity.
- Verified open/close behaviour and no console errors on supplier, product,
  stock tools, and More drawer paths. `tsc --noEmit` exits 0; ESLint has no
  errors on the touched drawer files (remaining warnings are pre-existing
  hook dependency warnings).

## Desktop app

- `DesktopBootShell` now uses the `premium-portal` paper scope: ivory ground
  with a faint forest/terracotta wash, Cormorant title, Manrope message, and
  forest loading dots. The old green radial gradient is gone. While the desktop
  root redirect probes the local backend it passes progress and elapsed time,
  so that handoff draws the same thick forest meter and ticking counter as the
  splash; the wizard keeps the quiet dots and its own photo-count bar.
- **The offline splash is the shop opening, not a spinner.** The Tauri window
  opens on `desktop/dist/index.html` while MariaDB and the JVM boot. It is the
  paper/forest world (Cormorant “Opening the shop”, Manrope stage line, Geist
  Mono clock): a 64px deep-forest meter with tick marks, a live stage chip, the
  Back room → Shelves → Counter stepper, a large elapsed `m:ss` counter, a
  terracotta activity dot, and one serif note that changes as the wait grows.
  The Rust shell streams real stages (`backroom`, `database`, `shelves`,
  `counter`, `ready`) into the already-open page without reloading it; the page
  creeps the meter asymptotically between stages and falls back to a time-based
  timeline for an older shell. A short completion beat precedes navigation.
  Restart and error states keep their own copy; the error card is paper with a
  forest Quit button. Reduced motion drops the activity ping, keeps the meter and
  second counter.
- The first-run `DesktopSetupWizard` uses paper cards, 2px edges, forest
  inputs and buttons, forest tabs, and a Cormorant step title. No `#1f7a3a`
  green remains.
- **A fresh shop picks its format in the wizard**, beside the business name:
  a plain select (mini mart, mixed shop, butcher, pharmacy/chemist, …) with
  one muted line saying what that format changes. A chemist therefore lands
  on the dispensary till and the counter book without hunting through
  Settings. The walkthrough still opens afterwards, seeded with that format,
  so the pharmacy counters and sections are planted; a shop that dismisses it
  keeps the format it chose.
- **The Pharmacy workspace runs on desktop for a local-only shop** (ADR 0082):
  the same `/pharmacy` pages, in the same operator shell, with the Pharmacy
  lead sections in the rail and the Pharmacy tab in place of Stock. The rows
  it writes stay on this PC; a shop with medicines still cannot connect to the
  cloud, so nothing is half-synced. The clinic stays off on desktop.
- Main dashboard drawers on desktop inherit the same `FormDrawer`, `Dialog`,
  and `premium-portal` changes as cloud.
- Desktop setup was previewed at 1440 through a temporary harness (removed
  after verification); choose and find-shop steps render with no console
  errors.

## Procurement, catalogue, stock, grocery

- Order, Receive, Records, and Suppliers now sit in a `premium-procurement`
  scope: forest tokens, ivory ground, 2px surfaces, hairline rules, serif
  supplier and empty-state headings.
- Order slip empty state: “Nothing on the slip.” with a 20ch body measure.
- Receive: “No open orders yet.” and “Select an order.” in Cormorant, with a
  forest primary action.
- Records: paper empty state, serif “No today receipts”, forest Walk-in supply.
- Suppliers: serif “Select a supplier”, quiet paper directory, forest actions,
  no dashed empty card.
- Products: shell title corrected to **Products**; the shelf-zone notice is now
  a quiet paper strip with text actions; the detail placeholder is a serif
  “Select a product”.
- Stock levels: restrained filter palette; terracotta only for genuine
  out/low status; paper table and hairlines.
- Grocery: paper chrome, forest accents, serif “Current Sale” and
  “Nothing in this sale.” empty state.
- Verified all seven routes at 1440 with no overflow or console errors;
  supplier selection, stock filtering, and order supplier switching work.

## Cashier / POS

- `premium-cashier` gives the whole till (shelf and ledger templates) forest
  actions, ivory paper, 2px edges, and Manrope/Cormorant hierarchy.
- Templates: Shelf (tile grid + cart rail), Ledger (spreadsheet + keypad), and
  Tables (the same shelf with the open sales as a thin column of bar tables down
  the left, and the default template for bar, wines-and-spirits and restaurant
  shops). The column is ~11.75rem: a 28px picture (or the name in Cormorant), the
  table's name on one line and its amount with ×qty under it, and the active row
  filled in the counter's colour with a pointed right edge — the tab shape of a
  bar's counter strip. It lists the shop's own floor tables; a bill not at a
  table (a customer at the bar) sits under them as a Tab, and until the floor has
  a table every open tab is drawn as one, so the column always reads as the room.
  Rows carry M-Pesa state and a stale cue; an owner with
  `restaurant.menu.manage` or `restaurant.orders.write` edits a table from the
  row's pencil and adds a floor table from the column's foot. The column sits
  beside the shelf from `xl`; below it a compact **Tables** bar (with the
  pending/invoice tools beside it) opens the same column as a bottom sheet, so a
  phone or an iPad still works the room. A bar-and-not-restaurant tenant reads
  **Bar** in the sidebar, Tables for its floor, and loses the menu pages once
  products are on: its list is the product list. Cart empty state is serif;
  totals and keypad stay dense. Shelf and Ledger were verified before the Tables
  template was added; Tables is not yet reviewed in a browser.
- Cashier dialogs are auto-tagged `cashier-premium-modal` from the route so
  legacy cashier tools inherit paper chrome without per-component edits.
- Shift open/close modal: paper header, Cormorant title, forest denomination
  bar, forest primary action, 2px edges.
- Suppliers/receive-till modal, till settings, add-product, checkout/payment
  sheet, and mobile cart drawer are covered.
- Verified shelf/ledger, shift modal, suppliers modal, add-product, checkout,
  till settings, mobile cart; no console errors or overflow.
- A local QA till and test shift were registered/opened to reach the till.

## Stock manager portal

- The stock manager now gets the grouped desktop rail (Stock / Buying /
  Store / Sales / Setup) instead of a flat 13-icon strip; labels are readable
  and the legacy "Full count" duplicate is removed from the rail.
- The plan-fit upsell is hidden for stock managers; it is an owner decision,
  not a floor task.
- Mobile tabs are now **Count / Stock / Order / Receive / More**, so the two
  counting destinations no longer collide.
- Count in batches is a desktop two-column layout: plan or cycle on paper,
  with "The counting loop" and quick links in a side rail. Mobile keeps one
  column and drops the duplicate page title.
- Batch count is a 4xl paper floor (not a 32rem phone column), with sticky
  batch header, search, filters, shelf groups and Finish batch.
- Daily audit has a paper empty state and compact controls; noisy "no manifest"
  toasts are suppressed in favour of the inline empty copy.
- Restock review has a paper filter card and serif empty state; the hand-rolled
  dashboard hero was replaced with the Cormorant page header.
- Full-count banner now uses 2px edges, paper and forest instead of rounded
  pills.

## Zetu storefront theme (fashion marketplace)

`themeId: zetu` — a new opt-in storefront personality modelled on
shopzetu.com. It is a tenant theme, not platform chrome; the merchant's name,
logo, catalogue and copy still drive the page.

- **Palette:** ink `#0E0B0C`, acid lime `#D4EF1C` (deep `#B6D613`, pale tint
  `#F7FAD6`), warm paper `#F7F5F2`, product well `#EFEEEA`, hairline
  `#E7E2DC`, signal red `#C20000` for genuine markdowns only.
- **Type:** self-hosted Archivo (variable, 100–900) for display, Plus Jakarta
  Sans for body, Playfair Display italic for the one editorial aside. Files
  live in `app/fonts/zetu/`, loaded by `app/fonts/zetu.ts`.
- **Surfaces:** announcement bar (black), white masthead with pill search,
  uppercase category nav with a lime pill, dark hero with a lime offer line,
  four deal tiles, lime-tinted product rail, serif promise band, dark
  editorial band, black "Just landed" panel, numbered trending wall, category
  wall, pale-lime sign-up band, black footer. Section headings carry their own
  weight — no decorative kicker or eyebrow above them.
- **Type scale:** display `clamp(2.5rem, 9.4cqi, 5.6rem)` in the hero, tracking
  never below `-0.04em`; body copy 12–15px; prices 14.5px; secondary ink
  `#776E67` for AA contrast on paper.
- **PDP:** breadcrumb, vertical thumbs + grey hero canvas on desktop, a
  full-width swipe/dot gallery on phones, discount chip, price/compare/save,
  option pills, qty + lime Add to cart + black Buy it now, three trust tiles,
  native `<details>` accordion, a server-fetched "more from the shop" wall,
  and a fixed mobile Add to bag bar (the shop chat lifts above it).
- **Collection:** sticky desktop filter rail (search, categories, sort,
  sale-only, price bands) and a 2/3/4-column card grid; mobile gets the same
  search and filter state as wrapping chips.
- **Portals:** cart, checkout, sign-in and WhatsApp sheets carry a copy of the
  palette so they still paint correctly when rendered outside the theme root.
  The empty bag has its own Zetu state rather than the generic cart copy.
- **Truthful urgency:** sale flags, sale language, and the countdown only
  appear when the merchant sets them (`saleLabel`, `saleEnds`); the theme never
  invents a deadline or a sale.
- **Options:** acid accent colour, paper tone, sale-badge colour, optional
  sale flag and end date; defaults are no-ops so the theme's own palette wins.
- **Verification:** `next dev` themes gallery at
  `/dev/themes-gallery?theme=zetu&desktop=1` and `?theme=zetu`; PDP, collection,
  empty-cart and checkout chrome were checked at desktop and phone widths.
  `tsc --noEmit` exits 0, `next build --webpack` exits 0, and the storefront
  theme tests (including the unique try-on layout invariant) pass.

## Suppliers workspace round

The `/suppliers` three-pane workspace (directory · profile · linked
products), brought in line with the operator shell and the Records header
family.

- **Header:** Cormorant "Suppliers" title now shows from `sm` up (it was
  hidden below `2xl`), with the scope line and a true supplier count under
  it. Quick links trimmed to Spend · Compare · Guide — Products and
  Categories belong to the main nav. One forest action (`New supplier`),
  hairline card, no drop shadow.
- **Directory rows:** the Status and Actions columns are gone. Status is a
  dot (forest/grey/terracotta) plus a word only when it is not "active";
  wallet credit shows as a small forest chip when there is some; the code
  sits right-aligned and muted. Edit/delete appear on hover on pointer
  devices only (`pointer-fine:`) — on touch they live on the profile pane
  and in the Supplier details drawer footer. Rows are flat hairline rows;
  the selected row carries a 2px forest inset bar, no zebra, no per-row
  rings.
- **Empty pane:** one serif heading, one sentence, one action, and the `/`
  search hint. The New supply / Search directory / Receive till buttons
  duplicated the page header and are gone.
- **Profile pane:** Purchases summary is a 2×2 stat grid instead of a
  label/value table; an open balance reads in terracotta `#8f3f2f`, not in
  the action green. A quiet delete control joins the profile header.
- **Linked products pane:** one header instead of two — the "Catalog /
  Linked products" panel strip only renders for the invoice back state; the
  section header now says "Linked products" with the count and Browse.
- **Verification:** `tsc --noEmit` exits 0 and ESLint is clean on the
  changed files; not yet eyeballed in `next dev` — check the directory at
  `lg`/`xl` and the drawer delete on a phone width when next in there.

## Restaurant counter and sidebar

- **Counter** (`/restaurant/counter`) reads as three things from the kitchen's world: the **pass** (a rail of
  numbered order tickets across the top; a ready one takes the terracotta, the view's single accent), the **board**
  (the menu as paper tiles under underlined headings, a tile showing how many of it are on the order), and the
  **docket** (the order written on the torn-edge slip the setup flow uses, with dotted leaders and a mono total).
  Payment sits under the docket on the ground, not on the paper. The paid screen is the same slip with the order
  number at display size and the terracotta "Paid" stamp, the view's one authored moment.
- Cash offers the exact amount and the next round figures as tiles; change is shown as soon as an amount is in.
- On a phone the docket follows the board and a forest bar with the running total stays in thumb reach.
- **Sidebar for a food-only shop** (`lib/food-nav.ts`): Restaurant comes second, split into "Service" (Floor,
  Counter, Kitchen) and "Your menu" (Menu, Ingredients, Menu sales). Products, the store-room register and
  goods-on-credit sections are left out, as are shelf prices, discounts, airtime, the product quick sale and the
  shopping app. Buying and Stock stay: a kitchen buys and counts. The header's Sell becomes Counter.

### Restaurant pages as sheets of columns

The counter, kitchen, floor and Menu sales pages follow the menu page: one paper sheet per page, divided into
ruled columns, each headed by an italic Cormorant title over a short forest rule, with a mono count at the right.
The column on the right, where the thing being worked on sits, takes the panel tone. Columns read left to right in
the order the work happens; on a phone they stack in that order.

- **Counter:** On the pass (orders being made, ready first) · The board (the menu) · This order (the docket and
  payment). Under 1280 wide the pass lies down as a rail across the top.
- **Kitchen:** Stop making (cancelled tickets, only when there are some; the one place red is used) · To make
  (nothing ready yet) · Part ready (some plates out). Oldest on top in each lane.
- **Floor:** The room (tables by area under a tally of seated, needing someone, booked and free) · Off the floor
  (takeaway, delivery and bookings, and where a new one is started). A table waiting on staff says so in terracotta.
- **Menu sales:** What sold (the table) · Takings, What people chose, Kitchen time (the summary).
- Menu tiles fill the column they sit in (`repeat(auto-fill, minmax(8.75rem, 1fr))`) instead of a fixed count.

### Restaurant web page and pictures

- The restaurant's public home (`ShopRestaurantLanding`) is a printed menu, not a shop shelf: serif italic title,
  double-ruled headings, dishes with dotted leaders and mono prices. A heading with four or more dishes splits
  into two columns; a shorter one stays a single column under the title. It takes the storefront theme's colours
  and corners where a theme is present and falls back to paper, ink and 2px corners.
- Staff is a nav link, the same size as Menu and Find us, labeled Staff. That door signs in staff, buyers and
  the rest of the shop. It does not live in the footer.
- No stock photography. The top of the page uses the restaurant's own photograph, else its best dish picture with
  the dish and price as caption, else a slip of real dishes and prices.
- Pictures are optional everywhere. A list where some rows have pictures and some do not is fine in reading
  layouts (menu, price list); on the till's tile board every tile gets a picture panel once any dish has one,
  with the dish's initial standing in, so tiles keep one height.

### Printed menu

- A printed menu is paper, not screen: black ink on white, one accent ink the owner picks, no tinted panels that
  a cheap printer turns grey. Type is the app's own (Cormorant, TT Norms, Geist Mono), sized in `em` from the
  sheet so A5 is the same design drawn smaller.
- Anything to be printed at a size other than the 80 mm receipt is drawn in its own frame document
  (`restaurant/menu/print/_components/paper-frame.tsx`); the global print rules would otherwise hide it.

### Restaurant till (the cashier page of a food shop)

- One screen, no dashboard around it: a dark ticket rail with a scalloped lower edge, then the counter's sheet
  filling the rest. The rail is dark in both lights so the sheet below is what changes.
- Colours come only from the `.food-till` variables in `globals.css`; a new part of the counter must read
  `--op-*`, `--order-ink`, `--pos-primary`, `--pos-on-primary` and `--kiosk-highlight`, never a fixed hex, or it
  will not follow the lights.
- Paper stays paper: anything that stands for a slip of paper carries `food-paper` and keeps dark ink on cream at
  night. Night's pressed ink is bright, so its lettering is dark.
- Each house has one ink of its own (forest, brass, coffee, chilli). Do not add a second accent per house.


### Pharmacy at the till (the cashier page of a chemist)

Viewed in the preview harness with sample data: search rows, the cart rail,
the ledger's match list and sheet, the patient strip, the hub notice, the
quick-form question and the super-admin Medicines panel. The tile shelf and
the counter ticket carry the same line and were not viewed. Not yet seen in
the running app.

- The cashier page is the same page. A pharmacy adds **one line** under a
  product name, never a badge, card or new column. It reads in the order a
  cashier checks: may I sell it, is it the right drug, is it in date.
  "Prescription only · Amoxicillin 500 mg capsule · Expires Mar 2027".
- Weight follows what needs noticing. Prescription only is forest and
  semibold. Over the counter is the ordinary case: muted, regular weight.
  A short-dated expiry, or no dated stock at the branch, is amber semibold.
- A medicine that cannot be sold shows **only the reason**, in the till's
  red ("No class set yet. Cannot be sold."), and has no Add. The row is not
  faded and its expiry is dropped: the reason is the one thing to read.
- In the cart the drug is already chosen, so the line changes job: the class
  appears only when payment will need the pharmacist, on its own line, and
  the next line names the lot and expiry. Phrases never break mid-way
  ("Expires Mar 2027" wraps whole).
- The cart opens with the patient when there is a medicine in it: "Add the
  patient" by phone number, then name and number at 13px, any allergy note
  in red with `role="alert"`, and one muted sentence saying what payment will
  ask for. 12px, a step up from the 11px line text. Nothing appears for a
  sale with no medicine.
- Expiry is shown by month. Packs are dated by month and the day adds noise.
- Till colours are the till's own (forest, amber, red as used for stock and
  below-cost), not the operator shell's terracotta.

- **The counter itself, the Pharmacy cashier theme.** A chemist's till says **Dispensary**, not "Sell":
  a forest pill stamp beside the title, the branch line "Front shop and
  prescriptions at …", and one hairline strip under it with the prescription
  and over-the-counter counts, the patient (or "No patient yet") and whether
  payment will need the pharmacist. The strip is a status line, not a card.
- **Quick picks are a medicine cabinet.** They are the shop's own therapeutic
  categories, matched by name (Pain & fever, Antibiotics, Antimalarials, …),
  and sit above the shelf as paper-labeled drawers with a small therapeutic
  icon and drawer number, never a second navigation. The cabinet is its own
  band below the search row, not a sibling sharing that flex row; the search
  row is what sticks. Once a drawer is selected
  the cabinet stays above the results: the open drawer is pulled forward in
  forest, its number becomes a tick, the header names it ("Antibiotics ·
  drawer 02 / 08 · pick another drawer to switch"), and "All drawers" clears
  the filter. Tapping it again closes the drawer; tapping another switches.
  Drawer numbers double as keys: 1–8 open a drawer and Esc closes the open
  one, unless a field, menu or dialog has the keys. Typing a search hides the
  cabinet. The remaining shelf is "All drawers · By what it treats", and
  pharmacy copy says drawer rather than aisle throughout.
  Its empty placeholders are a pale paper tile with a pill instead of a
  parcel, and a gated medicine carries a small forest **Rx** corner. "Fast
  movers" replaces "best sellers".
- **The counter ticket.** At desk width the hairline status strip becomes a
  dark forest "Counter ticket": an Rx stamp, the date, what is on the ticket
  (Rx and OTC counts), the patient and any allergy, what payment will ask for,
  and the Counter book, with a perforated lower edge. On compact and phone
  widths the light hairline strip stays so height is not spent.
- **Empty tile art.** A medicine with no photo uses the starter shelf's
  authored bottle; front-shop stock uses its carton, not a generic parcel.
  Counter category tiles carry the same glyph language as the medicine
  cabinet (thermometer, shield-plus, bug, wind, flower, bowl, sun, bandage).
  Other formats keep their existing placeholders.
- **Compact on the till.** The fullscreen till and a short viewport use the
  compact ticket and cabinet: a smaller Rx stamp, title, count, and 48px
  drawers, with the shortcut hint folded into the cabinet header. The same
  state, controls, counts, and wording remain; the shelf simply starts higher.
- **Sort a drawer finer.** An open drawer carries a quiet "Sort further" rail
  with What it treats, Form, and Class. What it treats reads the recorded
  active ingredient to split the shelf into therapeutic families (Antibiotics
  → Penicillins, Cephalosporins, Macrolides…; Gastro → PPIs, Antiemetics…),
  using the pharmacy tree's own sub-level names. Form groups tablets,
  capsules, liquids and so on from the dosage form; Class uses the dispensing
  class. Only lenses that really split the loaded shelf appear, each option
  carries its count, the active one is forest, and All clears. The heading
  shows "1 of 7 results"; the open drawer and cabinet above stay put. A
  generic that is not recorded stays "Not grouped" rather than guessed.
- In the cart the heading is "Dispensary sale", the patient strip is the
  same one described above, and the pay button says **Dispense** when a
  prescription line is in the cart ("Dispense & pay" on the phone sheet).
  Front-shop-only sales keep the ordinary labels.
- **The Counter book** is the till's small back office, opened from the
  dispensary strip: People (find or add a patient and put them on the open
  sale), Refills (refills due and balances owed, each able to add the medicine
  or the person), and Bookings (today's clinic appointments when the shop also
  runs a clinic). Adding a person creates the profile and attaches them to the
  cart; a person may be attached before the first medicine is added, and is
  forgotten only when a cart that held medicines is cleared or finished.
  A chemist that has not added the clinic format is not shown an empty
  Bookings tab: at the foot of Refills one quiet line says an appointment
  book needs the clinic format, with a link to Business formats.
- **Onboarding plants the counters.** A new pharmacy gets the 35 therapeutic
  counters at setup, not after someone remembers the Categories quick-pick.
  The sub-levels stay one tap away in Categories; setup does not fire 180
  creates at a chemist on a slow line.
- Only a pharmacy sees any of this. The same components render the grocery,
  butchery, food and service tills unchanged.

- **Outside the till.** The side menu's Pharmacy section lists the page's
  sections under the same names as the page's tabs (grouped Stock, Dispensing,
  Records). The new-product form gains one checkbox, "This is a medicine";
  ticked, it shows generic name, strength, form and "How it is sold" in the
  form's own field style, and one muted sentence says stock is received, not
  typed in. A product page shows a Medicine block as a label, one line of
  state (terracotta only when it cannot be sold) and one outlined action.

- **The health catalogue and till.** A pharmacy's Products page reads as the
  dispensary's own list: it is headed "Medicines", carries a slim Dispensary
  band with the real class counts and a link to Pharmacy, and gives each
  medicine one quiet line under its name
  ("Prescription only · Amoxicillin · 500 mg · Capsule"). A clinic-only
  business gets the same care theme as "Clinic stock" with a link to Clinic.
  Other formats keep the ordinary Products page unchanged. In the till the
  care paper is a cooler sage; a clinic-only till says "Clinic desk" with a
  stethoscope sign in place of the chemists' pill stamp. Dispensary-only
  behaviour still follows the pharmacy format.

## Catalogue: unpacking a big starter pack

Still frames viewed in the preview harness at three points of a load. The
motion itself, and the page with a real 5,000-product pack, were not seen.

- A pack now arrives in slices (100 first, then 500 at a time) and only a
  screenful of rows is drawn; more are drawn on scroll. The first products
  can be chosen within seconds.
- While it arrives, a panel above the list shows a count that climbs, a
  shelf of twenty bays that fill as each twentieth lands, the quarter marks,
  what is being fetched next, and the time left at the measured pace. No
  time is quoted from the small first slice. Review stays shut until the
  last slice lands, and the panel says so.
- Onboarding ticks each slice as it lands. The aisles appear as buttons to
  keep or skip a whole aisle in one tap; a running tally shows what is
  ticked and what is left out.
- **A pharmacist's pack is filed by what it treats.** When the catalog category
  has no tenant match, a chemist's rows fall back to the therapeutic class
  named by the product's generic ("ABRICET-10 (CETIRIZINE)" → Allergy), then
  to a brand map built from the pack's own "BRAND (GENERIC)" rows plus a
  curated set of well-known chemist brands (Augmentin, Candid, Durex, …).
  A brand the map does not know, and a name with no recognisable generic, stay
  unclassified rather than being guessed. The row picker, the review preview,
  the saved import, the fast "Import all" path and the first-run pack drawer
  all read the same suggestion, and the toolbar offers "Set category for N…"
  to file a whole selection at once.
- **A pharmacy import does not refill the coarse buckets.** The catalog's
  `Pharmaceuticals` / `Vital Therapeutics` / `Medical Supplies` categories are
  not counter classes, so a chemist's unmatched rows stay uncategorized for the
  suggestion and the bulk setter. The review dialog's "Create missing
  categories" still turns that creation back on deliberately.
- Motion: onboarding is a first-time moment, so it has the delight budget.
  Boxes drop onto the shelf (260ms, 50ms stagger), the bay in progress
  breathes at a constant pace, the sentence settles in when it changes,
  the "All unpacked" stamp lands slightly turned. Transform and opacity
  only, `cubic-bezier(0.23, 1, 0.32, 1)`, CSS animations so they hold up
  while rows render. Aisle buttons press to 0.97. Reduced motion keeps the
  fades and drops the travel and the loop.

## Pharmacy workspace

Every section and the till's dispensing dialog were viewed at 1440 wide in a
preview harness with sample data (stand-in font for TT Norms; real Cormorant
and Geist Mono), except Recall and an opened patient profile. Not yet viewed
inside the running app, on a phone, or with a real shop's data.

- `/pharmacy` uses the operator shell kit (`pharmacy-ui.tsx` plus the SMS Hub
  `Panel`, `Chip`, `EmptyState`): ivory ground, paper panels, 2px edges,
  hairline rules, no shadows, no filled warning cards.
- **Overview answers "what needs me now".** One list, most urgent first: a
  count, a plain sentence, where to fix it. Things that stop a sale come first
  with a terracotta count; the first row carries the view's one forest button,
  the rest are outlines. Good-to-know figures sit below as a quiet strip.
  Set-up shows only the steps still to do, in a side column, and disappears
  when done. No row of equal stat cards.
- Navigation is two rows. First row: six groups, 44px, forest underline on the
  open group, terracotta count where something needs attention. Second row,
  only when a group has more than one section: quiet text tabs, ink and
  semibold when open, no underline.
- An opened dispensing record reads top to bottom: what was dispensed and the
  directions, then who and for whom in four columns, then corrections, then
  one row of actions. Forms (correction, scheme claim) open from that row
  instead of sitting open.
- Forms that are used less than the list they feed (a reaction note) open from
  an "Add" button. A form used every day (a temperature reading) stays open.
- Sections that are forms and short lists (Patients, Follow-ups, Compliance,
  Settings) are held to 1080px so a five-column table is not stretched across
  1400px. Wide tables (log, ordering, register, claims) use the full width.
- Buttons beside fields are the field's height (36px, 44px on phones).
- Timestamps are sans, tabular, muted and never wrap. Mono is kept for
  identifiers: receipt, lot, member number. (Mono timestamps were tried and
  read as costume.)
- Status sits in its own column as a chip, never beside an identifier.
- Dialogs use the shared `Dialog`, so they take the paper chrome.
- **The dispensing dialog asks for the one required thing first**: the
  prescriber. Then the medicines with a line for directions, then the patient.
  Prescription reference and date, part supply and refill date open from one
  text link, so a routine sale is three fields and a PIN.
- A row has one outlined action; its lesser actions (Print, Rejected) are text
  links beside it. A write-off is never the filled button.
- A missing value ("Name not recorded") is muted, never ink.


### Clinic (the Clinic section and a visit)

Viewed in the preview harness with sample data at 1440 and 390 wide: Today, the
visit as one person sees it, the visit as a receptionist sees it, the payment
dialog, Appointments, Services and Settings. Not yet seen in the running app.

- Clinic uses the operator shell, like Pharmacy: paper surface, forest for the one
  action that moves the visit on, serif for the page title and the patient's name.
- **Today is columns of stations.** A card is a queue number, a first name and how
  long, with one muted line under it. It never says what the person came for. The
  number is the largest thing on the card because it is what gets called out.
- Weight follows what needs noticing: a red edge and "See first" for an urgent
  visit; amber minutes once someone has waited 30; the Ready to pay column carries
  forest. Everything else is ink on paper.
- A card the signed-in person can act on has an ink edge and a paper fill; one
  shown only for context is a hairline with no fill. Columns for stations a person
  does not hold are hidden until they ask for "Every station".
- **A visit is two columns**: what was done and the prescription on the left, one
  bill on the right, as on the till. On a phone the bill follows the work.
- An allergy is a red-edged block beside the name, shown only to people working the
  visit clinically or dispensing. It says Kiosk does not check against it.
- A medicine line on the bill carries the same one-line treatment as the till:
  class in forest when a pharmacist is needed, "given here" after it.
- One primary action per state: Done on a service, Put on the bill at the
  dispensary, Take payment on the bill. "Take the fee first" is offered only before
  anything has started.
- Words: patient, clinician, room, visit. Never client, stylist, chair or ticket.

## Batch pulse (supplier run)

Seen in the `/dev/batch-pulse` preview harness at 1440, 1366, 768 and 390:
sign-in, slow-load theatre, board, detail sheet, search, refresh and the
mobile sticky supplier column. The live `/inventory/supply-batches/pulse` route
reuses the same board; it has not yet been seen inside the dashboard with a
real tenant's data.

- **The board is supplier × last ten batches.** Supplier is the sticky first
  column; the ten cells run oldest → newest (`9 back` … `Now`). Each supplier
  gets their own last ten, so a slot is a relative position and the cell
  carries its own batch number. Fewer than ten recorded batches leave quiet
  blank slots on the left.
- Colour is earned by what sold, not by batch age: under 50 terracotta,
  50–69 amber, 70–79 yellow-green, 80–99 lime, 100% or closed deep forest. A
  batch closed before selling through stays green at its recorded percentage;
  the sheet says "Closed by hand" and the footer says why. The five swatches
  are always visible above the table, and every cell also carries its number
  and an accessible label, so hue is never the only carrier.
- The page moves at one glance: one selling line, a four-stat band, a profit
  band, then the board. The forest profit band totals net profit for the last
  ten deliveries each and names the biggest earner and, when there is one,
  the biggest loss. Under the board, **The margin ladder** ranks every
  supplier on a diverging zero line: profit bars run right, loss bars run left.
  Sort options include **Most profitable** and **Biggest loss first**, and
  that meta line reveals each supplier's profit while either is selected.
  Other filters are questions ("Needs a look", "Nearly there", "Latest
  resolved"), not saved views.
- **Net profit is the stock batch sheet's definition**: revenue minus the full
  landed batch cost minus extras. Full cost is counted even while stock is
  still on the shelf, so a half-sold batch can look negative. Hovering any
  paid cell opens a dark profit peek with the margin and the three-step
  arithmetic; clicking it opens the right-hand sheet with the same profit
  block, units and stock. Losses use terracotta, gains use forest or the
  yellow-green accent on the forest band. Phone/keyboard users get the same
  numbers in the sheet and in the cell's accessible label.
- Every batch sheet opens with an **Item ledger** below its totals. Fast
  movers come first; each line says sold of delivered, left and wasted, draws
  that split as a shelf bar, then shows its **sale rhythm** as one small
  column per selling day (Nairobi time) and a receipt roll with the latest
  three sales — date, quantity, amount and receipt number. Older receipts sit
  behind a disclosure. The live ledger comes from
  `/supply-batches/{id}/item-sales`; voided receipts are left out, and the
  preview's per-item lines add back to the batch totals. Loading keeps the
  heading and a quiet skeleton; a failed read leaves the totals in place and
  offers **Try again**.
- Item identity leads with the shelf name, not the code. The title comes from
  the same `ProductDisplayName` composition receipts use — parent family + the
  variant option (size, pack or option name) — so "Fresh Milk" and "500ml"
  read as **Fresh Milk 500ml**. A small **Variant of Fresh Milk** pill keeps the
  family obvious, and the SKU is now labelled as the secondary code. The
  preview sample has dairy variants so this path is visible; non-variant lines
  simply show their shelf name.
- Each item pairs two margins: **Sold margin** is gross profit on its recorded
  receipts, and **Shelf price** shows the live branch price with the margin it
  earns against landed unit cost. With `pricing.sell_price.set`, **Edit price**
  opens an inline form in that line: branch price, effective today, live
  margin and per-unit profit preview, validation, save and retry. The sample
  prices come from price × sold units, so the receipt arithmetic agrees with
  the sample margins. Extras still sit in the batch net profit, not in either
  item margin.
- A slow request is a scene, not a spinner. Sign-in gives way to a forest
  theatre with a live tenth-second clock, an approaching meter, three steps
  and the colour run filling left to right as batch positions. Refresh uses a
  small in-place version of the same meter so the board never leaves the
  screen. At eight seconds the footnote changes to acknowledge the wait.
- Motion uses transforms and opacity only: the title, the ten story tiles and
  the table rows arrive once with a short rise; the only loop is the real
  pending indicator while a request is in flight. All of it drops under the
  repo's reduced-motion rule.

## Order run (supplier restock round)

Seen in the `/dev/order-run` preview harness at 1440, 1366, 768 and 390:
initial stops, search, the single and bulk dispatch sheet, one order drafted,
all orders drafted, and the mobile version. The live `/inventory/order-run`
route reads the nightly restock run for the header branch and has not yet been
seen inside the dashboard with a real tenant's data.

- **A supplier-shaped view of the nightly restock digest.** Pending
  purchase-order lines group into numbered stops, emptiest shelf first. The
  page counts only out-now and low lines on the PO side; lines waiting for a
  supplier link stay as a quiet note pointing back to tonight's list.
- **It opens on today, and on what is left to order.** The live loader ignores
  yesterday's active run and only accepts a run dated today; if none exists it
  shows the build-today state. The **To order** tab is the default view, and the
  **Drafted** tab is one tap away. Today's tab headings and the tear-off date
  tab keep that scope visible without a second filter row.
- Each stop carries its lead time, empty/low count, three visible lines (item,
  why it is short, what is on the shelf, what to order) and one forest action:
  **Generate order**. The hero repeats the same operation as **Draft all n
  orders**. Quantity edits stay on the full digest list; this surface is the
  fast daily decision.
- **Generating is a decision, not a silent write.** A dispatch sheet shows the
  exact lines, units, estimate and any missing cost before creating drafts.
  The sheet says plainly that nothing is sent to a supplier yet, and the
  success banner lists the PO numbers and any skipped lines. A done stop gets
  a rotated **drafted** stamp and moves to the "Drafted this run" ledger.
- An empty run is its own page: an off-the-shelf illustration, what a run is,
  and **Build today's run** for buyers. Read-only roles see the same board but
  the action explains that purchasing write access is needed.
- The paper is ivory, ink and forest again; terracotta marks an empty shelf,
  amber a low one, and only the order quantity gets the yellow-green block.
  A forest tear-off date tab anchors the hero. Cards rise once with a 45ms
  stagger; the dispatch sheet uses the shared Radix dialog and inherits the
  tokens through its portal. All motion drops under reduced motion.

## Restock digest (tonight's list)

Seen in the `/dev/restock-digest` preview harness at 1440, 1280, 1024, 768
and 390: the supplier desk, quantity in packs and singles, the filtered
departments, and the order slip after an edit. The live
`/inventory/restock-digest/[runId]` route was rendered at 1440 with a mocked
session and run.

- **Three things, one desk.** The supplier index sits on the left (pending
  count and live estimate), the chosen supplier's lines in the middle, and the
  order slip on the right. Below xl they stack — supplier tabs, lines, slip —
  and only the desktop desk scrolls inside its pane. The old "Aisle" title
  over the supplier list is gone: suppliers are called suppliers.
- **The line says why it is here.** Name, reason chip, evidence, on hand, par,
  the pack conversion and the shelf zone are all visible; nothing important is
  left in a `title` attribute. The department tabs count the aisle-filtered
  list, and the shelf-zone select counts the department-filtered list, so the
  counts always add up to what is on screen.
- **Packs are a way to type, not a new unit.** When the run's supplier pack is
  2+ singles, the stepper starts in the shop's own pack word (`crate`, `bale`,
  tray) and shows `1 crate = 12 singles`; a dotted link switches the same line
  to singles and back. The stored value, the accept override and the draft PO
  line stay in base singles. The slip total reads the typed pack form, e.g.
  `4 crates · 48 singles`, never the old `84 packs` where 84 was singles.
- **One destination for the quantity.** The order slip is the summary: it lists
  only lines with a quantity, shows the pack reading, and a remove control,
  but quantities are edited on the line. Its footer holds the single forest
  action — **Create draft PO** (or **Add to order pad**) — with WhatsApp,
  PDF and Copy list as quieter paths. The slip footer keeps clear of the
  support headset on xl.
- **Calm paper.** The masthead is Cormorant "Tonight's list" with a plain
  summary line and compact actions; department tabs are an underline, not
  filled blocks. Lines use hairlines, 40px product thumbnails and tabular
  numbers; handled lines fade and say their status. The page keeps the ivory
  paper, ink and forest of the restock surfaces and adds no motion.
