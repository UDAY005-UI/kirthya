export interface LatLng {
  lat: number;
  lng: number;
}

export interface ParsedAddress {
  pincode: string | null;
  city: string | null;
  state: string | null;
  area: string | null;
}

export interface PickedLocation extends ParsedAddress, LatLng {
  formatted: string | null;
}

interface Component {
  long: string;
  short: string;
  types: string[];
}

type PlaceComponent = { longText?: string | null; shortText?: string | null; types: string[] };
type GeocoderComponent = { long_name: string; short_name: string; types: string[] };

export const fromPlaceComponents = (list: PlaceComponent[]): Component[] =>
  list.map((c) => ({ long: c.longText ?? "", short: c.shortText ?? "", types: c.types }));

export const fromGeocoderComponents = (list: GeocoderComponent[]): Component[] =>
  list.map((c) => ({ long: c.long_name, short: c.short_name, types: c.types }));

export function parseComponents(components: Component[]): ParsedAddress {
  const find = (...types: string[]): string | null => {
    for (const type of types) {
      const hit = components.find((c) => c.types.includes(type));
      if (hit?.long) return hit.long;
    }
    return null;
  };

  const digits = (find("postal_code") ?? "").replace(/\s+/g, "");
  return {
    pincode: /^[1-9][0-9]{5}$/.test(digits) ? digits : null,
    city: find("locality", "administrative_area_level_3", "administrative_area_level_2"),
    state: find("administrative_area_level_1"),
    area: find("sublocality_level_1", "sublocality", "neighborhood"),
  };
}

export class MapsUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MapsUnavailableError";
  }
}

export const isMapsConfigured = (): boolean => Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);

const hasMaps = (): boolean =>
  typeof (window as unknown as { google?: { maps?: { importLibrary?: unknown } } }).google?.maps?.importLibrary === "function";

let scriptPromise: Promise<void> | null = null;

function loadScript(): Promise<void> {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!key) return Promise.reject(new MapsUnavailableError("Google Maps is not configured"));
  if (hasMaps()) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key, v: "weekly", loading: "async", region: "IN", language: "en" })}`;
    script.async = true;
    script.onload = () => (hasMaps() ? resolve() : reject(new MapsUnavailableError("Google Maps did not start")));
    script.onerror = () => {
      script.remove();
      reject(new MapsUnavailableError("Could not load Google Maps"));
    };
    document.head.appendChild(script);
  });
  scriptPromise.catch(() => {
    scriptPromise = null;
  });
  return scriptPromise;
}

export async function loadPlacesLibrary(): Promise<google.maps.PlacesLibrary> {
  await loadScript();
  return (await google.maps.importLibrary("places")) as google.maps.PlacesLibrary;
}

export async function loadMapLibraries(): Promise<{ maps: google.maps.MapsLibrary; marker: google.maps.MarkerLibrary }> {
  await loadScript();
  const [maps, marker] = await Promise.all([google.maps.importLibrary("maps"), google.maps.importLibrary("marker")]);
  return { maps: maps as google.maps.MapsLibrary, marker: marker as google.maps.MarkerLibrary };
}

let geocoderPromise: Promise<google.maps.Geocoder> | null = null;

function getGeocoder(): Promise<google.maps.Geocoder> {
  geocoderPromise ??= loadScript()
    .then(() => google.maps.importLibrary("geocoding"))
    .then((lib) => new (lib as google.maps.GeocodingLibrary).Geocoder());
  geocoderPromise.catch(() => {
    geocoderPromise = null;
  });
  return geocoderPromise;
}

export async function geocodePincode(pincode: string): Promise<{ city: string | null; state: string | null } | null> {
  try {
    const geocoder = await getGeocoder();
    const { results } = await geocoder.geocode({ componentRestrictions: { country: "IN", postalCode: pincode } });
    const parsed = parseComponents(fromGeocoderComponents(results[0]?.address_components ?? []));
    return parsed.city || parsed.state ? { city: parsed.city, state: parsed.state } : null;
  } catch {
    return null;
  }
}

export async function reverseGeocode(point: LatLng): Promise<(ParsedAddress & { formatted: string | null }) | null> {
  try {
    const geocoder = await getGeocoder();
    const { results } = await geocoder.geocode({ location: point });
    if (results.length === 0) return null;
    const parsed = results.map((r) => parseComponents(fromGeocoderComponents(r.address_components)));
    const pick = <K extends keyof ParsedAddress>(key: K): ParsedAddress[K] | null =>
      (parsed.map((p) => p[key]).find(Boolean) as ParsedAddress[K] | undefined) ?? null;

    return { pincode: pick("pincode"), city: pick("city"), state: pick("state"), area: pick("area"), formatted: results[0]?.formatted_address ?? null };
  } catch {
    return null;
  }
}

export async function completeLocation(picked: PickedLocation): Promise<PickedLocation> {
  if (picked.pincode && picked.city && picked.state) return picked;
  const found = await reverseGeocode(picked);
  if (!found) return picked;
  return {
    ...picked,
    pincode: picked.pincode ?? found.pincode,
    city: picked.city ?? found.city,
    state: picked.state ?? found.state,
    area: picked.area ?? found.area,
    formatted: picked.formatted ?? found.formatted,
  };
}