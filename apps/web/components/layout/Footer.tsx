import Image from "next/image";
import { LegalTrigger } from "../legal/LegalModal";

export default function Footer() {
    return (
        <footer className="w-full bg-[#EBE9DF]">

            <div className="bg-[#292929] py-10 md:py-14">

                <div className="page-container">

                    <div className="grid grid-cols-2 gap-x-4 gap-y-6 md:gap-x-16 md:gap-y-8">

                        <div className="col-span-2 flex items-center gap-4 sm:gap-8 md:col-span-1 md:row-start-1 md:gap-12">

                            <Image
                                src="/logo.png"
                                alt="Kirthya Logo"
                                width={100}
                                height={110}
                                className="h-[60px] w-[60px] shrink-0 object-contain sm:h-[85px] sm:w-[85px]"
                            />

                            <p className="max-w-[550px] font-yaldevi text-[11px] leading-relaxed tracking-[0.08em] text-[#EBE9DF] sm:text-sm sm:tracking-[0.12em] md:text-base">
                                At Kirthya, we celebrate individuality and
                                grace. We'd love to be a part of your fashion
                                journey.
                            </p>

                        </div>

                        <nav className="col-span-1 flex flex-col items-start gap-4 md:col-start-1 md:row-start-2 md:gap-5">

                            <LegalTrigger
                                document="returns"
                                className="text-left font-mooli text-xs tracking-[0.1em] text-[#EBE9DF] transition-colors hover:text-[#D2C09A] sm:text-sm sm:tracking-[0.12em] md:text-base"
                            >
                                Return & Exchange Policy
                            </LegalTrigger>

                            <LegalTrigger
                                document="privacy"
                                className="text-left font-yaldevi text-xs tracking-[0.1em] text-[#EBE9DF] transition-colors hover:text-[#D2C09A] sm:text-sm sm:tracking-[0.12em] md:text-base"
                            >
                                Privacy Policy
                            </LegalTrigger>

                            <LegalTrigger
                                document="terms"
                                className="text-left font-yaldevi text-xs tracking-[0.1em] text-[#EBE9DF] transition-colors hover:text-[#D2C09A] sm:text-sm sm:tracking-[0.12em] md:text-base"
                            >
                                Terms & Conditions
                            </LegalTrigger>

                            <LegalTrigger
                                document="faqs"
                                className="text-left font-yaldevi text-xs tracking-[0.1em] text-[#EBE9DF] transition-colors hover:text-[#D2C09A] sm:text-sm sm:tracking-[0.12em] md:text-base"
                            >
                                FAQ
                            </LegalTrigger>

                        </nav>

                        <div className="col-span-1 flex flex-col gap-4 md:col-start-2 md:row-span-2 md:row-start-1 md:gap-7 md:pt-[105px]">

                            <a
                                href="mailto:kirthya@gmail.com"
                                className="flex items-center gap-2 text-sm tracking-[0.12em] text-[#EBE9DF] sm:gap-3 md:text-base"
                            >
                                <Image
                                    src="/email.png"
                                    alt="Email"
                                    width={26}
                                    height={26}
                                    className="h-5 w-5 shrink-0 object-contain md:h-6 md:w-6"
                                />

                                <span className="break-all font-yaldevi text-[11px] tracking-[0.06em] text-[#EBE9DF] transition-colors hover:text-[#D2C09A] sm:text-sm sm:tracking-[0.12em] md:text-base">
                                    kirthyaofficial@gmail.com
                                </span>
                            </a>

                            <a
                                href="tel:+919163786581"
                                className="flex items-center gap-2 text-sm tracking-[0.12em] text-[#EBE9DF] sm:gap-3 md:text-base"
                            >
                                <Image
                                    src="/phone.png"
                                    alt="Phone"
                                    width={26}
                                    height={26}
                                    className="h-5 w-5 shrink-0 object-contain md:h-6 md:w-6"
                                />

                                <span className="font-yaldevi text-[11px] tracking-[0.06em] text-[#EBE9DF] transition-colors hover:text-[#D2C09A] sm:text-sm sm:tracking-[0.12em] md:text-base">
                                    +91 9163786581
                                </span>
                            </a>

                        </div>

                    </div>

                </div>

            </div>

            <div className="flex min-h-[34px] items-center justify-center bg-[#EBE9DF] px-4 py-2 text-center">

                <p className="font-yaldevi text-[10px] tracking-[0.06em] text-[#42452F] sm:text-xs sm:tracking-[0.08em] md:text-base">
                    © {new Date().getFullYear()} KIRTHYA. ALL RIGHTS RESERVED.
                </p>

            </div>

        </footer>
    );
}