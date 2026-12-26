
"use client";

import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useState,
    type ReactNode,
} from "react";

import { AnimatePresence, motion } from "framer-motion";

type LegalDocument = "privacy" | "terms" | "returns" | "faqs";

interface LegalModalContextType {
    openLegal: (document: LegalDocument) => void;
}

const LegalModalContext = createContext<LegalModalContextType | null>(null);

const legalDocuments: Record<
    LegalDocument,
    {
        title: string;
        sections: {
            heading?: string;
            content: string;
            list?: string[];
        }[];
    }
> = {
    privacy: {
        title: "PRIVACY POLICY",
        sections: [
            {
                content:
                    "At Kirthya, your privacy matters to us. We are committed to protecting your personal information and ensuring a safe shopping experience.",
            },
            {
                heading: "INFORMATION WE COLLECT",
                content:
                    "We may collect your name, email address, phone number, shipping address and other details when you use our website or make a purchase.",
            },
            {
                heading: "HOW WE USE YOUR INFORMATION",
                content: "Your information is used to:",
                list: [
                    "Process and deliver orders.",
                    "Manage payments, returns and exchanges.",
                    "Provide customer support.",
                    "Improve our website and services.",
                    "Share promotional updates, where you have consented.",
                ],
            },
            {
                heading: "PAYMENT SECURITY",
                content:
                    "Payments are processed through secure third-party payment providers. Kirthya does not store your complete card details, CVV or banking credentials.",
            },
            {
                heading: "SHARING OF INFORMATION",
                content:
                    "We do not sell your personal information. Your information may be shared with trusted service providers only when necessary to fulfil your orders and operate our services.",
            },
            {
                heading: "CONTACT US",
                content:
                    "For questions regarding your personal information or this privacy policy, please contact us through our contact details.",
            },
        ],
    },

    terms: {
        title: "TERMS & CONDITIONS",
        sections: [
            {
                content:
                    "By accessing or using the Kirthya website, you agree to the following terms and conditions. Please read them carefully before making a purchase.",
            },
            {
                heading: "USE OF WEBSITE",
                content:
                    "You agree to use this website for lawful purposes and provide accurate information when placing orders or creating an account.",
            },
            {
                heading: "PRODUCT INFORMATION",
                content:
                    "We make every effort to display product images, descriptions, colours and prices accurately. However, slight variations may occur due to lighting, photography and screen settings.",
            },
            {
                heading: "PRICING AND PAYMENTS",
                content:
                    "All prices displayed on the website are in Indian Rupees (INR). Orders are subject to payment confirmation and availability.",
            },
            {
                heading: "ORDERS AND CANCELLATIONS",
                content:
                    "Kirthya reserves the right to review or cancel orders in cases of incorrect information, payment issues or product unavailability. Any applicable refund will be communicated to the customer.",
            },
            {
                heading: "INTELLECTUAL PROPERTY",
                content:
                    "All website content, including images, logos, designs, graphics and written material, belongs to Kirthya or its respective owners and may not be reproduced without permission.",
            },
            {
                heading: "CHANGES TO TERMS",
                content:
                    "Kirthya reserves the right to update these terms and conditions whenever necessary. Continued use of the website constitutes acceptance of the updated terms.",
            },
        ],
    },

    returns: {
        title: "RETURN & EXCHANGE POLICY",
        sections: [
            {
                content:
                    "At Kirthya, every order is carefully processed and prepared with attention to detail. Please review our return and exchange policy before placing your order.",
            },
            {
                heading: "NO RETURNS OR EXCHANGES",
                content:
                    "All orders placed on Kirthya are considered final. Once an order has been successfully placed, it cannot be cancelled, returned or exchanged under any circumstances. This policy applies before dispatch, during transit and after delivery of the product.",
            },
            {
                heading: "ORDER CONFIRMATION",
                content:
                    "Customers are requested to carefully review their selected products, sizes, customizations and delivery details before confirming their purchase. Once an order is placed, no modifications, cancellations or exchange requests will be accepted.",
            },
            {
                heading: "BEFORE DELIVERY",
                content:
                    "No return, replacement or exchange requests will be entertained while an order is being processed, prepared, packed or shipped. Orders cannot be withdrawn or modified once confirmed.",
            },
            {
                heading: "DAMAGED OR INCORRECT PRODUCTS",
                content:
                    "If you receive a product that is damaged or different from what you ordered, please contact our customer support team with your order ID and clear supporting photographs. Such cases will be reviewed individually by Kirthya.",
            },
            {
                heading: "CUSTOMER ACKNOWLEDGEMENT",
                content:
                    "By placing an order on Kirthya, customers acknowledge that they have read, understood and agreed to this policy. Please ensure that you are fully satisfied with your selection before completing your purchase.",
            },
            {
                heading: "HOW TO CONTACT US",
                content:
                    "For product-related enquiries or assistance, please contact our customer support team through the contact details provided on our website.",
            },
        ],
    },

    faqs: {
        title: "FREQUENTLY ASKED QUESTIONS",
        sections: [
            {
                heading: "HOW CAN I PLACE AN ORDER?",
                content:
                    "Browse our collections, select your preferred product, choose the available size and add it to your cart. Proceed to checkout to complete your purchase.",
            },
            {
                heading: "HOW CAN I TRACK MY ORDER?",
                content:
                    "Once your order has been dispatched, tracking information will be shared through the available communication channel.",
            },
            {
                heading: "CAN I REQUEST CUSTOMIZATION?",
                content:
                    "Yes, selected products may support customization. Visit the product details page to submit a customization request. You can track its approval status through your account.",
            },
            {
                heading: "CAN I EXCHANGE A PRODUCT?",
                content:
                    "Exchange requests are subject to our return and exchange policy. Please contact our support team for assistance.",
            },
            {
                heading: "WHAT PAYMENT METHODS ARE AVAILABLE?",
                content:
                    "Available payment methods will be displayed during checkout.",
            },
            {
                heading: "HOW CAN I CONTACT KIRTHYA?",
                content:
                    "You can reach us through the contact information provided on our website for assistance with orders, products and other enquiries.",
            },
        ],
    },
};

function LegalModal({
    document,
    onClose,
}: {
    document: LegalDocument;
    onClose: () => void;
}) {
    const data = legalDocuments[document];

    useEffect(() => {
        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                onClose();
            }
        };

        window.addEventListener("keydown", handleEscape);

        return () => {
            window.removeEventListener("keydown", handleEscape);
        };
    }, [onClose]);

    return (
        <motion.div
            className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/35 p-3 sm:p-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={onClose}
        >
            <motion.div
                role="dialog"
                aria-modal="true"
                aria-labelledby="legal-modal-title"
                className="
                    relative flex
                    max-h-[88vh]
                    w-full max-w-[720px]
                    flex-col
                    overflow-hidden
                    rounded-[24px] sm:rounded-[30px]
                    bg-[#F8F3EA]
                    text-[#292929]
                    shadow-2xl
                "
                initial={{ opacity: 0, y: 35, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 25, scale: 0.97 }}
                transition={{
                    duration: 0.3,
                    ease: [0.22, 1, 0.36, 1],
                }}
                onClick={(event) => event.stopPropagation()}
            >
                {/* Header */}
                <div className="shrink-0 px-6 pt-8 sm:px-12 sm:pt-12">
                    <h2
                        id="legal-modal-title"
                        className="
                            text-center
                            font-linden
                            text-xl sm:text-2xl
                            tracking-[0.18em]
                            text-[#292929]
                        "
                    >
                        {data.title}
                    </h2>
                </div>

                <div
                    className="
                        min-h-0 flex-1
                        overflow-y-auto
                        px-6 py-7
                        sm:px-12 sm:py-9
                        lg:px-14
                    "
                >
                    <div className="font-yaldevi-light text-sm leading-[1.9] tracking-[0.07em] text-[#292929] sm:text-base">
                        {data.sections.map((section, index) => (
                            <div key={index} className="mb-3">
                                {section.heading && (
                                    <h3 className="mb-1 font-yaldevi-medium tracking-[0.08em]">
                                        {section.heading}
                                    </h3>
                                )}

                                <p>{section.content}</p>

                                {section.list && (
                                    <ul className="mt-1 list-disc space-y-0.5 pl-5">
                                        {section.list.map((item, itemIndex) => (
                                            <li key={itemIndex}>{item}</li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        ))}
                    </div>
                </div>

                <div className="flex shrink-0 justify-center pb-6 sm:pb-8">
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close legal document"
                        className="
                            flex h-10 w-10 items-center justify-center
                            rounded-full bg-[#292929]
                            text-[#F8F3EA]
                            transition-transform duration-200
                            hover:scale-110
                            active:scale-95
                        "
                    >
                        <svg
                            width="20"
                            height="20"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.2"
                            strokeLinecap="round"
                        >
                            <path d="M18 6L6 18M6 6l12 12" />
                        </svg>
                    </button>
                </div>
            </motion.div>
        </motion.div>
    );
}

export function LegalModalProvider({
    children,
}: {
    children: ReactNode;
}) {
    const [activeDocument, setActiveDocument] =
        useState<LegalDocument | null>(null);

    const openLegal = useCallback((document: LegalDocument) => {
        setActiveDocument(document);
    }, []);

    const closeLegal = useCallback(() => {
        setActiveDocument(null);
    }, []);
    useEffect(() => {
        if (!activeDocument) return;

        const previousOverflow = document.body.style.overflow;

        document.body.style.overflow = "hidden";

        return () => {
            document.body.style.overflow = previousOverflow;
        };
    }, [activeDocument]);

    return (
        <LegalModalContext.Provider value={{ openLegal }}>
            {children}

            <AnimatePresence>
                {activeDocument && (
                    <LegalModal
                        key={activeDocument}
                        document={activeDocument}
                        onClose={closeLegal}
                    />
                )}
            </AnimatePresence>
        </LegalModalContext.Provider>
    );
}

export function LegalTrigger({
    document,
    children,
    className = "",
}: {
    document: LegalDocument;
    children: ReactNode;
    className?: string;
}) {
    const context = useContext(LegalModalContext);

    if (!context) {
        throw new Error(
            "LegalTrigger must be used inside LegalModalProvider"
        );
    }

    return (
        <button
            type="button"
            onClick={() => context.openLegal(document)}
            className={className}
        >
            {children}
        </button>
    );
}
