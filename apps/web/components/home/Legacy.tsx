"use client";

import { animate as tween, motion, useInView } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import ProductCard from "../ProductCard";

const products = [
    {
        id: 1,
        name: "THE GLAM",
        price: "8,500",
        fabric: "SILK BLEND",
        image: "https://res.cloudinary.com/dthpzuhja/image/upload/v1797016412/image_5_vwfzwv.png",
    },
    {
        id: 2,
        name: "THE ELEGANCE",
        price: "9,200",
        fabric: "GEORGETTE",
        image: "https://res.cloudinary.com/dthpzuhja/image/upload/v1797016411/image_10_fcaddp.png",
    },
    {
        id: 3,
        name: "THE GLAM",
        price: "8,500",
        fabric: "SILK BLEND",
        image: "https://res.cloudinary.com/dthpzuhja/image/upload/v1797016410/image_8_fgxmko.png",
    },
    {
        id: 4,
        name: "THE SERENE",
        price: "7,800",
        fabric: "CHIFFON",
        image: "https://res.cloudinary.com/dthpzuhja/image/upload/v1797016410/image_8_fgxmko.png",
    },
    {
        id: 5,
        name: "THE ROYALE",
        price: "10,500",
        fabric: "SILK",
        image: "https://res.cloudinary.com/dthpzuhja/image/upload/v1797016411/image_10_fcaddp.png",
    },
];

const COUNT = products.length;
const HALF = COUNT / 2;
const GAP = 12;
const MAX_SCALE = 1;
const CENTER_SHARE = 0.52;
const STOPS = [
    { at: 0, scale: 1 },
    { at: 1, scale: 0.73 },
    { at: 2, scale: 0.48 },
    { at: HALF, scale: 0.42 },
];
const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const getOffset = (index: number, position: number) =>
    ((((index + position + HALF) % COUNT) + COUNT) % COUNT) - HALF;

const getScale = (distance: number) => {
    for (let i = 1; i < STOPS.length; i++) {
        const from = STOPS[i - 1]!;
        const to = STOPS[i]!;

        if (distance <= to.at) {
            const t = (distance - from.at) / (to.at - from.at);
            return from.scale + (to.scale - from.scale) * t;
        }
    }

    return STOPS[STOPS.length - 1]!.scale;
};

const getX = (offset: number, cardWidth: number) => {
    const distance = Math.abs(offset);
    let x = 0;

    for (let i = 0; i < distance; i++) {
        const next = Math.min(i + 1, HALF);
        const step =
            (cardWidth * (getScale(i) + getScale(next))) / 2 + GAP;

        x += step * Math.min(1, distance - i);
    }

    return Math.sign(offset) * x;
};

export default function Legacy() {
    const sectionRef = useRef<HTMLElement>(null);
    const carouselRef = useRef<HTMLDivElement>(null);
    const positionRef = useRef(0);
    const targetRef = useRef(0);
    const animationRef = useRef<number | null>(null);
    const snapRef = useRef<number | null>(null);
    const dragRef = useRef<number | null>(null);

    const [position, setPosition] = useState(0);
    const [size, setSize] = useState({ card: 0, height: 0, track: 0 });
    const [spread, setSpread] = useState(0);

    const fit = size.card ? Math.min(1, (size.track * CENTER_SHARE) / size.card) : 1;
    const cardWidth = size.card * fit;
    const trim = (size.height * (1 - fit)) / 2;

    const entered = useInView(sectionRef, { once: true, amount: 0.05 });

    useEffect(() => {
        if (!entered) return;

        const controls = tween(0, 1, {
            duration: 1.6,
            delay: 0.6,
            ease: EASE,
            onUpdate: setSpread,
        });

        return () => controls.stop();
    }, [entered]);

    const animate = useCallback(() => {
        if (animationRef.current !== null) return;

        const tick = () => {
            const diff = targetRef.current - positionRef.current;
            const done = Math.abs(diff) < 0.001;

            positionRef.current = done
                ? targetRef.current
                : positionRef.current + diff * 0.14;

            setPosition(positionRef.current);

            animationRef.current = done
                ? null
                : requestAnimationFrame(tick);
        };

        animationRef.current = requestAnimationFrame(tick);
    }, []);

    const getStep = useCallback(
        () => (cardWidth ? getX(1, cardWidth) : 300),
        [cardWidth]
    );

    const snap = useCallback(() => {
        targetRef.current = Math.round(targetRef.current);
        animate();
    }, [animate]);

    useEffect(() => {
        const carousel = carouselRef.current;
        const card = carousel?.querySelector("[data-product-card]")?.firstElementChild as HTMLElement | null | undefined;
        if (!carousel || !card) return;

        const observer = new ResizeObserver(() => {
            setSize({ card: card.offsetWidth, height: card.offsetHeight, track: carousel.clientWidth });
        });

        observer.observe(carousel);
        observer.observe(card);

        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        const carousel = carouselRef.current;
        if (!carousel) return;

        const handleWheel = (event: WheelEvent) => {
            const delta =
                event.shiftKey && !event.deltaX
                    ? event.deltaY
                    : event.deltaX;

            if (
                !event.shiftKey &&
                Math.abs(event.deltaX) <= Math.abs(event.deltaY)
            ) {
                return;
            }

            event.preventDefault();
            targetRef.current += delta / getStep();
            animate();

            if (snapRef.current !== null) {
                window.clearTimeout(snapRef.current);
            }

            snapRef.current = window.setTimeout(snap, 140);
        };

        carousel.addEventListener("wheel", handleWheel, {
            passive: false,
        });

        return () => carousel.removeEventListener("wheel", handleWheel);
    }, [animate, getStep, snap]);

    useEffect(() => {
        return () => {
            if (animationRef.current !== null) {
                cancelAnimationFrame(animationRef.current);
                animationRef.current = null;
            }

            if (snapRef.current !== null) {
                window.clearTimeout(snapRef.current);
            }
        };
    }, []);

    const handlePointerDown = (
        event: React.PointerEvent<HTMLDivElement>
    ) => {
        dragRef.current = event.clientX;
        event.currentTarget.setPointerCapture(event.pointerId);
    };

    const handlePointerMove = (
        event: React.PointerEvent<HTMLDivElement>
    ) => {
        if (dragRef.current === null) return;

        targetRef.current +=
            (event.clientX - dragRef.current) / getStep();
        dragRef.current = event.clientX;
        animate();
    };

    const handlePointerEnd = () => {
        if (dragRef.current === null) return;

        dragRef.current = null;
        snap();
    };

    return (
        <section ref={sectionRef} className="w-full overflow-hidden bg-[#EBE9DF] py-8 md:py-12">

            <div className="mb-10 flex flex-col items-center text-center md:mb-12">

                <motion.h1
                    className="font-joan text-3xl tracking-[0.16em] text-[#292929] md:text-4xl"
                    initial={{ opacity: 0, y: 40, letterSpacing: "0.4em" }}
                    animate={entered ? { opacity: 1, y: 0, letterSpacing: "0.16em" } : undefined}
                    transition={{ duration: 1.2, ease: EASE }}
                >
                    KIRTHYA
                </motion.h1>

                <motion.h2
                    className="mt-5 font-linden text-lg tracking-[0.22em] text-[#292929] md:text-2xl"
                    initial={{ opacity: 0, y: 26 }}
                    animate={entered ? { opacity: 1, y: 0 } : undefined}
                    transition={{ duration: 1, delay: 0.25, ease: EASE }}
                >
                    CLASSIC LEGACY
                </motion.h2>

            </div>

            <motion.div
                initial={{ opacity: 0, y: 80, scale: 0.92 }}
                animate={entered ? { opacity: 1, y: 0, scale: 1 } : undefined}
                transition={{ duration: 1.1, delay: 0.2, ease: EASE }}
            >
                <div
                    ref={carouselRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerEnd}
                    onPointerCancel={handlePointerEnd}
                    onDragStart={(event) => event.preventDefault()}
                    className="grid w-full cursor-grab touch-pan-y select-none grid-cols-1 items-center justify-items-center overflow-x-clip active:cursor-grabbing"
                >

                    {products.map((product, index) => {
                        const offset = getOffset(index, position);
                        const distance = Math.abs(offset);
                        const x = getX(offset, cardWidth) * spread;
                        const scale = (1 + (getScale(distance) - 1) * spread) * fit;

                        return (
                            <div
                                key={product.id}
                                data-product-card
                                className="flex items-center justify-center [grid-area:1/1]"
                                style={{
                                    transform: `translateX(${x}px) scale(${scale})`,
                                    marginBlock: -trim,
                                    zIndex: Math.round(100 - distance * 10),
                                    opacity: Math.min(1, (HALF - distance) * 2),
                                }}
                            >
                                <div className="w-max shrink-0 overflow-hidden rounded-[28px]">
                                    <ProductCard
                                        name={product.name}
                                        price={product.price}
                                        fabric={product.fabric}
                                        image={product.image}
                                        scale={MAX_SCALE}
                                    />
                                </div>
                            </div>
                        );
                    })}

                </div>
            </motion.div>

            <motion.div
                className="mx-auto mt-10 max-w-180 px-6 text-center md:mt-12"
                initial={{ opacity: 0, y: 26 }}
                animate={entered ? { opacity: 1, y: 0 } : undefined}
                transition={{ duration: 1, delay: 1.4, ease: EASE }}
            >

                <p className="font-yaldevi font-light text-sm leading-loose tracking-[0.12em] text-[#292929] md:text-lg">
                    Discover pieces that celebrate the beauty of tradition and the art of refined dressing.
                </p>

            </motion.div>

        </section>
    );
}