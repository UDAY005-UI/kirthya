"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";

type NavbarTheme = "dark" | "light";

interface NavbarProps {
  theme?: NavbarTheme;
}

const ETHNIC_PATH = "/ethnic-wear";
const WESTERN_PATH = "/western-wear";

const ETHNIC_WEAR = [
  { label: "SUITS", href: `${ETHNIC_PATH}?sub=suits` },
  { label: "SAREES", href: `${ETHNIC_PATH}?sub=sarees` },
  { label: "LEHENGAS", href: `${ETHNIC_PATH}?sub=lehengas` },
  { label: "CO-ORD SETS", href: `${ETHNIC_PATH}?sub=coord-sets` },
  { label: "CORSET SETS", href: `${ETHNIC_PATH}?sub=corset-sets` },
];

const WESTERN_WEAR = [
  { label: "DRESSES", href: `${WESTERN_PATH}?sub=dresses` },
  { label: "TOPS", href: `${WESTERN_PATH}?sub=tops` },
  { label: "JUMPSUITS", href: `${WESTERN_PATH}?sub=jumpsuits` },
];

const SPECIAL_COLLECTIONS = [
  { label: "BRIDAL COLLECTION", href: "/bridal-collection" },
  { label: "SIGNATURE COLLECTION", href: "/signature-collection" },
];

const THEME = {
  pillText: "text-[#EBE9DF]!",
  panel: "border-white/25 bg-black/25 text-[#EBE9DF]",
  divider: "border-white/50",
  itemHover: "hover:opacity-60",
  drawer: "border-white/25 bg-black/25 text-[#EBE9DF]",
  drawerLine: "border-white/30",
  logo: "/logo.png",
  cart: "/cart.png",
  account: "/account.png",
  sidebar: "/sidebar.png",
  closeStroke: "#EBE9DF",
};

export default function Navbar(_props: NavbarProps) {
  const t = THEME;
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!dropdownOpen) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        headerRef.current &&
        !headerRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [dropdownOpen]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDropdownOpen(false);
        setDrawerOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [drawerOpen]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(min-width: 768px)");
    const handleChange = (event: MediaQueryListEvent) => {
      if (event.matches) setDrawerOpen(false);
      else setDropdownOpen(false);
    };

    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  const closeAll = () => {
    setDropdownOpen(false);
    setDrawerOpen(false);
  };

  return (
    <>
      <header
        ref={headerRef}
        className="absolute left-1/2 top-5 z-50 w-[90%] max-w-[1400px] -translate-x-1/2"
      >
        <motion.nav
          initial={{ opacity: 0, y: -40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.8, ease: [0.76, 0, 0.24, 1] }}
          className="relative flex h-[82px] items-center justify-between rounded-full border border-white/25 bg-black/25 px-6 shadow-[0_8px_32px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-xl backdrop-saturate-150 sm:px-8 md:px-10"
        >
          <div className="flex flex-1 items-center justify-start">
            <button
              type="button"
              aria-label="Open menu"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              className="transition-opacity duration-300 hover:opacity-60 md:hidden"
            >
              <Image
                src={t.sidebar}
                alt=""
                width={29}
                height={29}
                className="h-[23px] w-[23px] object-contain sm:h-[27px] sm:w-[27px]"
              />
            </button>

            <Link
              href="/"
              aria-label="Kirthya Home"
              onClick={closeAll}
              className="hidden md:block"
            >
              <Image
                src={t.logo}
                alt="Kirthya"
                width={42}
                height={52}
                priority
                className="h-[52px] w-[42px] object-contain"
              />
            </Link>
          </div>

          <div className="flex flex-1 items-center justify-center">
            <Link
              href="/"
              aria-label="Kirthya Home"
              onClick={closeAll}
              className="md:hidden"
            >
              <Image
                src={t.logo}
                alt="Kirthya"
                width={42}
                height={52}
                priority
                className="h-[44px] w-[35px] object-contain sm:h-[52px] sm:w-[42px]"
              />
            </Link>

            <button
              type="button"
              aria-haspopup="true"
              aria-expanded={dropdownOpen}
              onClick={() => setDropdownOpen((prev) => !prev)}
              className={`hidden whitespace-nowrap px-10 py-3.5 font-linden text-[17px] font-normal tracking-[0.16em] transition-opacity duration-300 md:block ${t.pillText} ${t.itemHover}`}
            >
              OUR COLLECTIONS
            </button>
          </div>

          <div className="flex flex-1 items-center justify-end">
            <div className="flex flex-col items-center justify-end gap-3 md:flex-row md:gap-10">
              <Link
                href="/cart"
                aria-label="Shopping bag"
                onClick={closeAll}
                className="transition-opacity duration-300 hover:opacity-60"
              >
                <Image
                  src={t.cart}
                  alt=""
                  width={29}
                  height={29}
                  className="h-[23px] w-[23px] object-contain sm:h-[27px] sm:w-[27px]"
                />
              </Link>

              <Link
                href="/account"
                aria-label="My account"
                onClick={closeAll}
                className="transition-opacity duration-300 hover:opacity-60"
              >
                <Image
                  src={t.account}
                  alt=""
                  width={31}
                  height={31}
                  className="h-[27px] w-[27px] object-contain sm:h-[31px] sm:w-[31px]"
                />
              </Link>
            </div>
          </div>
        </motion.nav>

        <div
          aria-hidden={!dropdownOpen}
          className={`absolute left-0 right-0 top-full mt-3 hidden rounded-[40px] border px-14 py-10 shadow-[0_4px_25px_rgba(0,0,0,0.04)] backdrop-blur-md transition-all duration-300 md:block ${t.panel} ${
            dropdownOpen
              ? "visible translate-y-0 opacity-100"
              : "invisible -translate-y-2 opacity-0"
          }`}
        >
          <div className="grid grid-cols-[1fr_1fr_1.3fr] gap-10 font-linden">
            <div className="flex flex-col items-center">
              <Link
                href={ETHNIC_PATH}
                onClick={closeAll}
                tabIndex={dropdownOpen ? 0 : -1}
                className={`border-b ${t.divider} pb-2 text-[20px] tracking-[0.18em] transition-opacity duration-300 ${t.itemHover}`}
              >
                ETHNIC WEAR
              </Link>
              <ul className="mt-6 flex flex-col items-center gap-5">
                {ETHNIC_WEAR.map((item) => (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      onClick={closeAll}
                      tabIndex={dropdownOpen ? 0 : -1}
                      className={`text-[14px] tracking-[0.25em] transition-opacity duration-300 ${t.itemHover}`}
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col items-center">
              <Link
                href={WESTERN_PATH}
                onClick={closeAll}
                tabIndex={dropdownOpen ? 0 : -1}
                className={`border-b ${t.divider} pb-2 text-[20px] tracking-[0.18em] transition-opacity duration-300 ${t.itemHover}`}
              >
                WESTERN WEAR
              </Link>
              <ul className="mt-6 flex flex-col items-center gap-5">
                {WESTERN_WEAR.map((item) => (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      onClick={closeAll}
                      tabIndex={dropdownOpen ? 0 : -1}
                      className={`text-[14px] tracking-[0.25em] transition-opacity duration-300 ${t.itemHover}`}
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col items-center">
              <ul className="mt-[58px] flex flex-col items-center gap-5">
                {SPECIAL_COLLECTIONS.map((item) => (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      onClick={closeAll}
                      tabIndex={dropdownOpen ? 0 : -1}
                      className={`text-[14px] tracking-[0.25em] transition-opacity duration-300 ${t.itemHover}`}
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </header>

      <div
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
        className={`fixed inset-0 z-[60] bg-black/30 transition-opacity duration-300 md:hidden ${drawerOpen ? "opacity-100" : "pointer-events-none opacity-0"}`}
      />

      <aside
        aria-hidden={!drawerOpen}
        className={`fixed bottom-0 left-0 top-0 z-[70] flex w-[72%] max-w-[320px] flex-col border-r backdrop-blur-xl transition-transform duration-300 ease-out md:hidden ${t.drawer} ${drawerOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex-1 overflow-y-auto px-7 pb-6 pt-6 font-linden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setDrawerOpen(false)}
            tabIndex={drawerOpen ? 0 : -1}
          >
            <svg
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="none"
              stroke={t.closeStroke}
              strokeWidth="1.2"
              strokeLinecap="round"
            >
              <path d="M4 4L20 20M20 4L4 20" />
            </svg>
          </button>

          <h2 className="mt-6 text-[18px] tracking-[0.18em]">OUR COLLECTIONS</h2>

          <Link
            href={ETHNIC_PATH}
            onClick={closeAll}
            tabIndex={drawerOpen ? 0 : -1}
            className="mt-7 block text-[15px] tracking-[0.18em]"
          >
            ETHNIC WEAR
          </Link>
          <ul className="mt-3">
            {ETHNIC_WEAR.map((item) => (
              <li key={item.label} className={`border-b ${t.drawerLine}`}>
                <Link
                  href={item.href}
                  onClick={closeAll}
                  tabIndex={drawerOpen ? 0 : -1}
                  className="block py-3 text-[12px] tracking-[0.25em]"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>

          <Link
            href={WESTERN_PATH}
            onClick={closeAll}
            tabIndex={drawerOpen ? 0 : -1}
            className="mt-7 block text-[15px] tracking-[0.18em]"
          >
            WESTERN WEAR
          </Link>
          <ul className="mt-3">
            {WESTERN_WEAR.map((item) => (
              <li key={item.label} className={`border-b ${t.drawerLine}`}>
                <Link
                  href={item.href}
                  onClick={closeAll}
                  tabIndex={drawerOpen ? 0 : -1}
                  className="block py-3 text-[12px] tracking-[0.25em]"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>

          <ul className="mt-7">
            {SPECIAL_COLLECTIONS.map((item) => (
              <li key={item.label} className={`border-b ${t.drawerLine}`}>
                <Link
                  href={item.href}
                  onClick={closeAll}
                  tabIndex={drawerOpen ? 0 : -1}
                  className="block py-3 text-[12px] tracking-[0.25em]"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div
          className={`flex items-center justify-around border-t ${t.drawerLine} px-7 py-5`}
        >
          <a
            href="https://instagram.com"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Instagram"
            tabIndex={drawerOpen ? 0 : -1}
            className="transition-opacity duration-300 hover:opacity-60"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <rect x="3" y="3" width="18" height="18" rx="5" />
              <circle cx="12" cy="12" r="4" />
              <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
            </svg>
          </a>

          <a
            href="https://wa.me/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="WhatsApp"
            tabIndex={drawerOpen ? 0 : -1}
            className="transition-opacity duration-300 hover:opacity-60"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            >
              <path d="M3 21l1.6-4.8A9 9 0 1 1 8 19.5L3 21z" />
              <path
                d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.5-2-1-1 .8c-1-.4-2-1.4-2.4-2.4l.8-1-1-2L9 8.5z"
                fill="currentColor"
                stroke="none"
              />
            </svg>
          </a>

          <a
            href="https://facebook.com"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Facebook"
            tabIndex={drawerOpen ? 0 : -1}
            className="transition-opacity duration-300 hover:opacity-60"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
              <path d="M14 8V6.5c0-.7.3-1 1-1h2V2h-3c-3 0-4.5 1.8-4.5 4.3V8H7v3.5h2.5V22H14V11.5h2.8L17.2 8H14z" />
            </svg>
          </a>
        </div>
      </aside>
    </>
  );
}