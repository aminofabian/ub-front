import {
  createBranch,
  createCategory,
  createItemType,
  fetchBranches,
  fetchCategories,
  fetchItemTypes,
  patchBranch,
  patchOnboardingState,
  updateBusiness,
  updateMe,
  updateMyBranding,
  uploadMyBrandingLogo,
  uploadMyBrandingLogoDark,
  uploadMyBrandingLogoPair,
  uploadMyBrandingFavicon,
  uploadMyBrandingOgImage,
  uploadMyBrandingAssetKit,
  uploadMyBrandingAppIcon,
  type BusinessRecord,
} from "@/lib/api";
import {
  branchCountToNumber,
  cleanFoodStationNames,
  foodTableNames,
  formatBranchDisplayName,
  foodMenuDraftsToItems,
  normalizeOwnerPhone,
  type OnboardingQuestionnaireAnswers,
  type OnboardingQuestionnaireFinishExtras,
} from "@/lib/onboarding-questionnaire";
import {
  createMenuItem,
  createStation,
  createTable,
  fetchMenu,
  fetchTables,
  setMenuItemPicture,
} from "@/lib/restaurant-api";
import {
  buildPendingSectionCreates,
  labelToItemTypeKey,
} from "@/lib/item-type-suggestions";
import {
  categoryNameToSlug,
  PHARMACY_CATALOG_CATEGORIES,
} from "@/lib/category-suggestions";
import {
  isButcheryBusiness,
  isFoodOnlyStoreTypes,
  isTableServiceStoreTypes,
} from "@/lib/business-store-type";
import {
  DEFAULT_LANDING_TEMPLATE_ID,
  DEFAULT_STORE_THEME_ID,
  normalizeLandingTemplateId,
  normalizeStoreThemeId,
} from "@/lib/storefront-templates";

export type OnboardingApplyPhaseId =
  | "branches"
  | "storefront"
  | "item-types"
  | "categories"
  | "restaurant"
  | "branding"
  | "logo"
  | "phone";

export type OnboardingApplyPhaseResult = {
  phase: OnboardingApplyPhaseId;
  status: "done" | "skipped";
};

export type OnboardingApplyResult = {
  /** First active branch id, when branches were created/found. */
  firstBranchId: string | null;
  /** Phases that ran before any failure (skipped phases included). */
  phases: OnboardingApplyPhaseResult[];
  /** The phase that threw, or null when everything (incl. finalize) succeeded. */
  failedPhase: OnboardingApplyPhaseId | null;
  /** The phase's error message, when a phase threw. */
  error: string | null;
  /** True when every phase AND the server `completed` patch succeeded. */
  completed: boolean;
  /**
   * Setup that was skipped rather than failing the whole flow — the food kitchen and dishes
   * when the menu endpoints refused them. The owner is told, and can add them from Menu.
   */
  warnings: string[];
};

/** Human labels so the questionnaire can say exactly which step failed. */
export const ONBOARDING_APPLY_PHASE_LABELS: Record<
  OnboardingApplyPhaseId,
  string
> = {
  branches: "Your shop locations",
  storefront: "Your online shop settings",
  "item-types": "Your product sections",
  categories: "Your pharmacy counters",
  restaurant: "Your kitchen and first dishes",
  branding: "Your branding",
  logo: "Your logo",
  phone: "Your shop line",
};

type PhaseRunner = {
  id: OnboardingApplyPhaseId;
  run: () => Promise<OnboardingApplyPhaseResult>;
};

async function runPhasesUntilFailure(
  runners: readonly PhaseRunner[],
): Promise<{
  phases: OnboardingApplyPhaseResult[];
  failedPhase: OnboardingApplyPhaseId | null;
  error: string | null;
}> {
  const phases: OnboardingApplyPhaseResult[] = [];
  for (const runner of runners) {
    try {
      phases.push(await runner.run());
    } catch (error) {
      return {
        phases,
        failedPhase: runner.id,
        error:
          error instanceof Error
            ? error.message
            : "Something went wrong during setup.",
      };
    }
  }
  return { phases, failedPhase: null, error: null };
}

/** Builds a user-facing failure message for {@link OnboardingApplyResult}. */
export function formatApplyFailureMessage(result: OnboardingApplyResult): string {
  if (!result.failedPhase) {
    return "Your shop was saved, but we couldn't mark setup as finished. Tap That’s my number to retry.";
  }
  const phaseLabel = ONBOARDING_APPLY_PHASE_LABELS[result.failedPhase];
  const savedCount = result.phases.length;
  const savedPart =
    savedCount > 0
      ? `We saved the first ${savedCount} step${savedCount === 1 ? "" : "s"}. `
      : "";
  const detail = result.error ? ` ${result.error}` : "";
  const hint =
    result.failedPhase === "logo"
      ? " Remove the logo on the previous step, or tap That’s my number to retry."
      : " Tap That’s my number to retry — already-saved steps won't repeat.";
  return `${savedPart}${phaseLabel} could not be saved.${detail}${hint}`;
}

/**
 * A picture is optional and must not undo a dish that already saved. A miss is said once,
 * and the owner can add the picture from Menu.
 */
async function attachFoodDishPictures(
  itemIdByName: ReadonlyMap<string, string>,
  pictures: readonly { name: string; file: File }[] | undefined,
  warnings: string[],
): Promise<void> {
  for (const picture of pictures ?? []) {
    const id = itemIdByName.get(picture.name.trim().toLowerCase());
    if (!id || !(picture.file instanceof File)) {
      continue;
    }
    try {
      await setMenuItemPicture(id, picture.file);
    } catch {
      warnings.push(
        `${picture.name.trim()} was saved without its picture. Add the picture from Menu.`,
      );
    }
  }
}

/**
 * Applies all questionnaire answers to the tenant, phase by phase, so a failure
 * mid-way reports exactly which step failed and a retry only re-runs the
 * remaining phases (each phase is idempotent — it re-reads current state
 * before creating entities).
 *
 * Phases: branches → storefront (+ butcher flag) → item types → pharmacy categories →
 * branding → logo → phone.
 */
export async function applyOnboardingQuestionnaire(
  answers: OnboardingQuestionnaireAnswers,
  opts: { business: BusinessRecord | null } & OnboardingQuestionnaireFinishExtras,
): Promise<OnboardingApplyResult> {
  let firstBranchId: string | null = null;
  const warnings: string[] = [];

  const { phases, failedPhase, error } = await runPhasesUntilFailure([
    {
      id: "branches",
      run: async () => {
        const count = branchCountToNumber(answers.branchCount);
        const names = answers.branchLocalities.map((loc, i) =>
          formatBranchDisplayName(loc || `Shop ${i + 1}`),
        );
        // Re-read so a retry after a partial failure does not double-create.
        // Active-only, matching the dashboard's visible-branch semantics.
        const existing = [...(await fetchBranches()).filter((b) => b.active)];
        for (let i = 0; i < count; i++) {
          const name = names[i]!;
          const branch = existing[i];
          if (branch) {
            if (branch.name !== name) {
              await patchBranch(branch.id, { name });
              existing[i] = { ...branch, name };
            }
          } else {
            await createBranch({ name });
          }
        }
        const activeBranches = (await fetchBranches()).filter((b) => b.active);
        firstBranchId = activeBranches[0]?.id ?? null;
        return { phase: "branches", status: "done" };
      },
    },
    {
      id: "storefront",
      run: async () => {
        const storeThemeId = normalizeStoreThemeId(
          answers.storeThemeId || DEFAULT_STORE_THEME_ID,
        );
        const landingTemplateId = normalizeLandingTemplateId(
          answers.landingTemplateId || DEFAULT_LANDING_TEMPLATE_ID,
        );
        const whatsapp =
          answers.landingWhatsapp?.trim() ||
          (answers.ownerPhone
            ? normalizeOwnerPhone(
                answers.ownerPhone,
                opts.business?.countryCode,
              )
            : "");
        const storefrontPatch = {
          storeThemeId,
          landingTemplateId,
          ...(whatsapp
            ? {
                landingContent: {
                  whatsapp,
                },
              }
            : {}),
        };
        if (answers.onlineStore === "yes" && firstBranchId) {
          await updateBusiness({
            storefront: {
              enabled: true,
              catalogBranchId: firstBranchId,
              ...storefrontPatch,
            },
          });
        } else {
          await updateBusiness({ storefront: storefrontPatch });
        }
        if (isButcheryBusiness({ onboarding: { answers } })) {
          await updateBusiness({
            featureFlags: {
              butcherPosEnabled: true,
            },
          });
        }
        return { phase: "storefront", status: "done" };
      },
    },
    {
      id: "item-types",
      run: async () => {
        // Re-read so a retry does not duplicate sections already created.
        // Active-only, matching the dashboard's visible-section semantics.
        const freshTypes = (await fetchItemTypes()).filter((t) => t.active);
        const existingKeys = new Set(
          freshTypes.map((t) =>
            (t.key ?? labelToItemTypeKey(t.label)).toLowerCase(),
          ),
        );
        const existingLabels = new Set(
          freshTypes.map((t) => t.label.trim().toLowerCase()),
        );
        const pendingSections = buildPendingSectionCreates({
          pickedLabels: answers.selectedDepartments ?? [],
          extraNames: [],
          existingKeys,
          existingLabels,
        });
        for (const row of pendingSections) {
          await createItemType({ key: row.key, label: row.label });
        }
        return { phase: "item-types", status: "done" };
      },
    },
    {
      id: "categories",
      run: async () => {
        // Only a chemist trades by therapeutic class. Parents are enough for the counter:
        // the till groups stock by these 35 counters, and the sub-levels are one tap away
        // in Categories when the shop wants them. Creating all 180 rows here would stall
        // setup on a slow connection for no benefit the counter can see.
        if (!answers.storeTypes.includes("pharmacy")) {
          return { phase: "categories", status: "skipped" };
        }
        try {
          // Re-read so a retry does not duplicate a counter. Match on slug as well as name:
          // the API derives the slug, so an existing "Cough & cold" is the same row.
          const existing = await fetchCategories();
          const existingNames = new Set(
            existing.map((category) => category.name.trim().toLowerCase()),
          );
          const existingSlugs = new Set(
            existing.map((category) => category.slug.trim().toLowerCase()),
          );
          const allCounters = Object.keys(PHARMACY_CATALOG_CATEGORIES);
          const pending = allCounters.filter(
            (name) =>
              !existingNames.has(name.trim().toLowerCase()) &&
              !existingSlugs.has(categoryNameToSlug(name)),
          );
          let refused = 0;
          for (const name of pending) {
            try {
              // The tree's own order is the order a chemist reads the counter in.
              await createCategory({
                name,
                position: allCounters.indexOf(name),
              });
            } catch {
              // One refused counter must not strand a new shop mid-setup. Add the rest.
              refused += 1;
            }
          }
          if (refused > 0) {
            warnings.push(
              `${refused} pharmacy ${
                refused === 1 ? "counter was" : "counters were"
              } not added. Add them from Categories.`,
            );
          }
          return {
            phase: "categories",
            status:
              pending.length > 0 && refused === pending.length ? "skipped" : "done",
          };
        } catch {
          // Reading or writing the catalogue is optional setup, never a reason to leave a
          // new shop stuck at the last step. The counters can be added from Categories.
          warnings.push(
            "Your pharmacy counters could not be set up. Add them from Categories.",
          );
          return { phase: "categories", status: "skipped" };
        }
      },
    },
    {
      id: "restaurant",
      run: async () => {
        // A food shop's kitchen and first dishes were typed during setup. A shop that skipped
        // those questions, or that ended up as a retail shop (the types can change on another
        // device), has nothing to do here.
        if (!isFoodOnlyStoreTypes(answers.storeTypes)) {
          return { phase: "restaurant", status: "skipped" };
        }
        const stations = cleanFoodStationNames(answers.foodStations);
        const dishes = foodMenuDraftsToItems(answers.foodMenuItems);
        // Tables belong to a location, so they need the first branch; a café or a fast-food
        // counter is not asked about them and a stale count from another shop type is ignored.
        const tables =
          firstBranchId && isTableServiceStoreTypes(answers.storeTypes)
            ? foodTableNames(answers.foodTableCount)
            : [];
        if (stations.length === 0 && dishes.length === 0 && tables.length === 0) {
          return { phase: "restaurant", status: "skipped" };
        }
        let tablesRefused = false;
        if (tables.length > 0 && firstBranchId) {
          try {
            // Re-read so a retry adds only the tables that are missing.
            const existing = new Set(
              (await fetchTables(firstBranchId)).map((table) =>
                table.name.trim().toLowerCase(),
              ),
            );
            for (const name of tables) {
              if (existing.has(name.toLowerCase())) {
                continue;
              }
              await createTable({ branchId: firstBranchId, name });
            }
          } catch (tablesError) {
            // As with the menu below: a refused table must not strand a new shop mid-setup.
            tablesRefused = true;
            warnings.push(
              `${
                tablesError instanceof Error
                  ? tablesError.message
                  : "The tables could not be saved."
              } Add your tables from Floor, under Tables.`,
            );
          }
        }
        if (stations.length === 0 && dishes.length === 0) {
          return { phase: "restaurant", status: tablesRefused ? "skipped" : "done" };
        }
        try {
          // Re-read so a retry after a partial failure does not duplicate a station or a dish.
          const menu = await fetchMenu();
          const stationIdByName = new Map(
            menu.stations.map((station) => [
              station.name.trim().toLowerCase(),
              station.id,
            ]),
          );
          for (const name of stations) {
            const key = name.toLowerCase();
            if (stationIdByName.has(key)) {
              continue;
            }
            const created = await createStation(name);
            stationIdByName.set(key, created.id);
          }
          // Every dish goes to the first station the owner named — never to whichever station
          // the server lists first, which is alphabetical and differs on a retry.
          const firstStationId =
            (stations[0] ? stationIdByName.get(stations[0].toLowerCase()) : null) ??
            menu.stations[0]?.id ??
            null;
          const itemIdByName = new Map(
            menu.items.map((item) => [item.name.trim().toLowerCase(), item.id]),
          );
          for (const [index, dish] of dishes.entries()) {
            const key = dish.name.toLowerCase();
            if (itemIdByName.has(key)) {
              continue;
            }
            const created = await createMenuItem({
              name: dish.name,
              kind: "DISH",
              price: dish.price,
              stationId: firstStationId,
              // Keep the order the owner typed them in on the counter's menu.
              sortOrder: index,
            });
            itemIdByName.set(key, created.id);
          }
          await attachFoodDishPictures(itemIdByName, opts.foodMenuPictures, warnings);
        } catch (restaurantError) {
          // The menu endpoints can refuse (the restaurant flag off, the station cap reached).
          // That must not leave a new shop stuck at the shop-line step: the kitchen and dishes
          // can still be added from Menu, so say so and carry on.
          warnings.push(
            `${
              restaurantError instanceof Error
                ? restaurantError.message
                : "The kitchen and first dishes could not be saved."
            } Add the kitchen and dishes from Menu.`,
          );
          return { phase: "restaurant", status: "skipped" };
        }
        return { phase: "restaurant", status: "done" };
      },
    },
    {
      id: "branding",
      run: async () => {
        const displayName =
          answers.displayName.trim() || opts.business?.name?.trim() || "";
        const brandingPatch: {
          displayName?: string;
          primaryColor?: string;
          accentColor?: string;
        } = {};
        if (displayName) {
          brandingPatch.displayName = displayName;
        }
        if (answers.primaryColor.trim()) {
          brandingPatch.primaryColor = answers.primaryColor.trim();
        }
        if (answers.accentColor.trim()) {
          brandingPatch.accentColor = answers.accentColor.trim();
        }
        if (Object.keys(brandingPatch).length > 0) {
          await updateMyBranding(brandingPatch);
        }
        return { phase: "branding", status: "done" };
      },
    },
    {
      id: "logo",
      run: async () => {
        const businessId = opts.business?.id?.trim();
        if (!businessId) {
          return { phase: "logo", status: "skipped" };
        }
        if (
          opts.logoFile &&
          opts.logoDarkFile &&
          opts.faviconFile &&
          opts.ogImageFile
        ) {
          await uploadMyBrandingAssetKit(
            {
              light: opts.logoFile,
              dark: opts.logoDarkFile,
              favicon: opts.faviconFile,
              og: opts.ogImageFile,
              appIcon: opts.appIconFile ?? undefined,
            },
            businessId,
          );
          return { phase: "logo", status: "done" };
        }
        if (opts.logoFile && opts.logoDarkFile) {
          await uploadMyBrandingLogoPair(
            opts.logoFile,
            opts.logoDarkFile,
            businessId,
          );
        } else if (opts.logoFile) {
          await uploadMyBrandingLogo(opts.logoFile, businessId);
        } else if (opts.logoDarkFile) {
          await uploadMyBrandingLogoDark(opts.logoDarkFile, businessId);
        }
        if (opts.faviconFile) {
          await uploadMyBrandingFavicon(opts.faviconFile, businessId);
        }
        if (opts.appIconFile) {
          await uploadMyBrandingAppIcon(opts.appIconFile, businessId);
        }
        if (opts.ogImageFile) {
          await uploadMyBrandingOgImage(opts.ogImageFile, businessId);
        }
        if (
          opts.logoFile ||
          opts.logoDarkFile ||
          opts.faviconFile ||
          opts.appIconFile ||
          opts.ogImageFile
        ) {
          return { phase: "logo", status: "done" };
        }
        return { phase: "logo", status: "skipped" };
      },
    },
    {
      id: "phone",
      run: async () => {
        const raw = answers.ownerPhone?.trim();
        if (!raw) {
          return { phase: "phone", status: "skipped" };
        }
        const phone = normalizeOwnerPhone(raw, opts.business?.countryCode);
        await updateMe({ phone });
        return { phase: "phone", status: "done" };
      },
    },
  ]);

  if (failedPhase) {
    return { firstBranchId, phases, failedPhase, error, completed: false, warnings };
  }

  const storeThemeId = normalizeStoreThemeId(
    answers.storeThemeId || DEFAULT_STORE_THEME_ID,
  );
  const landingTemplateId = normalizeLandingTemplateId(
    answers.landingTemplateId || DEFAULT_LANDING_TEMPLATE_ID,
  );
  try {
    // Configure-shop is applied, but onboarding stays active until the shelf
    // has sellable stock (or an explicit later completion). Marking completed
    // here left shops "done" with an empty catalog.
    await patchOnboardingState({
      status: "active",
      step: 8,
      answers: {
        branchCount: answers.branchCount,
        branchLocalities: answers.branchLocalities,
        storeTypes: answers.storeTypes,
        selectedDepartments: answers.selectedDepartments,
        onlineStore: answers.onlineStore,
        storeThemeId,
        landingTemplateId,
        displayName: answers.displayName.trim(),
        primaryColor: answers.primaryColor.trim(),
        accentColor: answers.accentColor.trim(),
        ownerPhone: answers.ownerPhone
          ? normalizeOwnerPhone(answers.ownerPhone, opts.business?.countryCode)
          : undefined,
      },
    });
  } catch (finalizeError) {
    return {
      firstBranchId,
      phases,
      failedPhase: null,
      error:
        finalizeError instanceof Error
          ? finalizeError.message
          : "Could not finish setup.",
      completed: false,
      warnings,
    };
  }

  return {
    firstBranchId,
    phases,
    failedPhase: null,
    error: null,
    completed: true,
    warnings,
  };
}
