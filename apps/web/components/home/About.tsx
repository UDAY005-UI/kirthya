"use client";

import { MotionValue, motion, useInView, useMotionValue, useSpring, useTransform } from "framer-motion";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

type Box = { left: number; top: number; width: number; height: number; opacity: number };

const IMAGES = {
  first: "https://res.cloudinary.com/dthpzuhja/image/upload/v1798309636/1_smgvjm.png",
  second: "https://res.cloudinary.com/dthpzuhja/image/upload/v1798309636/4_psggew.png",
  third: "https://res.cloudinary.com/dthpzuhja/image/upload/v1798309638/3_dhim7h.png",
};

const HOLD_SCREENS = 0;
const RADIUS = 12;

function makeBox(left: number, top: number, height: number, opacity: number): Box {
  return { left: left, top: top, width: height * 0.75, height: height, opacity: opacity };
}

function makeSpots(screenWidth: number, screenHeight: number) {
  const isSmall = screenWidth < 1024;
  const stage = screenHeight;
  let large = stage * 0.88;
  let side = stage * 0.15;
  let textSpace = 170;
  if (isSmall) {
    large = Math.min(stage * 0.72, (screenWidth * 0.86) / 0.75);
    side = stage * 0.11;
    textSpace = 230;
  }

  const largeWidth = large * 0.75;
  const sideWidth = side * 0.75;
  const centerLeft = (screenWidth - largeWidth) / 2;
  const centerTop = (stage - large) / 2;
  const short = Math.min(large, stage - textSpace - centerTop);

  let leftSide = centerLeft - sideWidth - 10;
  let rightSide = centerLeft + largeWidth + 10;
  let lowTop = centerTop + large - side;
  let highTop = centerTop;
  if (isSmall) {
    leftSide = 16;
    rightSide = screenWidth - sideWidth - 16;
    lowTop = stage - side - 8;
    highTop = 8;
  }

  return {
    seed: makeBox(rightSide + sideWidth / 2, lowTop + side / 2, 0, 0),
    low: makeBox(rightSide, lowTop, side, 1),
    center: makeBox(centerLeft, centerTop, large, 1),
    high: makeBox(leftSide, highTop, side, 1),
    raised: makeBox((screenWidth - short * 0.75) / 2, centerTop, short, 1),
  };
}

function Slide({ src, alt, progress, stops, boxes, base }: { src: string; alt: string; progress: MotionValue<number>; stops: number[]; boxes: Box[]; base: Box }) {
  const x = useTransform(progress, stops, boxes.map((box) => box.left));
  const y = useTransform(progress, stops, boxes.map((box) => box.top));
  const scale = useTransform(progress, stops, boxes.map((box) => box.height / base.height));
  const opacity = useTransform(progress, stops, boxes.map((box) => box.opacity));
  const borderRadius = useTransform(scale, (value) => RADIUS / Math.max(value, 0.01));

  return (
    <motion.div
      className="absolute left-0 top-0 overflow-hidden will-change-transform"
      style={{ x, y, scale, opacity, borderRadius, originX: 0, originY: 0, width: base.width, height: base.height }}
    >
      <Image src={src} alt={alt} fill sizes="(max-width: 1023px) 86vw, 45vw" className="object-cover" />
    </motion.div>
  );
}

export default function About() {
  const sectionRef = useRef<HTMLElement>(null);
  const [screen, setScreen] = useState({ width: 0, height: 0 });
  const [mode, setMode] = useState("before");
  const entered = useInView(sectionRef, { margin: "0px 0px -90% 0px" });
  const progress = useMotionValue(0);
  const smooth = useSpring(progress, { stiffness: 300, damping: 35, mass: 0.2, restDelta: 0.0005 });
  const headingOpacity = useTransform(smooth, [0.05, 0.1], [1, 0]);
  const headingY = useTransform(smooth, [0.05, 0.1], [0, -40]);
  const textOpacity = useTransform(smooth, [0.9, 1], [0, 1]);
  const firstOpacity = useTransform(smooth, [0.4, 0.52], [1, 0]);
  const secondOpacity = useTransform(smooth, [0.68, 0.8], [1, 0]);
  const textY = useTransform(smooth, [0.9, 1], [40, 0]);

  useEffect(() => {
    const onScroll = () => {
      const section = sectionRef.current;
      if (!section) return;
      const rect = section.getBoundingClientRect();
      const hold = window.innerHeight * HOLD_SCREENS;
      const distance = rect.height - window.innerHeight - hold;
      const lead = window.innerHeight * 0.4;
      progress.set(Math.min(1, Math.max(0, (lead - rect.top) / (distance + lead))));
      if (rect.top > 0) {
        setMode("before");
      } else if (rect.bottom < window.innerHeight) {
        setMode("after");
      } else {
        setMode("pinned");
      }
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [progress]);

  useEffect(() => {
    const measure = () => setScreen({ width: document.documentElement.clientWidth, height: window.innerHeight });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const spot = makeSpots(screen.width, screen.height);
  const isSmall = screen.width < 1024;

  const firstHidden = isSmall ? { opacity: 0, scale: 0 } : { opacity: 0, x: 80, y: 80 };
  const firstShown = isSmall ? { opacity: 1, scale: 1 } : { opacity: 1, x: 0, y: 0 };

  let pin = "absolute top-0";
  if (mode === "pinned") {
    pin = "fixed top-0 z-10";
  } else if (mode === "after") {
    pin = "absolute bottom-0";
  }

  return (
    <section ref={sectionRef} className="relative h-[600svh] w-full bg-[#EBE9DF]">
      <div className={pin + " left-0 h-svh w-full overflow-hidden bg-[#EBE9DF]"}>
        <div key={screen.width + "x" + screen.height} className="absolute inset-0">
          <motion.div
            className="absolute inset-x-0 top-[12%]"
            initial={{ opacity: 0, y: 60 }}
            animate={entered ? { opacity: 1, y: 0 } : { opacity: 0, y: 60 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          >
            <motion.h1
              className="whitespace-nowrap text-center font-joan text-xl tracking-widest text-[#292929] md:text-3xl lg:text-4xl"
              style={{ opacity: headingOpacity, y: headingY }}
            >
              OUR REFINED HERITAGE
            </motion.h1>
          </motion.div>

          {screen.width > 0 && (
            <>
              <motion.div
                className="absolute inset-0"
                style={{ originX: `${spot.seed.left}px`, originY: `${spot.seed.top}px` }}
                initial={firstHidden}
                animate={entered ? firstShown : firstHidden}
                transition={{ duration: 0.6, ease: "easeOut" }}
              >
                <motion.div className="absolute inset-0" style={{ opacity: firstOpacity }}>
                  <Slide
                    src={IMAGES.first}
                    alt="Kirthya dress collection"
                    progress={smooth}
                    stops={[0, 0.01, 0.27, 0.28, 0.55]}
                    boxes={[spot.low, spot.low, spot.center, spot.center, spot.high]}
                    base={spot.center}
                  />
                </motion.div>
              </motion.div>
              <motion.div className="absolute inset-0" style={{ opacity: secondOpacity }}>
                <Slide
                  src={IMAGES.second}
                  alt="Kirthya fashion collection"
                  progress={smooth}
                  stops={[0, 0.28, 0.55, 0.56, 0.83]}
                  boxes={[spot.seed, spot.seed, spot.center, spot.center, spot.high]}
                  base={spot.center}
                />
              </motion.div>
              <Slide
                src={IMAGES.third}
                alt="Kirthya heritage collection"
                progress={smooth}
                stops={[0, 0.56, 0.83, 0.85, 0.94]}
                boxes={[spot.seed, spot.seed, spot.center, spot.center, spot.raised]}
                base={spot.center}
              />
            </>
          )}

          <motion.p
            className={`absolute inset-x-0 mx-auto w-[88%] text-center font-[family-name:var(--yaldevi-font)] text-sm font-light leading-relaxed text-[#292929]/90 md:w-[60%] lg:text-lg ${isSmall ? "" : "bottom-4"}`}
            style={{ opacity: textOpacity, y: textY, top: isSmall ? spot.raised.top + spot.raised.height + 16 : undefined }}
          >
            Kirthya began with a vision to blend the beauty of traditional fashion with contemporary style. Today, it is a
            brand that celebrates femininity, individuality and elegance. Our journey is shaped by a love for distinctive
            designs and the belief that true style reflects one&apos;s identity.
          </motion.p>
        </div>
      </div>
    </section>
  );
}