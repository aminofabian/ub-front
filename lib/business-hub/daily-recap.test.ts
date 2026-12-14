import { describe, expect, it } from "bun:test";

import { buildRecapShareText, whatsAppShareUrl } from "./daily-recap";

describe("buildRecapShareText", () => {
  it("names the shop, the day, the figure, and the story", () => {
    expect(
      buildRecapShareText({
        shopName: "Palmart",
        dateLabel: "Mon 14 Dec",
        amountLine: "Today so far: Ksh 5,435",
        story:
          "Today's sales are still building. The strongest day in this window was 3 Dec, Ksh 32,106.",
      }),
    ).toBe(
      [
        "Palmart — Mon 14 Dec",
        "Today so far: Ksh 5,435",
        "Today's sales are still building. The strongest day in this window was 3 Dec, Ksh 32,106.",
      ].join("\n"),
    );
  });

  it("drops a blank shop name", () => {
    expect(
      buildRecapShareText({
        shopName: "  ",
        dateLabel: "Mon 14 Dec",
        amountLine: "Today so far: Ksh 5,435",
        story: "Today's sales are still building.",
      }).startsWith("Mon 14 Dec"),
    ).toBe(true);
  });
});

describe("whatsAppShareUrl", () => {
  it("puts the recap in the WhatsApp text", () => {
    const url = whatsAppShareUrl("Today so far: Ksh 5,435");
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(url)).toContain("Ksh 5,435");
  });
});
