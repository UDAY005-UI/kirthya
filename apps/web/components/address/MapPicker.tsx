"use client";

import { useEffect, useRef, useState } from "react";
import {
  completeLocation,
  fromPlaceComponents,
  loadMapLibraries,
  loadPlacesLibrary,
  parseComponents,
  reverseGeocode,
  type LatLng,
  type PickedLocation,
} from "../../lib/google-maps";
import styles from "./address.module.css";

const INDIA_CENTER: LatLng = { lat: 22.9734, lng: 78.6569 };

type Status = "loading" | "ready" | "unavailable";

interface Props {
  value: LatLng | null;
  onPick: (location: PickedLocation) => void;
}

interface MapActions {
  show: (point: LatLng) => void;
  pickAt: (point: LatLng) => Promise<void>;
}

type AnyPosition = google.maps.LatLng | google.maps.LatLngLiteral | google.maps.LatLngAltitude | google.maps.LatLngAltitudeLiteral;

function toPoint(position: AnyPosition): LatLng {
  const p = position as { lat: number | (() => number); lng: number | (() => number) };
  return { lat: typeof p.lat === "function" ? p.lat() : p.lat, lng: typeof p.lng === "function" ? p.lng() : p.lng };
}

export default function MapPicker({ value, onPick }: Props) {
  const searchRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const actions = useRef<MapActions | null>(null);
  const initial = useRef(value);
  const onPickRef = useRef(onPick);
  const [status, setStatus] = useState<Status>("loading");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    onPickRef.current = onPick;
  });

  useEffect(() => {
    let cancelled = false;
    let searchElement: HTMLElement | null = null;

    void (async () => {
      try {
        const [places, libs] = await Promise.all([loadPlacesLibrary(), loadMapLibraries()]);
        if (cancelled || !mapRef.current || !searchRef.current) return;

        const start = initial.current;
        const map = new libs.maps.Map(mapRef.current, {
          center: start ?? INDIA_CENTER,
          zoom: start ? 16 : 4,
          mapId: process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID",
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: false,
          gestureHandling: "cooperative",
        });
        const pin = new libs.marker.AdvancedMarkerElement({
          map: start ? map : null,
          position: start ?? INDIA_CENTER,
          gmpDraggable: true,
          title: "Delivery location",
        });

        const show = (point: LatLng): void => {
          map.setCenter(point);
          if ((map.getZoom() ?? 0) < 15) map.setZoom(17);
          pin.position = point;
          pin.map = map;
        };

        const pickAt = async (point: LatLng): Promise<void> => {
          show(point);
          const found = await reverseGeocode(point);
          onPickRef.current({
            ...point,
            formatted: found?.formatted ?? null,
            pincode: found?.pincode ?? null,
            city: found?.city ?? null,
            state: found?.state ?? null,
            area: found?.area ?? null,
          });
        };
        actions.current = { show, pickAt };

        map.addListener("click", (event: google.maps.MapMouseEvent) => {
          if (event.latLng) void pickAt({ lat: event.latLng.lat(), lng: event.latLng.lng() });
        });
        pin.addListener("dragend", () => {
          if (pin.position) void pickAt(toPoint(pin.position));
        });

        const search = new places.PlaceAutocompleteElement({ includedRegionCodes: ["in"] });
        (search as unknown as { placeholder: string }).placeholder = "Search your area, street or landmark";
        search.addEventListener("gmp-select", (event) => {
          void (async () => {
            const { placePrediction } = event as unknown as { placePrediction: google.maps.places.PlacePrediction };
            try {
              const place = placePrediction.toPlace();
              await place.fetchFields({ fields: ["formattedAddress", "location", "addressComponents"] });
              if (!place.location) return;

              const point = { lat: place.location.lat(), lng: place.location.lng() };
              show(point);
              const picked = await completeLocation({
                ...point,
                formatted: place.formattedAddress ?? null,
                ...parseComponents(fromPlaceComponents(place.addressComponents ?? [])),
              });
              onPickRef.current(picked);
              setNotice(null);
            } catch {
              setNotice("We couldn't read that place. Try another search or move the pin.");
            }
          })();
        });
        searchRef.current.appendChild(search);
        searchElement = search;

        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("unavailable");
      }
    })();

    return () => {
      cancelled = true;
      searchElement?.remove();
      actions.current = null;
    };
  }, []);

  useEffect(() => {
    if (value) actions.current?.show(value);
  }, [value?.lat, value?.lng]);

  function locate(): void {
    if (!navigator.geolocation) {
      setNotice("Your browser cannot share your location.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => void actions.current?.pickAt({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setNotice("We couldn't get your location. Search for it or click the map."),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  if (status === "unavailable") {
    return <p className={styles.hint}>Map search is not available right now. Please fill in your address below.</p>;
  }

  return (
    <div className={styles.mapPicker}>
      {status === "loading" && <p className={styles.hint}>Loading map…</p>}
      <div ref={searchRef} className={styles.search} />
      <div ref={mapRef} className={styles.map} aria-label="Map. Click it or drag the pin to set your delivery location." />
      {status === "ready" && (
        <div>
          <button type="button" className={styles.linkButton} onClick={locate}>
            Use my current location
          </button>
        </div>
      )}
      <p className={styles.hint}>Search, click the map or drag the pin. You can correct any detail below.</p>
      {notice && (
        <p role="status" className={styles.error}>
          {notice}
        </p>
      )}
    </div>
  );
}