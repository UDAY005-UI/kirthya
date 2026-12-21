import Image from "next/image";

const SOCIALS = [
    { label: "Instagram", src: "/insta.png", href: "#", size: 25 },
    { label: "WhatsApp", src: "/whatsapp.png", href: "#", size: 25 },
    { label: "Facebook", src: "/fb.png", href: "#", size: 19 },
];

const glassIcon =
    "group relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border border-white/20 bg-white/[0.06] backdrop-blur-md shadow-[0_4px_14px_rgba(0,0,0,0.18),inset_0_1px_0_rgba(255,255,255,0.3)] transition-all duration-300 hover:-translate-y-1 hover:border-white/35 hover:bg-white/10";

const fieldCls =
    "w-full bg-[#F2F2F2]/95 px-5 text-[#292929] outline-none transition-shadow duration-300 placeholder:text-[#292929]/40 focus:ring-2 focus:ring-[#D2C09A]";

const labelCls =
    "font-yaldevi text-sm tracking-[0.08em] text-[#EBE9DF]/80 md:text-base";

export default function Contact() {
    return (
        <section className="relative w-full overflow-hidden bg-[#42452F] py-20 text-[#EBE9DF] md:py-28">
            {/* Ambient glow behind the glass */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-20 bottom-0 h-[320px] w-[320px] rounded-full bg-[#8a9468]/35 blur-[110px]"
            />

            <div className="page-container relative">
                <div className="flex flex-col gap-14 md:flex-row md:items-stretch md:justify-center md:gap-16">
                    {/* Left Column */}
                    <div className="flex flex-col md:w-[380px] md:shrink-0">
                        <h2 className="font-joan text-2xl tracking-[0.18em] md:text-3xl">
                            CONTACT US
                        </h2>

                        <p className="mt-7 max-w-[340px] font-yaldevi text-base font-light leading-[1.8] tracking-[0.16em] text-[#EBE9DF]/85 md:text-lg">
                            For enquiries, assistance or a closer look at our
                            collections, we invite you to get in touch. It would
                            be our pleasure to assist you.
                        </p>

                        {/* Social Icons */}
                        <div className="mt-14 flex items-center gap-6 md:mt-auto md:pt-24">
                            {SOCIALS.map((s) => (
                                <a
                                    key={s.label}
                                    href={s.href}
                                    aria-label={s.label}
                                    className={glassIcon}
                                >
                                    <span
                                        aria-hidden="true"
                                        className="pointer-events-none absolute inset-x-0 top-0 h-1/2 rounded-t-full bg-gradient-to-b from-white/15 to-transparent"
                                    />
                                    <Image
                                        src={s.src}
                                        alt={s.label}
                                        width={s.size}
                                        height={s.size}
                                        className="relative object-contain"
                                    />
                                </a>
                            ))}
                        </div>
                    </div>

                    {/* Right Column - Contact Form */}
                    <div className="flex w-full flex-col md:max-w-[560px] md:flex-1">
                        <form className="relative flex flex-col gap-4 overflow-hidden rounded-[36px] border border-white/20 bg-white/[0.06] p-6 shadow-[0_12px_40px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,0.35),inset_0_0_30px_rgba(255,255,255,0.05)] backdrop-blur-xl md:p-9">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6">
                                <div className="flex flex-col gap-2">
                                    <label htmlFor="contact-first" className={labelCls}>
                                        First Name *
                                    </label>
                                    <input
                                        id="contact-first"
                                        type="text"
                                        required
                                        className={`${fieldCls} h-12 rounded-full`}
                                    />
                                </div>

                                <div className="flex flex-col gap-2">
                                    <label htmlFor="contact-last" className={labelCls}>
                                        Last Name *
                                    </label>
                                    <input
                                        id="contact-last"
                                        type="text"
                                        required
                                        className={`${fieldCls} h-12 rounded-full`}
                                    />
                                </div>
                            </div>

                            <div className="flex flex-col gap-2">
                                <label htmlFor="contact-email" className={labelCls}>
                                    Email *
                                </label>
                                <input
                                    id="contact-email"
                                    type="email"
                                    required
                                    className={`${fieldCls} h-12 rounded-full`}
                                />
                            </div>

                            <div className="flex flex-col gap-2">
                                <label htmlFor="contact-message" className={labelCls}>
                                    Message *
                                </label>
                                <textarea
                                    id="contact-message"
                                    required
                                    rows={4}
                                    className={`${fieldCls} resize-none rounded-[28px] py-4`}
                                />
                            </div>

                            <button
                                type="submit"
                                className="mt-3 h-12 w-full rounded-full bg-gradient-to-b from-[#E0D0AC] to-[#D2C09A] font-yaldevi text-base tracking-[0.2em] text-[#42452F] shadow-[0_8px_20px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,0.6)] transition-all duration-300 hover:-translate-y-0.5 hover:from-[#E8DABA] hover:to-[#DCCBA3]"
                            >
                                SUBMIT
                            </button>
                        </form>
                    </div>
                </div>
            </div>
        </section>
    );
}