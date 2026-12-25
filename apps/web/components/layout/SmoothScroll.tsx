"use client";

import { useReducedMotion } from "framer-motion";
import { ReactLenis } from "lenis/react";
import "lenis/dist/lenis.css";

export default function SmoothScroll({ children }: { children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();

  return (
    <ReactLenis
      root
      options={{
        lerp: 0.08,
        smoothWheel: !reduceMotion,
        anchors: true,
        allowNestedScroll: true,
      }}
    >
      {children}
    </ReactLenis>
  );
}