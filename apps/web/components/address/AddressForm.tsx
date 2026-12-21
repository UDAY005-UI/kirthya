"use client";

import { isValidPincode, type AddressInput } from "@repo/shared";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  emptyAddressValues,
  validateAddress,
  type AddressErrors,
  type AddressFormValues,
} from "../../lib/address-form";
import { geocodePincode, isMapsConfigured, type PickedLocation } from "../../lib/google-maps";
import { checkServiceability, deliveryEstimate } from "../../lib/serviceability";
import styles from "./address.module.css";
import MapPicker from "./MapPicker";

const DEBOUNCE_MS = 400;

type Delivery =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "ok"; estimate: string | null }
  | { status: "blocked" }
  | { status: "unknown" };

interface Props {
  initial?: AddressFormValues;
  submitLabel?: string;
  onSubmit: (data: AddressInput) => Promise<string | null>;
  onCancel?: () => void;
}

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <span className={styles.hint}>{hint}</span>}
      {error && <span className={styles.error}>{error}</span>}
    </div>
  );
}

export default function AddressForm({ initial, submitLabel = "Save address", onSubmit, onCancel }: Props) {
  const [values, setValues] = useState<AddressFormValues>(initial ?? emptyAddressValues());
  const [errors, setErrors] = useState<AddressErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [delivery, setDelivery] = useState<Delivery>({ status: "idle" });
  const [locked, setLocked] = useState(false);
  const pickedPincode = useRef(initial?.pincode ?? "");
  const showMap = isMapsConfigured();
  const defaultLocked = Boolean(initial?.isDefault);

  function set<K extends keyof AddressFormValues>(key: K, value: AddressFormValues[K]): void {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => {
      if (!(key in e)) return e;
      const next = { ...e };
      delete next[key];
      return next;
    });
  }

  function onPincodeChange(raw: string): void {
    const pincode = raw.replace(/\D/g, "").slice(0, 6);
    setLocked(false);
    setValues((v) => {
      const moved = pincode !== pickedPincode.current;
      return { ...v, pincode, ...(moved ? { lat: null, lng: null, formatted: "" } : {}) };
    });
    setErrors((e) => ({ ...e, pincode: undefined }));
  }

  function onMapPick(p: PickedLocation): void {
    pickedPincode.current = p.pincode ?? "";
    setValues((v) => ({
      ...v,
      lat: p.lat,
      lng: p.lng,
      formatted: p.formatted ?? "",
      pincode: p.pincode ?? v.pincode,
      area: p.area ?? v.area,
      city: p.city ?? v.city,
      state: p.state ?? v.state,
    }));
    setErrors({});
  }

  useEffect(() => {
    if (!isValidPincode(values.pincode)) {
      setDelivery({ status: "idle" });
      return;
    }

    const pincode = values.pincode;
    let current = true;
    setDelivery({ status: "checking" });

    const timer = setTimeout(() => {
      void (async () => {
        const [service, place] = await Promise.allSettled([
          checkServiceability(pincode),
          showMap ? geocodePincode(pincode) : Promise.resolve(null),
        ]);
        if (!current) return;

        if (service.status === "fulfilled") {
          setDelivery(service.value.serviceable ? { status: "ok", estimate: deliveryEstimate(service.value) } : { status: "blocked" });
        } else {
          setDelivery({ status: "unknown" });
        }

        if (place.status === "fulfilled" && place.value) {
          const { city, state } = place.value;
          setValues((v) => ({ ...v, city: city ?? v.city, state: state ?? v.state }));
          setLocked(Boolean(city && state));
        }
      })();
    }, DEBOUNCE_MS);

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [values.pincode, showMap]);

  async function handleSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setFormError(null);

    if (delivery.status === "blocked") {
      setErrors({ pincode: "We do not deliver to this pincode yet" });
      return;
    }
    const result = validateAddress(values);
    if (!result.ok) {
      setErrors(result.errors);
      setFormError("Please fix the highlighted fields.");
      return;
    }

    setSaving(true);
    try {
      const message = await onSubmit(result.data);
      if (message) setFormError(message);
    } catch {
      setFormError("Could not save the address. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={styles.form} noValidate>
      {showMap && <MapPicker value={values.lat !== null && values.lng !== null ? { lat: values.lat, lng: values.lng } : null} onPick={onMapPick} />}

      <div className={styles.grid}>
        <Field id="receiverName" label="Receiver name" error={errors.receiverName}>
          <input id="receiverName" autoComplete="name" className={styles.input} value={values.receiverName} onChange={(e) => set("receiverName", e.target.value)} />
        </Field>
        <Field id="receiverPhone" label="Mobile number" error={errors.receiverPhone} hint="The courier will call this number">
          <input id="receiverPhone" type="tel" inputMode="tel" autoComplete="tel-national" className={styles.input} value={values.receiverPhone} onChange={(e) => set("receiverPhone", e.target.value)} />
        </Field>
      </div>

      <div className={styles.grid}>
        <Field id="house" label="House / flat no." error={errors.house}>
          <input id="house" autoComplete="address-line1" className={styles.input} value={values.house} onChange={(e) => set("house", e.target.value)} />
        </Field>
        <Field id="street" label="Building / street" error={errors.street}>
          <input id="street" autoComplete="address-line2" className={styles.input} value={values.street} onChange={(e) => set("street", e.target.value)} />
        </Field>
        <Field id="area" label="Area" error={errors.area}>
          <input id="area" className={styles.input} value={values.area} onChange={(e) => set("area", e.target.value)} />
        </Field>
        <Field id="landmark" label="Landmark" error={errors.landmark} hint="Optional, for example near the post office">
          <input id="landmark" className={styles.input} value={values.landmark} onChange={(e) => set("landmark", e.target.value)} />
        </Field>
      </div>

      <div className={styles.grid}>
        <Field id="pincode" label="Pincode" error={errors.pincode}>
          <input
            id="pincode"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={6}
            className={styles.input}
            value={values.pincode}
            onChange={(e) => onPincodeChange(e.target.value)}
          />
          {delivery.status === "checking" && <span className={styles.hint}>Checking delivery…</span>}
          {delivery.status === "ok" && (
            <span className={styles.deliveryOk}>Delivery available{delivery.estimate ? ` · ${delivery.estimate}` : ""}</span>
          )}
          {delivery.status === "blocked" && <span className={styles.deliveryBlocked}>Sorry, we do not deliver to this pincode yet.</span>}
          {delivery.status === "unknown" && (
            <span className={styles.deliveryNote}>We could not check delivery right now. You can still save this address; we check again at checkout.</span>
          )}
        </Field>
        <Field id="city" label="City" error={errors.city} hint={locked ? "Filled from your pincode" : undefined}>
          <input id="city" readOnly={locked} className={styles.input} value={values.city} onChange={(e) => set("city", e.target.value)} />
        </Field>
        <Field id="state" label="State" error={errors.state} hint={locked ? "Filled from your pincode" : undefined}>
          <input id="state" readOnly={locked} className={styles.input} value={values.state} onChange={(e) => set("state", e.target.value)} />
        </Field>
      </div>

      <label className={styles.check}>
        <input type="checkbox" checked={values.isDefault} disabled={defaultLocked} onChange={(e) => set("isDefault", e.target.checked)} />
        Make this my default address
        {defaultLocked && <span className={styles.hint}> (to change it, make another address the default)</span>}
      </label>

      {formError && (
        <p role="alert" className={styles.formError}>
          {formError}
        </p>
      )}

      <div className={styles.footer}>
        <button type="submit" className={styles.button} disabled={saving || delivery.status === "blocked"}>
          {saving ? "Saving…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className={styles.secondary} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}