"use client";

import { MotionConfig, motion, type Variants } from "framer-motion";
import Image from "next/image";
import { LegalTrigger } from "../legal/LegalModal";

const EMAIL = "kirthyaofficial@gmail.com";
const PHONE = "+91 9163786581";

const LEGAL_LINKS = [
    { document: "returns", label: "Return & Exchange Policy" },
    { document: "privacy", label: "Privacy Policy" },
    { document: "terms", label: "Terms & Conditions" },
    { document: "faqs", label: "FAQ" },
] as const;

const CONTACTS = [
    { href: `mailto:${EMAIL}`, icon: "/email.png", alt: "Email", text: EMAIL },
    { href: `tel:${PHONE.replace(/\s/g, "")}`, icon: "/phone.png", alt: "Phone", text: PHONE },
];

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const font = "font-[family-name:var(--yaldevi-font)]";

const panel: Variants = {
    hidden: { clipPath: "inset(0% 0% 100% 0%)" },
    show: { clipPath: "inset(0% 0% 0% 0%)", transition: { duration: 1.3, ease: "easeInOut" } },
};

const rise = (delay: number) => ({
    variants: {
        hidden: { opacity: 0, y: -28 },
        show: { opacity: 1, y: 0, transition: { duration: 1, delay: 0.8 + delay, ease: EASE } },
    },
});

const linkCls = `${font} text-center md:text-left text-xs font-light tracking-[0.1em] text-[#EBE9DF] transition-colors duration-300 hover:text-[#D2C09A] sm:text-sm sm:tracking-[0.12em] md:text-base`;

export default function Footer() {
    return (
        <MotionConfig reducedMotion="user">
            <footer className="w-full bg-[#EBE9DF]">
                <motion.div
                    className="relative overflow-hidden py-10 md:py-14"
                    initial="hidden"
                    whileInView="show"
                    viewport={{ once: true, amount: 0.3 }}
                >
                    <motion.div className="absolute inset-0 bg-[#292929]" variants={panel} />

                    <div className="page-container relative grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-x-16">
                        <div className="flex flex-col items-center gap-4 text-center md:col-start-1 md:row-start-1 md:flex-row md:gap-12 md:text-left">
                            <motion.div
                                className="shrink-0"
                                variants={{
                                    hidden: { opacity: 0, scale: 0.85 },
                                    show: { opacity: 1, scale: 1, transition: { duration: 1.2, delay: 0.8, ease: EASE } },
                                }}
                            >
                                <Image
                                    src="/logo.png"
                                    alt="Kirthya Logo"
                                    width={100}
                                    height={110}
                                    className="h-[60px] w-[60px] object-contain sm:h-[85px] sm:w-[85px]"
                                />
                            </motion.div>

                            <motion.p
                                {...rise(0.15)}
                                className={`${font} max-w-[550px] text-[11px] font-light leading-relaxed tracking-[0.08em] text-[#EBE9DF] sm:text-sm sm:tracking-[0.12em] md:text-base`}
                            >
                                At Kirthya, we celebrate individuality and grace. We&apos;d love to be a part of your fashion journey.
                            </motion.p>
                        </div>

                        <nav className="flex flex-col items-center gap-4 md:col-start-1 md:row-start-2 md:items-start md:gap-5">
                            {LEGAL_LINKS.map((item, index) => (
                                <motion.div key={item.document} {...rise(0.3 + index * 0.1)}>
                                    <LegalTrigger document={item.document} className={linkCls}>
                                        {item.label}
                                    </LegalTrigger>
                                </motion.div>
                            ))}
                        </nav>

                        <div className="flex flex-col items-center gap-4 border-t border-[#EBE9DF]/15 pt-6 md:col-start-2 md:row-span-2 md:row-start-1 md:items-start md:gap-7 md:border-t-0 md:pt-[105px]">
                            {CONTACTS.map((contact, index) => (
                                <motion.div key={contact.href} {...rise(0.45 + index * 0.15)}>
                                    <a href={contact.href} className="group flex w-fit items-center gap-3">
                                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[#D2C09A]/40 transition-colors duration-300 group-hover:bg-[#D2C09A]/15">
                                            <Image src={contact.icon} alt={contact.alt} width={24} height={24} className="size-5 object-contain" />
                                        </span>
                                        <span className={`${font} whitespace-nowrap text-xs font-light tracking-[0.06em] text-[#EBE9DF] transition-colors duration-300 group-hover:text-[#D2C09A] sm:text-sm sm:tracking-[0.12em] md:text-base`}>
                                            {contact.text}
                                        </span>
                                    </a>
                                </motion.div>
                            ))}
                        </div>
                    </div>
                </motion.div>

                <div className="flex min-h-[34px] items-center justify-center bg-[#EBE9DF] px-4 py-2 text-center">
                    <p className={`${font} text-[10px] tracking-[0.06em] text-[#42452F] sm:text-xs sm:tracking-[0.08em] md:text-base`}>
                        © {new Date().getFullYear()} KIRTHYA. ALL RIGHTS RESERVED.
                    </p>
                </div>
            </footer>
        </MotionConfig>
    );
}