"use client";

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
// Scale at distance 0, 1, 2 from the center, and at the wrap point.
const STOPS = [
    { at: 0, scale: 1 },
    { at: 1, scale: 0.73 },
    { at: 2, scale: 0.48 },
    { at: HALF, scale: 0.42 },
];

// Position of a card relative to the center, wrapped into [-HALF, HALF).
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
    const carouselRef = useRef<HTMLDivElement>(null);
    const positionRef = useRef(0);
    const targetRef = useRef(0);
    const animationRef = useRef<number | null>(null);
    const snapRef = useRef<number | null>(null);
    const dragRef = useRef<number | null>(null);

    const [position, setPosition] = useState(0);
    const [cardWidth, setCardWidth] = useState(0);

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

    // Distance in pixels that moves the carousel by one card.
    const getStep = useCallback(
        () => (cardWidth ? getX(1, cardWidth) : 300),
        [cardWidth]
    );

    const snap = useCallback(() => {
        targetRef.current = Math.round(targetRef.current);
        animate();
    }, [animate]);

    useEffect(() => {
        const measure = () => {
            const card = carouselRef.current?.querySelector(
                "[data-product-card]"
            )?.firstElementChild as HTMLElement | null | undefined;

            // offsetWidth ignores transforms, so this is the full-size width.
            if (card) setCardWidth(card.offsetWidth);
        };

        measure();
        window.addEventListener("resize", measure);

        return () => window.removeEventListener("resize", measure);
    }, []);

    useEffect(() => {
        const carousel = carouselRef.current;
        if (!carousel) return;

        const handleWheel = (event: WheelEvent) => {
            const delta =
                event.shiftKey && !event.deltaX
                    ? event.deltaY
                    : event.deltaX;

            // Leave normal vertical page scrolling alone.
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
        <section className="w-full page-container overflow-hidden bg-[#EBE9DF] py-8 md:py-12">

            {/* Top Heading */}
            <div className="mb-10 flex flex-col items-center text-center md:mb-12">

                <h1 className="font-joan text-3xl tracking-[0.16em] text-[#292929] md:text-4xl">
                    KIRTHYA
                </h1>

                <h2 className="mt-5 font-linden text-lg tracking-[0.22em] text-[#292929] md:text-2xl">
                    CLASSIC LEGACY
                </h2>

            </div>

            {/* Circular Product Carousel */}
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

                    return (
                        <div
                            key={product.id}
                            data-product-card
                            className="flex items-center justify-center [grid-area:1/1]"
                            style={{
                                transform: `translateX(${getX(offset, cardWidth)}px) scale(${getScale(distance)})`,
                                zIndex: Math.round(100 - distance * 10),
                                // Fades only while a card jumps from one end to the other.
                                opacity: Math.min(1, (HALF - distance) * 2),
                            }}
                        >
                            <ProductCard
                                name={product.name}
                                price={product.price}
                                fabric={product.fabric}
                                image={product.image}
                                scale={MAX_SCALE}
                            />
                        </div>
                    );
                })}

            </div>

            {/* Bottom Description */}
            <div className="mx-auto mt-10 max-w-180 px-6 text-center md:mt-12">

                <p className="font-yaldevi font-light text-sm leading-loose tracking-[0.12em] text-[#292929] md:text-lg">
                    Discover pieces that celebrate the beauty of tradition and the art of refined dressing.
                </p>

            </div>

        </section>
    );
}