import { describe, expect, it } from "vitest";
import { categoryAtScroll, resolveMenuViewState } from "./menu-view-state";

describe("menu scroll tracking", () => {
  const sections = [{ id: "a", top: 0 }, { id: "b", top: 300 }, { id: "c", top: 510 }];
  it("follows the closest visible heading, including the first row and partial batches", () => {
    expect(categoryAtScroll([], 0, 0, true)).toBe("");
    expect(categoryAtScroll(sections, -10, 480, false)).toBe("a");
    expect(categoryAtScroll(sections, 283, 480, false)).toBe("a");
    expect(categoryAtScroll(sections, 284, 480, false)).toBe("b");
    expect(categoryAtScroll(sections, 480, 480, false)).toBe("b");
    expect(categoryAtScroll(sections, 480, 480, true)).toBe("c");
    expect(categoryAtScroll(sections, 0, 0, true)).toBe("a");
  });
});

describe("resolveMenuViewState", () => {
  it("prioritizes loading over failure and content", () => {
    expect(
      resolveMenuViewState({ loading: true, failed: true, sectionCount: 2 }),
    ).toBe("loading");
  });

  it("returns error when loading is complete and the menu failed", () => {
    expect(
      resolveMenuViewState({ loading: false, failed: true, sectionCount: 2 }),
    ).toBe("error");
  });

  it("returns empty when the menu has no sections", () => {
    expect(
      resolveMenuViewState({ loading: false, failed: false, sectionCount: 0 }),
    ).toBe("empty");
  });

  it("returns ready when the menu contains sections", () => {
    expect(
      resolveMenuViewState({ loading: false, failed: false, sectionCount: 1 }),
    ).toBe("ready");
  });
});
