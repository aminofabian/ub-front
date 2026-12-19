import { ApiRequestError } from "@/lib/api";
import { isItemNotFoundProblem } from "@/lib/problem";

/** True when the catalog/purchasing API says this item id is gone. */
export function isMissingCatalogItemError(error: unknown): boolean {
  if (error instanceof ApiRequestError && isItemNotFoundProblem(error.payload)) {
    return true;
  }
  if (!(error instanceof Error)) {
    return false;
  }
  return error.message.trim().toLowerCase() === "item not found";
}

export function missingReceiveItemMessage(name: string): string {
  const label = name.trim() || "A product";
  return `${label} is no longer in the catalog. Remove it from the manifest and try again.`;
}

export function removedMissingReceiveItemsMessage(
  names: readonly string[],
): string {
  const labels = names.map((n) => n.trim()).filter(Boolean);
  if (labels.length === 1) {
    return `${labels[0]} is no longer in the catalog and was removed from the manifest.`;
  }
  if (labels.length > 1) {
    return `${labels.length} products are no longer in the catalog and were removed from the manifest.`;
  }
  return "A product is no longer in the catalog and was removed from the manifest.";
}
