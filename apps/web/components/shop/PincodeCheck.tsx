"use client";

import { isValidPincode, normalizePincode } from "@repo/shared";
import { useRef, useState } from "react";
import { checkServiceability, deliveryEstimate, type ServiceabilityResult } from "../../lib/serviceability";
import styles from "../address/address.module.css";

type State =
  | { status: "idle" }
  | { status: "invalid" }
  | { status: "checking" }
  | { status: "done"; result: ServiceabilityResult }
  | { status: "error" };

export default function PincodeCheck({ extraDays = 0 }: { extraDays?: number }) {
  const [pincode, setPincode] = useState("");
  const [state, setState] = useState<State>({ status: "idle" });
  const latest = useRef(0);

  async function onCheck(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const pin = normalizePincode(pincode);
    if (!isValidPincode(pin)) {
      setState({ status: "invalid" });
      return;
    }

    const id = ++latest.current;
    setState({ status: "checking" });
    try {
      const result = await checkServiceability(pin);
      if (id === latest.current) setState({ status: "done", result });
    } catch {
      if (id === latest.current) setState({ status: "error" });
    }
  }

  return (
    <form onSubmit={onCheck} className={styles.pincodeCheck} noValidate>
      <label htmlFor="delivery-pincode" className={styles.hint}>
        Check delivery to your pincode
      </label>
      <div className={styles.pincodeRow}>
        <input
          id="delivery-pincode"
          inputMode="numeric"
          maxLength={6}
          placeholder="Pincode"
          className={styles.input}
          value={pincode}
          onChange={(e) => setPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        />
        <button type="submit" className={styles.secondary} disabled={state.status === "checking"}>
          {state.status === "checking" ? "Checking…" : "Check"}
        </button>
      </div>

      {state.status === "invalid" && <span className={styles.error}>Enter a valid 6-digit pincode</span>}
      {state.status === "error" && <span className={styles.deliveryNote}>We could not check this right now. Please try again.</span>}
      {state.status === "done" && state.result.serviceable && (
        <span className={styles.deliveryOk}>
          Delivery available
          {deliveryEstimate(state.result, extraDays) ? ` · ${deliveryEstimate(state.result, extraDays)}` : ""}
        </span>
      )}
      {state.status === "done" && !state.result.serviceable && (
        <span className={styles.deliveryBlocked}>Sorry, we do not deliver to {state.result.pincode} yet.</span>
      )}
    </form>
  );
}