import { describe, expect, it } from "vitest";
import { fromGeocoderComponents, fromPlaceComponents, parseComponents } from "./google-maps";

const parts = (...pairs: [string, string][]) => pairs.map(([type, long]) => ({ long, short: long, types: [type] }));

describe("parseComponents", () => {
  it("reads pincode, city, state and area", () => {
    expect(
      parseComponents(
        parts(["sublocality_level_1", "Park Street"], ["locality", "Kolkata"], ["administrative_area_level_1", "West Bengal"], ["postal_code", "700016"]),
      ),
    ).toEqual({ pincode: "700016", city: "Kolkata", state: "West Bengal", area: "Park Street" });
  });

  it("falls back to the district when there is no locality", () => {
    expect(parseComponents(parts(["administrative_area_level_2", "Nadia"], ["administrative_area_level_1", "West Bengal"])).city).toBe("Nadia");
  });

  it("ignores a postal code that is not a valid Indian pincode", () => {
    expect(parseComponents(parts(["postal_code", "012345"])).pincode).toBeNull();
    expect(parseComponents(parts(["postal_code", "7000"])).pincode).toBeNull();
  });

  it("accepts a pincode written with a space", () => {
    expect(parseComponents(parts(["postal_code", "700 016"])).pincode).toBe("700016");
  });

  it("returns nothing for an empty result", () => {
    expect(parseComponents([])).toEqual({ pincode: null, city: null, state: null, area: null });
  });
});

describe("component shapes", () => {
  it("reads both the new Places fields and the Geocoder fields", () => {
    expect(fromPlaceComponents([{ longText: "Kolkata", shortText: "KOL", types: ["locality"] }])).toEqual([
      { long: "Kolkata", short: "KOL", types: ["locality"] },
    ]);
    expect(fromGeocoderComponents([{ long_name: "Kolkata", short_name: "KOL", types: ["locality"] }])).toEqual([
      { long: "Kolkata", short: "KOL", types: ["locality"] },
    ]);
    expect(fromPlaceComponents([{ longText: null, types: [] }])[0]!.long).toBe("");
  });
});