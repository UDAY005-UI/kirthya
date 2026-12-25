"use client";

import { motion, useInView } from "framer-motion";
import Image from "next/image";
import { useRef } from "react";

const SOCIALS = [
    { label: "Instagram", src: "/insta.png", href: "#", size: 25 },
    { label: "WhatsApp", src: "/whatsapp.png", href: "#", size: 25 },
    { label: "Facebook", src: "/fb.png", href: "#", size: 19 },
];

const yaldevi = "font-[family-name:var(--yaldevi-font)]";

const socialCls =
    "flex h-12 w-12 items-center justify-center rounded-full border-r border-b border-[#EBE9DF]/30 bg-[#292929]/35 transition-colors duration-300 hover:bg-[#292929]/70";

const fieldCls =
    "w-full bg-[#F2F2F2] px-5 text-[#292929] outline-none focus:ring-2 focus:ring-[#D2C09A]";

const labelCls = `${yaldevi} pl-2.5 text-sm font-light tracking-[0.02em] text-[#EBE9DF]/70 md:text-base`;

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const BASE_DELAY = 1;

function rise(shown: boolean, delay: number) {
    return {
        initial: { opacity: 0, y: 32 },
        animate: shown ? { opacity: 1, y: 0 } : { opacity: 0, y: 32 },
        transition: { duration: 1, delay: BASE_DELAY + delay, ease: EASE },
    };
}

export default function Contact() {
    const sectionRef = useRef<HTMLElement>(null);
    const shown = useInView(sectionRef, { once: true, amount: 0.3 });

    return (
        <section ref={sectionRef} className="relative w-full overflow-hidden bg-[#EBE9DF] py-20 text-[#EBE9DF] md:py-28">
            <motion.div
                className="absolute inset-0 bg-[#42452F]"
                initial={{ clipPath: "inset(100% 0% 0% 0%)" }}
                animate={shown ? { clipPath: "inset(0% 0% 0% 0%)" } : { clipPath: "inset(100% 0% 0% 0%)" }}
                transition={{ duration: 1.3, ease: [0.76, 0, 0.24, 1] }}
            />
            <div className="page-container relative">
                <div className="flex flex-col gap-14 md:flex-row md:items-stretch md:justify-center md:gap-20 lg:gap-40">
                    <div className="flex flex-col md:w-[380px] md:shrink-0">
                        <motion.h2
                            className="font-joan text-2xl tracking-[0.18em] md:text-3xl"
                            initial={{ opacity: 0, y: 32, letterSpacing: "0.4em" }}
                            animate={shown ? { opacity: 1, y: 0, letterSpacing: "0.18em" } : undefined}
                            transition={{ duration: 1.2, delay: BASE_DELAY, ease: EASE }}
                        >
                            CONTACT US
                        </motion.h2>

                        <motion.p
                            {...rise(shown, 0.2)}
                            className={`${yaldevi} mt-7 max-w-[300px] text-justify text-base font-light leading-[1.8] tracking-[0.16em] text-[#EBE9DF]/85 md:text-lg`}
                        >
                            For enquiries, assistance or a closer look at our
                            collections, we invite you to get in touch. It would
                            be our pleasure to assist you.
                        </motion.p>

                        <div className="mt-14 flex items-center gap-16 md:mt-auto md:pt-24">
                            {SOCIALS.map((s, index) => (
                                <motion.a
                                    key={s.label}
                                    href={s.href}
                                    aria-label={s.label}
                                    className={socialCls}
                                    initial={{ opacity: 0, scale: 0.6 }}
                                    animate={shown ? { opacity: 1, scale: 1 } : undefined}
                                    transition={{ duration: 0.7, delay: BASE_DELAY + 0.4 + index * 0.15, ease: EASE }}
                                >
                                    <Image
                                        src={s.src}
                                        alt={s.label}
                                        width={s.size}
                                        height={s.size}
                                        className="object-contain"
                                    />
                                </motion.a>
                            ))}
                        </div>
                    </div>

                    <div className="flex w-full flex-col md:max-w-[420px] md:flex-1 md:pt-10">
                        <form className="flex flex-col gap-3">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-12">
                                <motion.div {...rise(shown, 0.2)} className="flex flex-col gap-2">
                                    <label htmlFor="contact-first" className={labelCls}>
                                        First Name *
                                    </label>
                                    <input id="contact-first" type="text" required className={`${fieldCls} h-12 rounded-full`} />
                                </motion.div>

                                <motion.div {...rise(shown, 0.3)} className="flex flex-col gap-2">
                                    <label htmlFor="contact-last" className={labelCls}>
                                        Last Name *
                                    </label>
                                    <input id="contact-last" type="text" required className={`${fieldCls} h-12 rounded-full`} />
                                </motion.div>
                            </div>

                            <motion.div {...rise(shown, 0.4)} className="flex flex-col gap-2">
                                <label htmlFor="contact-email" className={labelCls}>
                                    Email *
                                </label>
                                <input id="contact-email" type="email" required className={`${fieldCls} h-12 rounded-full`} />
                            </motion.div>

                            <motion.div {...rise(shown, 0.5)} className="flex flex-col gap-2">
                                <label htmlFor="contact-message" className={labelCls}>
                                    Message *
                                </label>
                                <textarea id="contact-message" required rows={4} className={`${fieldCls} resize-none rounded-[28px] py-4`} />
                            </motion.div>

                            <motion.button
                                {...rise(shown, 0.6)}
                                type="submit"
                                className={`${yaldevi} mt-4 h-12 w-full rounded-full bg-[#D2C09A] text-base tracking-[0.2em] text-[#292929] transition-colors duration-300 hover:bg-[#E0D0AC]`}
                            >
                                SUBMIT
                            </motion.button>
                        </form>
                    </div>
                </div>
            </div>
        </section>
    );
}