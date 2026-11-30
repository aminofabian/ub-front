import { describe, expect, test } from "bun:test";

import { pickShopPreviewBase } from "./storefront-preview";

const platformHosts = ["kiosk.ke", "www.kiosk.ke", "localhost"];

describe("pickShopPreviewBase", () => {
  test("a merchant on their own domain previews on that domain", () => {
    expect(
      pickShopPreviewBase({
        currentOrigin: "https://palmart.co.ke",
        platformHosts,
        primaryDomainUrl: "https://palmart.co.ke",
        slugUrl: "https://palmart.kiosk.ke",
      }),
    ).toBe("https://palmart.co.ke");
  });

  test("a merchant on the slug host previews there", () => {
    expect(
      pickShopPreviewBase({
        currentOrigin: "https://duka.kiosk.ke",
        platformHosts,
        slugUrl: "https://duka.kiosk.ke",
      }),
    ).toBe("https://duka.kiosk.ke");
  });

  test("on the platform host, the primary domain wins over the slug host", () => {
    expect(
      pickShopPreviewBase({
        currentOrigin: "https://kiosk.ke",
        platformHosts,
        primaryDomainUrl: "https://palmart.co.ke/",
        slugUrl: "https://palmart.kiosk.ke",
      }),
    ).toBe("https://palmart.co.ke");
  });

  test("with nothing better, the slug host", () => {
    expect(
      pickShopPreviewBase({
        currentOrigin: "http://localhost:3100",
        platformHosts,
        slugUrl: "http://duka.localhost:3100",
      }),
    ).toBe("http://duka.localhost:3100");
    expect(pickShopPreviewBase({ platformHosts })).toBe("");
  });
});
