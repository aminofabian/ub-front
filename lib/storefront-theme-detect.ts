/** Client-only: true when the active storefront shell uses this theme id. */
export function isActiveStoreTheme(themeId: string): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(
    document.querySelector(`[data-store-theme-id="${themeId}"]`),
  );
}

export function isComilmartStoreTheme(): boolean {
  return isActiveStoreTheme("comilmart");
}

export function isBlankDropStoreTheme(): boolean {
  return isActiveStoreTheme("blank-drop");
}

export function isDailyGazetteStoreTheme(): boolean {
  return isActiveStoreTheme("daily-gazette");
}

export function isMizuSpringsStoreTheme(): boolean {
  return isActiveStoreTheme("mizu-springs");
}

export function isButcherBoardStoreTheme(): boolean {
  return isActiveStoreTheme("butcher-board");
}

export function isBeautyEditStoreTheme(): boolean {
  return isActiveStoreTheme("beauty-edit");
}

export function isSoftVitrineStoreTheme(): boolean {
  return isActiveStoreTheme("soft-vitrine");
}

export function isZetuStoreTheme(): boolean {
  return isActiveStoreTheme("zetu");
}

export function isGrainBowlStoreTheme(): boolean {
  return isActiveStoreTheme("grain-bowl");
}
