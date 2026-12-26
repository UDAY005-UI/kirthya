"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { animate as tween, motion, useInView } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ProductCard from "../ProductCard";

export type RelatedItem = {
    id: string | number;
    name: string;
    price: string;
    fabric: string;
    image: string;
    href: string;
};

type Props = {
    items: RelatedItem[];
    title?: string;
};

const GAP = 12;
const MAX_SCALE = 1;
const CENTER_SHARE = 0.52;
const TAP_THRESHOLD = 6;
const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

type Stop = { at: number; scale: number };

function createLayout(count: number) {
    const half = count / 2;

    const stops: Stop[] = [
        { at: 0, scale: 1 },
        { at: 1, scale: 0.73 },
        { at: 2, scale: 0.48 },
    ].filter((stop) => stop.at < half);
    stops.push({ at: half, scale: 0.42 });

    const getScale = (distance: number) => {
        for (let i = 1; i < stops.length; i++) {
            const from = stops[i - 1]!;
            const to = stops[i]!;

            if (distance <= to.at) {
                const t = (distance - from.at) / (to.at - from.at);
                return from.scale + (to.scale - from.scale) * t;
            }
        }

        return stops[stops.length - 1]!.scale;
    };

    const getOffset = (index: number, position: number) =>
        ((((index + position + half) % count) + count) % count) - half;

    const getX = (offset: number, cardWidth: number) => {
        const distance = Math.abs(offset);
        let x = 0;

        for (let i = 0; i < distance; i++) {
            const next = Math.min(i + 1, half);
            const step =
                (cardWidth * (getScale(i) + getScale(next))) / 2 + GAP;

            x += step * Math.min(1, distance - i);
        }

        return Math.sign(offset) * x;
    };

    return { half, getScale, getOffset, getX };
}

export default function RelatedProducts({
    items,
    title = "YOU MAY ALSO LIKE",
}: Props) {
    const router = useRouter();
    const count = items.length;
    const layout = useMemo(() => createLayout(Math.max(count, 1)), [count]);
    const { half, getScale, getOffset, getX } = layout;

    const sectionRef = useRef<HTMLElement>(null);
    const carouselRef = useRef<HTMLDivElement>(null);
    const positionRef = useRef(0);
    const targetRef = useRef(0);
    const animationRef = useRef<number | null>(null);
    const snapRef = useRef<number | null>(null);
    const dragRef = useRef<number | null>(null);
    const downXRef = useRef(0);
    const downIndexRef = useRef<number | null>(null);
    const movedRef = useRef(false);

    const [position, setPosition] = useState(0);
    const [size, setSize] = useState({ card: 0, height: 0, track: 0 });
    const [spread, setSpread] = useState(0);

    const fit = size.card ? Math.min(1, (size.track * CENTER_SHARE) / size.card) : 1;
    const cardWidth = size.card * fit;
    const trim = (size.height * (1 - fit)) / 2;

    const entered = useInView(sectionRef, { once: true, amount: 0.35 });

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
        [cardWidth, getX]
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
    }, [count]);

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
        const cardEl = (event.target as HTMLElement).closest<HTMLElement>(
            "[data-index]"
        );

        dragRef.current = event.clientX;
        downXRef.current = event.clientX;
        downIndexRef.current = cardEl ? Number(cardEl.dataset.index) : null;
        movedRef.current = false;
        event.currentTarget.setPointerCapture(event.pointerId);
    };

    const handlePointerMove = (
        event: React.PointerEvent<HTMLDivElement>
    ) => {
        if (dragRef.current === null) return;

        if (Math.abs(event.clientX - downXRef.current) > TAP_THRESHOLD) {
            movedRef.current = true;
        }

        targetRef.current +=
            (event.clientX - dragRef.current) / getStep();
        dragRef.current = event.clientX;
        animate();
    };

    const handlePointerEnd = (
        event: React.PointerEvent<HTMLDivElement>
    ) => {
        if (dragRef.current === null) return;

        dragRef.current = null;

        if (
            event.type === "pointerup" &&
            !movedRef.current &&
            downIndexRef.current !== null
        ) {
            const index = downIndexRef.current;
            const offset = getOffset(index, positionRef.current);

            if (Math.abs(offset) < 0.5) {
                const item = items[index];
                if (item) router.push(item.href);
            } else {
                targetRef.current = Math.round(
                    positionRef.current - offset
                );
                animate();
            }

            downIndexRef.current = null;
            return;
        }

        downIndexRef.current = null;
        snap();
    };

    if (count === 0) return null;

    return (
        <section
            ref={sectionRef}
            aria-label={title}
            className="ml-[calc(50%-50vw)] w-screen overflow-hidden bg-[#4a4f34] pt-10 pb-18 md:pt-14 md:pb-22"
        >
            <motion.h2
                className="mb-8 text-center font-linden text-sm tracking-[0.3em] text-[#EBE9DF] md:mb-12 md:text-lg"
                initial={{ opacity: 0, y: 40, letterSpacing: "0.5em" }}
                animate={entered ? { opacity: 1, y: 0, letterSpacing: "0.3em" } : undefined}
                transition={{ duration: 1.2, ease: EASE }}
            >
                {title}
            </motion.h2>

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
                    {items.map((item, index) => {
                        const offset = getOffset(index, position);
                        const distance = Math.abs(offset);
                        const x = getX(offset, cardWidth) * spread;
                        const scale = (1 + (getScale(distance) - 1) * spread) * fit;

                        return (
                            <div
                                key={item.id}
                                data-product-card
                                data-index={index}
                                className="flex items-center justify-center [grid-area:1/1]"
                                style={{
                                    transform: `translateX(${x}px) scale(${scale})`,
                                    marginBlock: -trim,
                                    zIndex: Math.round(100 - distance * 10),
                                    opacity: Math.min(1, (half - distance) * 2),
                                }}
                            >
                                <div className="w-max shrink-0 overflow-hidden rounded-[28px]">
                                    <ProductCard
                                        name={item.name}
                                        price={item.price}
                                        fabric={item.fabric}
                                        image={item.image}
                                        scale={MAX_SCALE}
                                    />
                                </div>
                            </div>
                        );
                    })}
                </div>
            </motion.div>

            <nav aria-label={title} className="sr-only">
                <ul>
                    {items.map((item) => (
                        <li key={item.id}>
                            <Link href={item.href}>{item.name}</Link>
                        </li>
                    ))}
                </ul>
            </nav>
        </section>
    );
}