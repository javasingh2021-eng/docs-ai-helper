import { describe, expect, it } from "vitest";

import { chunkText, locationLabel, splitPages } from "./chunk";

const pageTemplate = (page: number, paragraphs: string[]) =>
  `<<<PAGE ${page}>>>\n\n${paragraphs.join("\n\n")}`;

describe("splitPages", () => {
  it("splits extracted text on page markers", () => {
    const pages = splitPages(`${pageTemplate(1, ["alpha"])}${pageTemplate(3, ["beta"])}`);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toEqual({ page: 1, text: "alpha" });
    expect(pages[1]).toEqual({ page: 3, text: "beta" });
  });

  it("treats marker-less text as page 1", () => {
    expect(splitPages("plain text")).toEqual([{ page: 1, text: "plain text" }]);
    expect(splitPages("   ")).toEqual([]);
  });
});

describe("chunkText", () => {
  it("keeps page numbers, paragraph numbers and section titles", () => {
    const raw =
      pageTemplate(4, ["INTRODUCTION", "Paragraph one about refund windows. Paragraph two continues the policy details."]) +
      pageTemplate(5, ["Eligibility rules apply to every purchase made in the store."]);

    const chunks = chunkText(raw);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks.every((chunk) => chunk.pageNumber === 4 || chunk.pageNumber === 5)).toBe(true);
    // No chunk spans two pages.
    expect(chunks.some((chunk) => chunk.pageNumber === 4)).toBe(true);
    expect(chunks.some((chunk) => chunk.pageNumber === 5)).toBe(true);
    // Paragraph numbering restarts per page and section title is picked up.
    const first = chunks.find((chunk) => chunk.pageNumber === 4)!;
    expect(first.paragraphNumber).toBe(1);
    expect(first.sectionTitle).toBe("INTRODUCTION");
    const last = chunks.find((chunk) => chunk.pageNumber === 5)!;
    expect(last.paragraphNumber).toBe(1);
  });

  it("numbers consecutive paragraphs on the same page", () => {
    const raw = pageTemplate(2, ["First paragraph of text.", "Second paragraph of text.", "Third paragraph of text."]);
    const chunks = chunkText(raw, 40, 10);
    expect(chunks.map((chunk) => chunk.paragraphNumber)).toEqual([1, 2, 3]);
  });

  it("produces sequential global chunk indexes", () => {
    const raw = pageTemplate(1, ["a".repeat(600), "b".repeat(600), "c".repeat(600)]);
    const chunks = chunkText(raw, 300, 50);
    expect(chunks.map((chunk) => chunk.chunkIndex)).toEqual(chunks.map((_, index) => index));
    expect(new Set(chunks.map((chunk) => chunk.totalChunks))).toEqual(new Set([chunks.length]));
  });
});

describe("locationLabel", () => {
  it("formats page and paragraph citations", () => {
    expect(locationLabel(4, 2)).toBe("Page 4, Paragraph 2");
    expect(locationLabel(4, null)).toBe("Page 4");
    expect(locationLabel(null, 2)).toBeNull();
  });
});
