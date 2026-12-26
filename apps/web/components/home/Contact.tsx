"use client";

import emailjs from "@emailjs/browser";
import { motion } from "framer-motion";
import Image from "next/image";
import { useState, type FormEvent } from "react";

const SERVICE_ID = process.env.NEXT_PUBLIC_EMAILJS_SERVICE_ID ?? "";
const TEMPLATE_ID = process.env.NEXT_PUBLIC_EMAILJS_TEMPLATE_ID ?? "";
const PUBLIC_KEY = process.env.NEXT_PUBLIC_EMAILJS_PUBLIC_KEY ?? "";

const INSTAGRAM_URL = "https://www.instagram.com/kirthya_/";
const WHATSAPP_NUMBER = "919163786581";
const FACEBOOK_URL = "https://www.facebook.com/share/19nuzeqeM3/";
const MAP_URL = "https://share.google/iHdGY4qtenh50nL2S";

const SOCIALS = [
    { label: "Instagram", icon: "/insta.png", href: INSTAGRAM_URL, iconClass: "size-[25px]" },
    { label: "WhatsApp", icon: "/whatsapp.png", href: `https://wa.me/${WHATSAPP_NUMBER}`, iconClass: "size-[25px]" },
    { label: "Facebook", icon: "/fb.png", href: FACEBOOK_URL, iconClass: "size-[26px]" },
    { label: "Find us on the map", icon: "/map.png", href: MAP_URL, iconClass: "size-[24px]" },
];

const font = "font-[family-name:var(--yaldevi-font)]";
const label = `${font} pl-2.5 text-sm font-light tracking-[0.02em] text-[#EBE9DF]/70 md:text-base`;
const input = "w-full rounded-full bg-[#F2F2F2] px-5 text-[#292929] outline-none focus:ring-2 focus:ring-[#D2C09A]";

const rise = (delay: number) => ({
    variants: {
        hidden: { opacity: 0, y: 32 },
        show: { opacity: 1, y: 0, transition: { duration: 1, delay: 1 + delay } },
    },
});

type Status = "idle" | "sending" | "sent" | "error";

function Field({ title, name, type = "text", maxLength, delay }: { title: string; name: string; type?: string; maxLength: number; delay: number }) {
    return (
        <motion.label {...rise(delay)} className="flex flex-col gap-2">
            <span className={label}>{title} *</span>
            <input name={name} type={type} maxLength={maxLength} required className={`${input} h-12`} />
        </motion.label>
    );
}

export default function Contact() {
    const [status, setStatus] = useState<Status>("idle");

    async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
        event.preventDefault();
        const form = event.currentTarget;
        setStatus("sending");

        try {
            await emailjs.sendForm(SERVICE_ID, TEMPLATE_ID, form, { publicKey: PUBLIC_KEY });
            form.reset();
            setStatus("sent");
        } catch {
            setStatus("error");
        }
    }

    return (
        <motion.section
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, amount: 0.3 }}
            className="relative w-full overflow-hidden bg-[#EBE9DF] py-20 text-[#EBE9DF] md:py-28"
        >
            <motion.div
                className="absolute inset-0 bg-[#42452F]"
                variants={{
                    hidden: { clipPath: "inset(100% 0% 0% 0%)" },
                    show: { clipPath: "inset(0% 0% 0% 0%)", transition: { duration: 1.3, ease: "easeInOut" } },
                }}
            />

            <div className="page-container relative flex flex-col gap-14 md:flex-row md:justify-center md:gap-20 lg:gap-40">
                <div className="flex flex-col md:w-[380px] md:shrink-0">
                    <motion.h2
                        className="font-joan text-2xl md:text-3xl"
                        variants={{
                            hidden: { opacity: 0, y: 32, letterSpacing: "0.4em" },
                            show: { opacity: 1, y: 0, letterSpacing: "0.18em", transition: { duration: 1.2, delay: 1 } },
                        }}
                    >
                        CONTACT US
                    </motion.h2>

                    <motion.p
                        {...rise(0.2)}
                        className={`${font} mt-7 max-w-[300px] text-justify text-base font-light leading-[1.8] tracking-[0.16em] text-[#EBE9DF]/85 md:text-lg`}
                    >
                        For enquiries, assistance or a closer look at our collections, we invite you to get in
                        touch. It would be our pleasure to assist you.
                    </motion.p>

                    <div className="mt-14 flex flex-wrap gap-6 sm:gap-10 md:mt-auto md:pt-24">
                        {SOCIALS.map((social, i) => (
                            <motion.a
                                key={social.label}
                                {...rise(0.4 + i * 0.15)}
                                href={social.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={social.label}
                                className="flex h-12 w-12 items-center justify-center rounded-full border-b border-r border-[#EBE9DF]/30 bg-[#292929]/35 transition-colors duration-300 hover:bg-[#292929]/70"
                            >
                                <Image src={social.icon} alt="" width={25} height={25} className={`${social.iconClass} object-contain`} />
                            </motion.a>
                        ))}
                    </div>
                </div>

                <form onSubmit={onSubmit} className="flex w-full flex-col gap-3 md:max-w-[420px] md:flex-1 md:pt-10">
                    <div className="grid gap-4 sm:grid-cols-2 sm:gap-12">
                        <Field title="First Name" name="firstName" maxLength={60} delay={0.2} />
                        <Field title="Last Name" name="lastName" maxLength={60} delay={0.3} />
                    </div>

                    <Field title="Email" name="email" type="email" maxLength={254} delay={0.4} />

                    <motion.label {...rise(0.5)} className="flex flex-col gap-2">
                        <span className={label}>Message *</span>
                        <textarea name="message" required rows={4} maxLength={3000} className={`${input} resize-none !rounded-[28px] py-4`} />
                    </motion.label>

                    <motion.button
                        {...rise(0.6)}
                        type="submit"
                        disabled={status === "sending"}
                        className={`${font} mt-4 h-12 w-full rounded-full bg-[#D2C09A] text-base tracking-[0.2em] text-[#292929] transition-colors duration-300 hover:bg-[#E0D0AC]`}
                    >
                        {status === "sending" ? "SENDING…" : "SUBMIT"}
                    </motion.button>

                    {status === "sent" && (
                        <p role="status" className={`${font} text-center text-sm`}>
                            Thank you, your message has been sent.
                        </p>
                    )}
                    {status === "error" && (
                        <p role="alert" className={`${font} text-center text-sm text-[#ffd7d2]`}>
                            We could not send your message. Please try again.
                        </p>
                    )}
                </form>
            </div>
        </motion.section>
    );
}