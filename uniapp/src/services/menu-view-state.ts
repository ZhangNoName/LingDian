import type { MenuViewModel } from "./catalog";

export type MenuViewState = "loading" | "ready" | "empty" | "error";

export function visibleSections(menu: MenuViewModel | null, limit: number) {
  if (!menu) return [];
  const sections = [];
  for (const category of menu.categories) {
    if (category.start >= limit) break;
    sections.push({ category, products: menu.products.slice(category.start, Math.min(category.end, limit)) });
  }
  return sections;
}

export type SectionOffset = { id: string; top: number };

export function categoryAtScroll(offsets: SectionOffset[], top: number, maxTop: number, loadedAll: boolean) {
  if (!offsets.length) return "";
  if (loadedAll && maxTop > 12 && top >= maxTop - 12) return offsets[offsets.length - 1].id;
  // Find the last heading at or above the content edge, allowing for the title's top inset.
  let left = 0;
  let right = offsets.length;
  while (left + 1 < right) {
    const mid = Math.floor((left + right) / 2);
    if (offsets[mid].top <= top + 16) left = mid;
    else right = mid;
  }
  return offsets[left].id;
}

export function resolveMenuViewState(input: {
  loading: boolean;
  failed: boolean;
  sectionCount: number;
}): MenuViewState {
  if (input.loading) {
    return "loading";
  }

  if (input.failed) {
    return "error";
  }

  if (input.sectionCount === 0) {
    return "empty";
  }

  return "ready";
}
