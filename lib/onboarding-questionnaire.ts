"use client";

import {
  fetchOnboardingState,
  patchOnboardingState,
  type OnboardingAnswersRecord,
  type OnboardingStateRecord,
} from "@/lib/api";
import { STORE_SECTION_STARTER_KITS } from "@/lib/item-type-suggestions";
import { onboardingAnswersAreDraft } from "@/lib/onboarding-draft";
import {
  kenyanAirtimePhoneOk,
  toKenyanMsisdn254,
} from "@/lib/kenyan-phone";

const STORAGE_KEY = "palmart.onboardingQuestionnaire.v1";
/** Session-only: Skip closes the overlay without permanently parking as dismissed. */
const SESSION_SKIP_KEY = "palmart.onboardingQuestionnaire.sessionSkip.v1";

export type BranchCountChoice = "1" | "2" | "3" | "4" | "5plus";

export type StoreTypeChoice =
  | "butchery"
  | "mini-mart"
  | "full-grocery"
  | "fresh-market"
  | "mixed-shop"
  | "cosmetics"
  | "wines-spirits"
  | "pharmacy"
  | "other"
  | "barbershop"
  | "salon"
  | "spa"
  | "nail-studio"
  | "beauty-parlour"
  | "restaurant"
  | "cafe"
  | "fast-food"
  | "bar"
  | "lodging"
  | "clinic"
  | "transport";

export type OnlineStoreChoice = "yes" | "no";

export type ProductSourceChoice = "new" | "spreadsheet" | "other_pos";

/** A dish typed during setup. `price` is kept as typed so a half-typed amount survives. */
export type FoodMenuDraft = {
  name: string;
  price: string;
  /**
   * Chosen on this device only. A File does not survive JSON, so it is never written into
   * saved answers — it travels with the finish extras when setup is applied.
   */
  picture?: File | null;
};

export type OnboardingQuestionnaireAnswers = {
  branchCount: BranchCountChoice;
  /** Area/locality only — formatted as "{name} branch" when saved. */
  branchLocalities: string[];
  /** One or more shop formats, e.g. mini mart plus butchery. */
  storeTypes: StoreTypeChoice[];
  /** Department labels the tenant chose (item types). */
  selectedDepartments: string[];
  /**
   * Food business only: where food and drink is made — kitchen station names. A shop with one
   * station is the common case; the first one is where every dish goes.
   */
  foodStations?: string[];
  /** Food business only: the first dishes, with prices typed by the owner (never pre-filled). */
  foodMenuItems?: FoodMenuDraft[];
  /** Food business only: the shop also sells packaged products off the shelf. */
  sellsProducts?: boolean;
  /**
   * Restaurant or bar only: how many tables to set up at the first location, named "Table 1"
   * onwards. Zero is an answer (no tables); undefined means the question was left blank.
   */
  foodTableCount?: number;
  onlineStore: OnlineStoreChoice;
  /** Live storefront layout package when onlineStore is yes. */
  storeThemeId: string;
  /** Public landing / coming-soon template when store is off. */
  landingTemplateId: string;
  /** Optional WhatsApp for themes that surface chat CTAs (e.g. milk-run). */
  landingWhatsapp?: string;
  /** Owner shop line — WhatsApp, SMS alerts, till pings. */
  ownerPhone: string;
  displayName: string;
  primaryColor: string;
  accentColor: string;
  /**
   * How they plan to stock the shelf.
   * - new: Global catalog / starter pack
   * - spreadsheet: import file first
   * - other_pos: migrating from another system
   */
  productSource?: ProductSourceChoice;
};

/** In-memory only (not persisted to localStorage). */
export type OnboardingQuestionnaireFinishExtras = {
  logoFile?: File | null;
  logoDarkFile?: File | null;
  faviconFile?: File | null;
  ogImageFile?: File | null;
  appIconFile?: File | null;
  /** Pictures for dishes typed in setup, matched to the dish by name when the menu is created. */
  foodMenuPictures?: { name: string; file: File }[];
};

export type OnboardingQuestionnaireStatus =
  | "idle"
  | "pending"
  | "active"
  | "completed"
  | "dismissed";

export type OnboardingQuestionnaireState = {
  status: OnboardingQuestionnaireStatus;
  step: number;
  answers: Partial<OnboardingQuestionnaireAnswers>;
  updatedAt: string;
};

/** Answer steps 1–7 (phone) + optional receive M-Pesa (8) + stock (9). */
export const QUESTIONNAIRE_BRANDING_STEP = 6;
export const QUESTIONNAIRE_PHONE_STEP = 7;
export const QUESTIONNAIRE_RECEIVE_STEP = 8;
export const QUESTIONNAIRE_STOCK_STEP = 9;
export const QUESTIONNAIRE_STEP_COUNT = 9;

export const BRANCH_COUNT_OPTIONS: readonly {
  value: BranchCountChoice;
  label: string;
}[] = [
  { value: "1", label: "1 location" },
  { value: "2", label: "2 locations" },
  { value: "3", label: "3 locations" },
  { value: "4", label: "4 locations" },
  { value: "5plus", label: "5 or more" },
];

/** Example locality names for branch inputs (Kenya-style areas). */
export const BRANCH_LOCALITY_PLACEHOLDERS = [
  "Mirema",
  "Kasarani",
  "Ongata Rongai",
  "Westlands",
  "Karen",
] as const;

/** Country-aware locality examples (mirrors backend RegionDefaults overrides). */
export const BRANCH_LOCALITY_PLACEHOLDERS_BY_COUNTRY: Record<
  string,
  readonly string[]
> = {
  KE: BRANCH_LOCALITY_PLACEHOLDERS,
  UG: ["Kampala", "Entebbe", "Jinja", "Gulu", "Mbarara"],
  TZ: ["Dar es Salaam", "Arusha", "Mwanza", "Dodoma", "Zanzibar"],
  RW: ["Kigali", "Butare", "Gisenyi", "Ruhengeri", "Musanze"],
  NG: ["Lagos", "Abuja", "Port Harcourt", "Ibadan", "Kano"],
  ZA: ["Johannesburg", "Cape Town", "Durban", "Pretoria", "Gqeberha"],
  US: ["New York", "Los Angeles", "Chicago", "Houston", "Miami"],
  GB: ["London", "Manchester", "Birmingham", "Leeds", "Glasgow"],
  IN: ["Mumbai", "Delhi", "Bengaluru", "Hyderabad", "Chennai"],
  AE: ["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Al Ain"],
};

export function localityPlaceholdersForCountry(
  countryCode?: string | null,
): readonly string[] {
  const code = countryCode?.trim().toUpperCase() ?? "";
  return (
    BRANCH_LOCALITY_PLACEHOLDERS_BY_COUNTRY[code] ?? BRANCH_LOCALITY_PLACEHOLDERS
  );
}

export const STORE_TYPE_OPTIONS: readonly {
  value: StoreTypeChoice;
  label: string;
  hint: string;
}[] = [
  {
    value: "butchery",
    label: "Butchery",
    hint: "Meat, poultry, fish, eggs, and value-added products",
  },
  {
    value: "mini-mart",
    label: "Mini mart",
    hint: "Snacks, drinks, and everyday staples",
  },
  {
    value: "full-grocery",
    label: "Full grocery",
    hint: "Wide range across all departments",
  },
  {
    value: "fresh-market",
    label: "Fresh market",
    hint: "Produce, dairy, and protein focus",
  },
  {
    value: "mixed-shop",
    label: "Mixed shop",
    hint: "Groceries plus general retail",
  },
  {
    value: "cosmetics",
    label: "Cosmetics",
    hint: "Beauty, skin care, hair, and grooming",
  },
  {
    value: "wines-spirits",
    label: "Wines & spirits",
    hint: "Beer, wine, spirits, and mixers",
  },
  {
    value: "pharmacy",
    label: "Pharmacy / chemist",
    hint: "Medicines, OTC, first aid, and health supplies",
  },
  {
    value: "barbershop",
    label: "Kinyozi / barbershop",
    hint: "Haircuts and shaves, with what each barber earns",
  },
  {
    value: "salon",
    label: "Salon",
    hint: "Hair, braids, colour, and treatments",
  },
  {
    value: "spa",
    label: "Spa",
    hint: "Massage, facials, and wellness",
  },
  {
    value: "nail-studio",
    label: "Nail studio",
    hint: "Manicure, pedicure, and nail art",
  },
  {
    value: "beauty-parlour",
    label: "Beauty parlour",
    hint: "Make-up, lashes, brows, and grooming",
  },
  {
    value: "restaurant",
    label: "Restaurant",
    hint: "Meals made to order, with tickets for the kitchen",
  },
  {
    value: "cafe",
    label: "Café",
    hint: "Coffee, tea, snacks, and light meals",
  },
  {
    value: "fast-food",
    label: "Fast food / takeaway",
    hint: "Chips, chicken, burgers — pay, then collect by number",
  },
  {
    value: "bar",
    label: "Bar",
    hint: "Drinks and bites, made at the bar or in the kitchen",
  },
  {
    value: "lodging",
    label: "Guest house / rooms",
    hint: "A few rooms to let — on their own, or above a bar",
  },
  {
    value: "clinic",
    label: "Clinic / consulting room",
    hint: "Consultations, tests and procedures billed as one visit — on its own, or inside a chemist",
  },
  {
    value: "transport",
    label: "Transport / fleet",
    hint: "Matatus, tuk-tuks, buses, shuttles — vehicles, trips, fares and daily collections",
  },
  {
    value: "other",
    label: "Other",
    hint: "A different kind of shop — add your own product sections",
  },
];

export const ONLINE_STORE_OPTIONS: readonly {
  value: OnlineStoreChoice;
  label: string;
}[] = [
  {
    value: "yes",
    label: "Yes — set up my online store (recommended)",
  },
  {
    value: "no",
    label: "Not right now — in-store only",
  },
];

export const PRODUCT_SOURCE_OPTIONS: readonly {
  value: ProductSourceChoice;
  label: string;
  hint: string;
}[] = [
  {
    value: "new",
    label: "Start from Global catalog",
    hint: "Starter packs with barcodes — fastest for a new shop",
  },
  {
    value: "spreadsheet",
    label: "I have a spreadsheet",
    hint: "Import your file, then fill gaps from the catalog",
  },
  {
    value: "other_pos",
    label: "I’m moving from another POS",
    hint: "Import your list first — don’t retype products",
  },
];

export function storeTypeSectionLabels(
  storeType: StoreTypeChoice,
): readonly string[] {
  if (storeType === "fresh-market") {
    return (
      STORE_SECTION_STARTER_KITS.find((k) => k.id === "produce-shop")?.sections ??
      []
    );
  }
  const kit = STORE_SECTION_STARTER_KITS.find((k) => k.id === storeType);
  return kit?.sections ?? [];
}

/** Merges department suggestions from multiple shop formats, deduped by label. */
export function storeTypesSectionLabels(
  storeTypes: readonly StoreTypeChoice[],
): readonly string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const storeType of storeTypes) {
    for (const label of storeTypeSectionLabels(storeType)) {
      const trimmed = label.trim();
      const key = trimmed.toLowerCase();
      if (!trimmed || seen.has(key)) {
        continue;
      }
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

export function formatStoreTypesLabel(
  storeTypes: readonly StoreTypeChoice[],
): string {
  if (storeTypes.length === 0) {
    return "your shop";
  }
  const labels = storeTypes.map(
    (value) =>
      STORE_TYPE_OPTIONS.find((option) => option.value === value)?.label ??
      value,
  );
  if (labels.length === 1) {
    return labels[0]!;
  }
  if (labels.length === 2) {
    return `${labels[0]} and ${labels[1]}`;
  }
  return `${labels.slice(0, -1).join(", ")}, and ${labels[labels.length - 1]}`;
}

export function branchCountToNumber(count: BranchCountChoice): number {
  if (count === "5plus") {
    return 5;
  }
  return Number.parseInt(count, 10);
}

// ---------------------------------------------------------------- a food business's setup

/** Station names offered as one-tap additions; the owner can always type their own. */
export const FOOD_STATION_SUGGESTIONS = [
  "Kitchen",
  "Bar",
  "Grill",
  "Cold kitchen",
] as const;

export const FOOD_MAX_STATIONS = 8;
export const FOOD_MAX_DISHES = 8;
export const FOOD_MAX_DISH_PRICE = 999_999;
export const FOOD_MAX_TABLES = 60;

/**
 * Reads a table count as typed. Blank is `undefined` (not answered); anything that is not a
 * whole number from 0 to 60 is `null`, so a typo is shown and never guessed.
 */
export function parseFoodTableCount(raw: string): number | null | undefined {
  const text = raw.trim();
  if (!text) {
    return undefined;
  }
  if (!/^\d{1,3}$/.test(text)) {
    return null;
  }
  const count = Number(text);
  return count > FOOD_MAX_TABLES ? null : count;
}

/** The names setup gives the tables: "Table 1" … "Table n". The owner renames them on the floor. */
export function foodTableNames(count: number | null | undefined): string[] {
  if (count == null || !Number.isInteger(count) || count <= 0) {
    return [];
  }
  const total = Math.min(count, FOOD_MAX_TABLES);
  return Array.from({ length: total }, (_, index) => `Table ${index + 1}`);
}

/**
 * Where food and drink is made by default: the bar for a bar, the kitchen for everything else.
 * A default is a name to edit, not a decision the owner has to make.
 */
export function defaultFoodStationName(storeTypes: readonly string[]): string {
  // A bar is the only format whose default is not a kitchen; a café that also has a bar
  // still cooks in the kitchen.
  return storeTypes.length > 0 && storeTypes.every((type) => type === "bar")
    ? "Bar"
    : "Kitchen";
}

export function defaultFoodStations(storeTypes: readonly string[]): string[] {
  return [defaultFoodStationName(storeTypes)];
}

export function blankFoodMenuDraft(): FoodMenuDraft {
  return { name: "", price: "" };
}

/** Trimmed, de-duplicated station names, bounded for the schema (80 characters, 8 stations). */
export function cleanFoodStationNames(
  names: readonly string[] | null | undefined,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names ?? []) {
    const name = raw.trim().slice(0, 80);
    if (!name) {
      continue;
    }
    const key = name.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(name);
    if (out.length >= FOOD_MAX_STATIONS) {
      break;
    }
  }
  return out;
}

/**
 * Reads a price as an owner types it: `250`, `1,250`, `KSh 1 250`, `1250.50`.
 * Returns null for anything that is not a positive amount, so a bad row is shown, never guessed.
 */
export function parseFoodMenuPrice(raw: string): number | null {
  if (/[-–—]/.test(raw)) {
    return null;
  }
  const cleaned = raw.trim().replace(/,/g, "").replace(/[^\d.]/g, "");
  if (!cleaned || !/\d/.test(cleaned)) {
    return null;
  }
  if ((cleaned.match(/\./g) ?? []).length > 1) {
    return null;
  }
  // Prices have at most two decimals. "1.250" is a typo, not one shilling twenty-five.
  if ((cleaned.split(".")[1] ?? "").length > 2) {
    return null;
  }
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0 || value > FOOD_MAX_DISH_PRICE) {
    return null;
  }
  return Math.round(value * 100) / 100;
}

/** A row with neither a name nor a price is simply unused — not an error. */
export function foodMenuDraftError(draft: FoodMenuDraft): string | null {
  const name = draft.name.trim();
  const price = draft.price.trim();
  if (!name && !price) {
    return draft.picture instanceof File
      ? "Add a name and a price for this picture, or remove it."
      : null;
  }
  if (!name) {
    return "Add a name for this dish, or clear its price.";
  }
  if (name.length > 191) {
    return "Use 191 characters or fewer for a dish name.";
  }
  if (!price) {
    return "Type the price for this dish.";
  }
  if (parseFoodMenuPrice(price) == null) {
    return "Type a price from 1 to 999,999 — for example 250.";
  }
  return null;
}

const FOOD_PICTURE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const FOOD_PICTURE_MAX_BYTES = 8 * 1024 * 1024;

/** What the menu picture endpoint accepts. A bad file is refused here, before setup finishes. */
export function foodMenuPictureError(file: File): string | null {
  if (!FOOD_PICTURE_TYPES.has(file.type)) {
    return "Use a JPEG, PNG or WebP picture.";
  }
  if (file.size > FOOD_PICTURE_MAX_BYTES) {
    return "That picture is too large. Use one under 8 MB.";
  }
  return null;
}

/**
 * Pictures that belong to the dishes setup will create. The first valid row for a name wins,
 * same as the dish itself, so a later duplicate cannot swap the picture.
 */
export function foodMenuPicturesFromDrafts(
  drafts: readonly FoodMenuDraft[] | null | undefined,
): { name: string; file: File }[] {
  const seen = new Set<string>();
  const out: { name: string; file: File }[] = [];
  for (const draft of drafts ?? []) {
    if (foodMenuDraftError(draft) !== null) {
      continue;
    }
    const name = draft.name.trim();
    const price = parseFoodMenuPrice(draft.price);
    const key = name.toLowerCase();
    if (!name || price == null || seen.has(key)) {
      continue;
    }
    seen.add(key);
    const file = draft.picture;
    if (file instanceof File && foodMenuPictureError(file) === null) {
      out.push({ name, file });
    }
    if (seen.size >= FOOD_MAX_DISHES) {
      break;
    }
  }
  return out;
}

/** The dishes to create: valid, named rows, de-duplicated by name, in the order typed. */
export function foodMenuDraftsToItems(
  drafts: readonly FoodMenuDraft[] | null | undefined,
): { name: string; price: number }[] {
  const seen = new Set<string>();
  const out: { name: string; price: number }[] = [];
  for (const draft of drafts ?? []) {
    if (foodMenuDraftError(draft) !== null) {
      continue;
    }
    const name = draft.name.trim();
    const price = parseFoodMenuPrice(draft.price);
    const key = name.toLowerCase();
    if (!name || price == null || seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push({ name, price });
    if (out.length >= FOOD_MAX_DISHES) {
      break;
    }
  }
  return out;
}

export function branchLocalityPlaceholder(
  index: number,
  countryCode?: string | null,
): string {
  const list = localityPlaceholdersForCountry(countryCode);
  return list[index % list.length] ?? `Area ${index + 1}`;
}

/** Formats a locality as a branch name, e.g. "Mirema" → "Mirema branch". */
export function formatBranchDisplayName(locality: string): string {
  const trimmed = locality.trim();
  if (!trimmed) {
    return "";
  }
  if (/\bbranch$/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed} branch`;
}

/** Strips a trailing " branch" so inputs can store locality only. */
export function parseBranchLocality(value: string): string {
  return value.replace(/\s+branch$/i, "").trim();
}

export function defaultBranchLocality(
  index: number,
  countryCode?: string | null,
): string {
  return branchLocalityPlaceholder(index, countryCode);
}

/** True when the string looks like a URL slug rather than a human shop name. */
export function looksLikeSlug(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) {
    return true;
  }
  if (/\s/.test(trimmed)) {
    return false;
  }
  return /^[a-z0-9]+([-_][a-z0-9]+)*$/i.test(trimmed);
}

/** Turns `sunrise-bakery` into `Sunrise Bakery`. */
export function slugToDisplayName(slug: string): string {
  return slug
    .trim()
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

/**
 * Suggests a customer-facing display name from business name, slug, or first branch.
 */
export function suggestDisplayName(opts: {
  businessName?: string | null;
  slug?: string | null;
  branchLocalities?: readonly string[];
  existingBrandingDisplayName?: string | null;
}): string {
  const fromBranding = opts.existingBrandingDisplayName?.trim();
  if (fromBranding) {
    return fromBranding;
  }

  const name = opts.businessName?.trim() ?? "";
  if (name && !looksLikeSlug(name)) {
    return name;
  }

  const slug = opts.slug?.trim() ?? "";
  if (slug) {
    return slugToDisplayName(slug);
  }

  if (name) {
    return slugToDisplayName(name);
  }

  const firstLocality = opts.branchLocalities?.[0]?.trim();
  if (firstLocality) {
    return firstLocality.charAt(0).toUpperCase() + firstLocality.slice(1);
  }

  return "";
}

/** @deprecated Use branchLocalities + formatBranchDisplayName */
export function defaultBranchName(index: number): string {
  return formatBranchDisplayName(defaultBranchLocality(index));
}

/** True when the shop-line field is complete enough to store. */
export function looksLikeOwnerPhone(
  raw: string,
  countryCode?: string | null,
): boolean {
  const trimmed = raw.trim();
  if (!trimmed) {
    return false;
  }
  const code = countryCode?.trim().toUpperCase() || "KE";
  if (code === "KE") {
    return kenyanAirtimePhoneOk(trimmed);
  }
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 9 && digits.length <= 15;
}

/** Canonical shop-line value for user.phone / WhatsApp. */
export function normalizeOwnerPhone(
  raw: string,
  countryCode?: string | null,
): string {
  const trimmed = raw.trim();
  const code = countryCode?.trim().toUpperCase() || "KE";
  if (code === "KE") {
    return toKenyanMsisdn254(trimmed) ?? trimmed.replace(/\D/g, "");
  }
  return trimmed.replace(/\s+/g, " ");
}

const DEFAULT_STATE: OnboardingQuestionnaireState = {
  status: "idle",
  step: 1,
  answers: {},
  updatedAt: "",
};

function normalizeStoredAnswers(
  raw: Partial<OnboardingQuestionnaireAnswers> & {
    branchNames?: string[];
    storeType?: StoreTypeChoice;
  },
): Partial<OnboardingQuestionnaireAnswers> {
  const out: Partial<OnboardingQuestionnaireAnswers> = { ...raw };
  if (!out.branchLocalities?.length && raw.branchNames?.length) {
    out.branchLocalities = raw.branchNames.map(parseBranchLocality);
  }
  if (!out.storeTypes?.length && raw.storeType) {
    out.storeTypes = [raw.storeType];
  }
  delete (out as { branchNames?: string[]; storeType?: StoreTypeChoice })
    .branchNames;
  delete (out as { storeType?: StoreTypeChoice }).storeType;
  return out;
}

function readState(): OnboardingQuestionnaireState {
  if (typeof window === "undefined") {
    return DEFAULT_STATE;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return DEFAULT_STATE;
    }
    const parsed = JSON.parse(raw) as Partial<OnboardingQuestionnaireState>;
    const status = parsed.status ?? "idle";
    if (
      status !== "idle" &&
      status !== "pending" &&
      status !== "active" &&
      status !== "completed" &&
      status !== "dismissed"
    ) {
      return DEFAULT_STATE;
    }
    const step =
      typeof parsed.step === "number" &&
      parsed.step >= 1 &&
      parsed.step <= QUESTIONNAIRE_STEP_COUNT
        ? parsed.step
        : 1;
    return {
      status,
      step,
      answers: normalizeStoredAnswers(
        (parsed.answers ?? {}) as Partial<OnboardingQuestionnaireAnswers> & {
          branchNames?: string[];
        },
      ),
      updatedAt: parsed.updatedAt ?? "",
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function writeState(next: OnboardingQuestionnaireState): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      ...next,
      updatedAt: new Date().toISOString(),
    }),
  );
}

export function getOnboardingQuestionnaireState(): OnboardingQuestionnaireState {
  return readState();
}

function mapServerOnboarding(
  remote: OnboardingStateRecord,
): OnboardingQuestionnaireState {
  const status = remote.status as OnboardingQuestionnaireStatus;
  const answers = (remote.answers ?? {}) as Partial<OnboardingQuestionnaireAnswers>;
  return {
    status:
      status === "pending" ||
      status === "active" ||
      status === "completed" ||
      status === "dismissed"
        ? status
        : "idle",
    step:
      typeof remote.step === "number" &&
      remote.step >= 1 &&
      remote.step <= QUESTIONNAIRE_STEP_COUNT
        ? remote.step
        : 1,
    answers,
    updatedAt: remote.updatedAt ?? new Date().toISOString(),
  };
}

/** Loads onboarding progress from the API into localStorage (server wins). */
export async function hydrateOnboardingQuestionnaireFromServer(): Promise<OnboardingQuestionnaireState | null> {
  try {
    const remote = await fetchOnboardingState();
    const status = remote.status?.trim().toLowerCase() ?? "idle";
    // Server wins over stale apex/signup localStorage. Leaving local `pending`
    // alive when the shop is `idle`/`completed` re-opens the questionnaire and
    // PATCHes the live business back to `active`.
    if (status === "idle") {
      clearOnboardingQuestionnaireLocal();
      return null;
    }
    const typedHere = readState().answers;
    const local = mapServerOnboarding(remote);
    // Food setup travels in the answers now (foodStations, foodMenuItems, sellsProducts). An
    // older backend that ignores those fields still gets the values typed on this device.
    const hydrated: OnboardingQuestionnaireState = {
      ...local,
      answers: {
        ...local.answers,
        // The API drops empty lists, so a food or service shop that answered no sections comes
        // back without this key; the flow (and the apply) expect an array.
        selectedDepartments: local.answers.selectedDepartments ?? [],
        ...(local.answers.foodStations !== undefined
          ? { foodStations: local.answers.foodStations }
          : typedHere.foodStations !== undefined
            ? { foodStations: typedHere.foodStations }
            : {}),
        ...(local.answers.foodMenuItems !== undefined
          ? { foodMenuItems: foodDraftsFromSaved(local.answers.foodMenuItems) }
          : typedHere.foodMenuItems !== undefined
            ? { foodMenuItems: typedHere.foodMenuItems }
            : {}),
        ...(local.answers.sellsProducts !== undefined
          ? { sellsProducts: local.answers.sellsProducts }
          : typedHere.sellsProducts !== undefined
            ? { sellsProducts: typedHere.sellsProducts }
            : {}),
        ...(local.answers.foodTableCount !== undefined
          ? { foodTableCount: local.answers.foodTableCount }
          : typedHere.foodTableCount !== undefined
            ? { foodTableCount: typedHere.foodTableCount }
            : {}),
      },
    };
    writeState(hydrated);
    return hydrated;
  } catch {
    return null;
  }
}

/** A saved dish as the questionnaire input wants it: price back to the typed-string form. */
function foodDraftsFromSaved(items: readonly FoodMenuDraft[]): FoodMenuDraft[] {
  return items.map((item) => ({
    name: item.name ?? "",
    price: item.price == null ? "" : String(item.price),
  }));
}

/**
 * The answers as the API expects them: food dish prices are numbers on the wire, and a row the
 * owner has not finished typing is left out of the patch (it stays in the local cache).
 */
export function onboardingAnswersForServer(
  answers: Partial<OnboardingQuestionnaireAnswers>,
): OnboardingAnswersRecord {
  const { foodMenuItems, ...rest } = answers;
  if (foodMenuItems === undefined) {
    return rest as OnboardingAnswersRecord;
  }
  const items = foodMenuItems.flatMap((item) => {
    const name = item.name.trim();
    const price = parseFoodMenuPrice(item.price);
    return name && price != null ? [{ name, price }] : [];
  });
  return { ...rest, foodMenuItems: items } as OnboardingAnswersRecord;
}

async function persistOnboardingQuestionnaireToServer(patch: {
  status?: OnboardingQuestionnaireStatus;
  step?: number;
  answers?: Partial<OnboardingQuestionnaireAnswers>;
}): Promise<void> {
  try {
    await patchOnboardingState({
      ...patch,
      answers: patch.answers
        ? onboardingAnswersForServer(patch.answers)
        : undefined,
    });
  } catch {
    // Offline or unauthenticated — local cache remains source of truth until next sync.
  }
}

/**
 * Flag a brand-new shop for the configure-shop questionnaire.
 *
 * Must NOT wipe an already-running or finished shop. Calling this after
 * `registerAccount` on an existing tenant (second owner, staff invite, accidental
 * re-signup) previously PATCHed `{pending, step:1, answers:{}}` and sent every
 * later login back to onboarding step 1.
 */
export function markOnboardingQuestionnairePending(): void {
  clearOnboardingQuestionnaireSessionSkip();
  markFreshSignupSession();

  const current = readState();
  // Optimistic local pending so shouldStart works before the server round-trip.
  if (
    current.status === "idle" ||
    current.status === "pending" ||
    !current.status
  ) {
    if (current.status !== "pending") {
      writeState({
        status: "pending",
        step: 1,
        answers: {},
        updatedAt: new Date().toISOString(),
      });
    }
  }

  void (async () => {
    try {
      const remote = await fetchOnboardingState();
      const status = remote.status?.trim().toLowerCase() ?? "idle";
      if (
        status === "completed" ||
        status === "dismissed" ||
        status === "active"
      ) {
        // Existing shop — never clobber. Drop the fresh-signup auto-open flag.
        writeState(mapServerOnboarding(remote));
        clearFreshSignupSession();
        return;
      }
      if (status === "pending") {
        // Keep existing step/answers — do not reset to empty step 1.
        writeState(mapServerOnboarding(remote));
        return;
      }
      // idle → first time
      void persistOnboardingQuestionnaireToServer({
        status: "pending",
        step: 1,
      });
    } catch {
      void persistOnboardingQuestionnaireToServer({
        status: "pending",
        step: 1,
      });
    }
  })();
}

const FRESH_SIGNUP_SESSION_KEY =
  "palmart.onboardingQuestionnaire.freshSignup.v1";

function markFreshSignupSession(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(FRESH_SIGNUP_SESSION_KEY, "1");
  } catch {
    /* ignore */
  }
}

function clearFreshSignupSession(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.removeItem(FRESH_SIGNUP_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function hasFreshSignupSession(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.sessionStorage.getItem(FRESH_SIGNUP_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

const EMAIL_JUST_VERIFIED_SESSION_KEY =
  "palmart.onboardingQuestionnaire.emailJustVerified.v1";

/**
 * Call in the tab where an email address was just verified.
 *
 * The fresh-signup flag is set where the account was created (often the
 * platform apex), but verification happens on the shop's own host or in a new
 * tab opened from the email — neither shares that sessionStorage. This marker
 * is written on the host the owner lands on, so the dashboard can pick the
 * signup back up. It carries no role: {@link continueSignupAfterVerification}
 * decides who it applies to.
 */
export function markEmailJustVerified(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(EMAIL_JUST_VERIFIED_SESSION_KEY, "1");
  } catch {
    /* private mode / quota */
  }
}

/**
 * Turns a just-verified marker into a fresh-signup session, once. Call after
 * the server state is hydrated and the signed-in user is known; pass whether
 * they own or administer the shop — staff and shoppers verify emails too and
 * must never be walked through shop setup.
 */
export function continueSignupAfterVerification(isOwnerOrAdmin: boolean): void {
  if (typeof window === "undefined") {
    return;
  }
  let verified = false;
  try {
    verified =
      window.sessionStorage.getItem(EMAIL_JUST_VERIFIED_SESSION_KEY) === "1";
    window.sessionStorage.removeItem(EMAIL_JUST_VERIFIED_SESSION_KEY);
  } catch {
    return;
  }
  if (!verified || !isOwnerOrAdmin) {
    return;
  }
  clearOnboardingQuestionnaireSessionSkip();
  markFreshSignupSession();
}

/** Call before Google `sign_up` redirect from the create-shop flow. */
export function prepareOnboardingForGoogleSignup(): void {
  clearOnboardingQuestionnaireSessionSkip();
  markFreshSignupSession();
  const current = readState();
  if (current.status === "idle" || !current.status) {
    writeState({
      status: "pending",
      step: 1,
      answers: {},
      updatedAt: new Date().toISOString(),
    });
  }
}

export function markOnboardingQuestionnaireSkippedThisSession(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(SESSION_SKIP_KEY, "1");
  } catch {
    /* private mode / quota */
  }
}

export function clearOnboardingQuestionnaireSessionSkip(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.removeItem(SESSION_SKIP_KEY);
  } catch {
    /* ignore */
  }
}

export function wasOnboardingQuestionnaireSkippedThisSession(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.sessionStorage.getItem(SESSION_SKIP_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * True when the overlay should auto-open after auth.
 *
 * Only a fresh signup session with server/local `pending` — never on every
 * password/Google login for a shop that happens to still be `pending`.
 */
export function shouldStartOnboardingQuestionnaire(): boolean {
  if (wasOnboardingQuestionnaireSkippedThisSession()) {
    return false;
  }
  if (!hasFreshSignupSession()) {
    return false;
  }
  const { status } = readState();
  return status === "pending";
}

/**
 * True when the shop itself says nobody has been walked through setup yet.
 *
 * The record is tenant-level: `onboarding.status` on the business is `pending`
 * from the moment the shop is created until the walkthrough first opens (which
 * moves it to `active`), on any device and for any owner or admin. So this
 * holds across devices and tabs where the per-tab fresh-signup flag cannot.
 * Pass the status the server returned, never the local cache.
 */
export function shopAwaitsFirstWalkthrough(
  serverStatus: string | null | undefined,
  isOwnerOrAdmin: boolean,
  serverStep?: number | null,
): boolean {
  if (!isOwnerOrAdmin || wasOnboardingQuestionnaireSkippedThisSession()) {
    return false;
  }
  const status = serverStatus?.trim().toLowerCase() ?? "";
  if (status === "pending") {
    return true;
  }
  // Opened once and left half-answered: nothing is set up in the shop yet, so the owner is
  // taken back into the walkthrough at sign-in instead of being left on the hub.
  return onboardingAnswersAreDraft(status, serverStep);
}

/**
 * Shop already has real setup — do not force the step-1 overlay (heal instead).
 */
export function shopLooksAlreadyConfigured(input?: {
  onboardingStatus?: string | null;
  /** Saved questionnaire step; tells a half-answered draft from applied setup. */
  onboardingStep?: number | null;
  onboardingAnswers?: Record<string, unknown> | null;
  storeTypes?: string[] | null;
  storeType?: string | null;
  catalogueCount?: number | null;
}): boolean {
  const status = input?.onboardingStatus?.trim().toLowerCase() ?? "";
  if (status === "completed" || status === "dismissed") {
    return true;
  }
  if ((input?.catalogueCount ?? 0) > 0) {
    return true;
  }
  // Answers are saved as the owner goes, and the API copies the shop-type
  // answer onto the business profile at the same moment. Mid-questionnaire
  // both are a draft: counting them marked a shop "completed" on reload before
  // anything (branches, shop line, branding) had been created.
  if (onboardingAnswersAreDraft(status, input?.onboardingStep)) {
    return false;
  }
  const types = input?.storeTypes?.filter((t) => t.trim().length > 0) ?? [];
  if (types.length > 0 || Boolean(input?.storeType?.trim())) {
    return true;
  }
  const answers = input?.onboardingAnswers ?? {};
  const answerTypes = answers.storeTypes;
  if (Array.isArray(answerTypes) && answerTypes.length > 0) {
    return true;
  }
  if (typeof answers.storeType === "string" && answers.storeType.trim()) {
    return true;
  }
  if (typeof answers.displayName === "string" && answers.displayName.trim()) {
    return true;
  }
  return false;
}

export function isOnboardingQuestionnaireFinished(): boolean {
  const { status } = readState();
  return status === "completed" || status === "dismissed";
}

/**
 * True when the shop still needs (or can resume) the configure-shop questionnaire.
 * Prefer server status from business.onboarding when present.
 * Completed + empty catalog still needs stock — treat as resume-worthy.
 */
export function needsOnboardingQuestionnaireResume(
  businessStatus?: string | null,
  opts?: { catalogEmpty?: boolean },
): boolean {
  const server = businessStatus?.trim().toLowerCase() ?? "";
  const local = readState();
  const status = server || local.status;
  if (status === "completed") {
    return opts?.catalogEmpty === true;
  }
  if (status === "pending" || status === "active" || status === "dismissed") {
    return true;
  }
  // idle / unknown: only nudge if they already started answering locally
  if (local.step > 1 || Object.keys(local.answers).length > 0) {
    return true;
  }
  return false;
}

/**
 * After configure-shop apply: park on the optional receive-M-Pesa step
 * (then stock) without marking completed.
 */
export function markOnboardingAwaitingStock(
  answers?: Partial<OnboardingQuestionnaireAnswers>,
): void {
  clearOnboardingQuestionnaireSessionSkip();
  const current = readState();
  const finalAnswers = answers ?? current.answers;
  writeState({
    status: "active",
    step: QUESTIONNAIRE_RECEIVE_STEP,
    answers: finalAnswers,
    updatedAt: new Date().toISOString(),
  });
  void persistOnboardingQuestionnaireToServer({
    status: "active",
    step: QUESTIONNAIRE_RECEIVE_STEP,
    answers: finalAnswers,
  });
}

export function activateOnboardingQuestionnaire(): void {
  const current = readState();
  clearOnboardingQuestionnaireSessionSkip();
  clearFreshSignupSession();
  const next: OnboardingQuestionnaireState = {
    status: "active",
    step: current.step || 1,
    answers: current.answers,
    updatedAt: new Date().toISOString(),
  };
  writeState(next);
  void persistOnboardingQuestionnaireToServer({
    status: "active",
    step: next.step,
    answers: next.answers,
  });
}

export function saveQuestionnaireProgress(
  step: number,
  answers: Partial<OnboardingQuestionnaireAnswers>,
): void {
  const current = readState();
  const mergedAnswers = { ...current.answers, ...answers };
  const status =
    current.status === "pending" ? "active" : current.status;
  writeState({
    status,
    step,
    answers: mergedAnswers,
    updatedAt: new Date().toISOString(),
  });
  void persistOnboardingQuestionnaireToServer({
    status: status === "idle" ? "active" : status,
    step,
    answers: mergedAnswers,
  });
}

export function completeOnboardingQuestionnaire(
  answers?: Partial<OnboardingQuestionnaireAnswers>,
): void {
  const finalAnswers = answers ?? readState().answers;
  writeState({
    status: "completed",
    step: QUESTIONNAIRE_STEP_COUNT,
    answers: finalAnswers,
    updatedAt: new Date().toISOString(),
  });
  void persistOnboardingQuestionnaireToServer({
    status: "completed",
    step: QUESTIONNAIRE_STEP_COUNT,
    answers: finalAnswers,
  });
}

export function dismissOnboardingQuestionnaire(): void {
  const current = readState();
  writeState({
    status: "dismissed",
    step: Math.max(1, current.step || 1),
    answers: current.answers,
    updatedAt: new Date().toISOString(),
  });
  void persistOnboardingQuestionnaireToServer({
    status: "dismissed",
    step: Math.max(1, current.step || 1),
    answers: current.answers,
  });
}

/**
 * Skip for now: close the overlay for this browser session without permanently
 * marking the shop as done. Answers and step stay; next visit can auto-open again.
 */
export function softSkipOnboardingQuestionnaire(): void {
  const current = readState();
  if (current.status === "completed") {
    markOnboardingQuestionnaireSkippedThisSession();
    return;
  }
  const status: OnboardingQuestionnaireStatus =
    current.status === "active" || current.status === "pending"
      ? current.status
      : "pending";
  writeState({
    status,
    step: Math.max(1, current.step || 1),
    answers: current.answers,
    updatedAt: new Date().toISOString(),
  });
  void persistOnboardingQuestionnaireToServer({
    status,
    step: Math.max(1, current.step || 1),
    answers: current.answers,
  });
  markOnboardingQuestionnaireSkippedThisSession();
}

/** Re-open a dismissed / soft-skipped questionnaire without wiping progress. */
export function resumeOnboardingQuestionnaire(): void {
  clearOnboardingQuestionnaireSessionSkip();
  const current = readState();
  const next: OnboardingQuestionnaireState = {
    status: "active",
    step: Math.max(1, current.step || 1),
    answers: current.answers,
    updatedAt: new Date().toISOString(),
  };
  writeState(next);
  void persistOnboardingQuestionnaireToServer({
    status: "active",
    step: next.step,
    answers: next.answers,
  });
}

export function resetOnboardingQuestionnaireForDev(): void {
  clearOnboardingQuestionnaireLocal();
}

/** Drop local questionnaire cache without touching the server. */
export function clearOnboardingQuestionnaireLocal(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  clearOnboardingQuestionnaireSessionSkip();
  clearFreshSignupSession();
}
