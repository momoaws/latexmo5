import { describe, expect, it } from "vitest";
import { builtinRefusal } from "../services/ai";
import { berlinUsageDay } from "../services/ai-usage";

describe("built-in AI usage day", () => {
  it("uses the Berlin calendar day rather than UTC", () => {
    expect(berlinUsageDay(new Date("2026-12-21T23:30:00.000Z"))).toBe("2026-12-22");
  });

  it("answers while questions are left and refuses per person and for all accounts together", () => {
    expect(builtinRefusal(39)).toBeNull();
    expect(builtinRefusal(0)).toBeNull();
    expect(builtinRefusal(-1)).toContain("Dein Tageskontingent");
    expect(builtinRefusal(-2)).toContain("Gesamtkontingent für alle Konten");
  });
});
