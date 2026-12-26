"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Mooli } from "next/font/google";
import { motion } from "framer-motion";

type NavbarTheme = "dark" | "light";

interface NavbarProps {
  theme?: NavbarTheme;
}

const mooli = Mooli({ subsets: ["latin"], weight: "400", display: "swap" });

const INSTAGRAM_URL = "https://www.instagram.com/kirthya_/";
const WHATSAPP_NUMBER = "919163786581";
const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}`;
const FACEBOOK_URL = "https://www.facebook.com/share/19nuzeqeM3/";
const MAP_URL = "https://share.google/iHdGY4qtenh50nL2S";

const SOCIALS = [
  { label: "Instagram", icon: "insta", href: INSTAGRAM_URL, iconClass: "size-[22px]" },
  { label: "WhatsApp", icon: "whatsapp", href: WHATSAPP_URL, iconClass: "size-[22px]" },
  { label: "Facebook", icon: "fb", href: FACEBOOK_URL, iconClass: "size-[23px]" },
  { label: "Find us on the map", icon: "map", href: MAP_URL, iconClass: "size-[21px]" },
];

const ETHNIC_PATH = "/ethnic-wear";
const WESTERN_PATH = "/western-wear";
const BRIDAL_PATH = "/bridal-collection";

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

const THEME = {
  pillText: "text-[#EBE9DF]!",
  nav: "md:border-white/30 md:bg-black/15",
  panel: "border-white/30 bg-black/20 text-[#EBE9DF]",
  divider: "border-white/50",
  itemHover: "hover:opacity-60",
  drawer: "border-white/30 bg-black/20 text-[#EBE9DF]",
  drawerLine: "border-white/30",
  logo: "/logo.png",
  cart: "/cart.png",
  account: "/account.png",
  sidebar: "/sidebar.png",
  closeStroke: "#EBE9DF",
};

const PHONE_DARK = {
  drawer: "border-white/40 bg-[#6b6455]/40 text-[#1f1f1f] shadow-[inset_0_1px_0_rgba(255,255,255,0.6),inset_0_0_30px_rgba(255,255,255,0.12)]",
  drawerLine: "border-white/35",
  logo: "/logo-2.png",
  cart: "/cart-2.png",
  account: "/account-2.png",
  sidebar: "/sidebar-2.png",
  closeStroke: "#292929",
};

export default function Navbar({ theme = "light" }: NavbarProps) {
  let t = THEME;
  if (theme === "dark") {
    t = {
      ...THEME,
      pillText: "text-[#292929]!",
      nav: "md:border-black/10 md:bg-white/40",
      panel: "border-black/10 bg-white/40 text-[#292929]",
      divider: "border-black/30",
      logo: "/logo-2.png",
      cart: "/cart-2.png",
      account: "/account-2.png",
    };
  }
  let phone = {
    drawer: THEME.drawer,
    drawerLine: THEME.drawerLine,
    logo: THEME.logo,
    cart: THEME.cart,
    account: THEME.account,
    sidebar: THEME.sidebar,
    closeStroke: THEME.closeStroke,
  };
  if (theme === "dark") {
    phone = PHONE_DARK;
  }
  const iconSuffix = theme === "dark" ? "-2" : "";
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
          className={`relative flex h-[82px] items-center justify-between px-6 sm:px-8 md:rounded-full md:border md:px-10 md:shadow-[0_8px_32px_rgba(0,0,0,0.06)] md:backdrop-blur-xl md:backdrop-saturate-150 ${t.nav}`}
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
                src={phone.sidebar}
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
                src={phone.logo}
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
            <div className="flex translate-y-6 flex-col items-center justify-end gap-6 md:translate-y-0 md:flex-row md:gap-10">
              <Link
                href="/cart"
                aria-label="Shopping bag"
                onClick={closeAll}
                className="transition-opacity duration-300 hover:opacity-60"
              >
                <Image
                  src={phone.cart}
                  alt=""
                  width={29}
                  height={29}
                  className="h-[23px] w-[23px] object-contain sm:h-[27px] sm:w-[27px] md:hidden"
                />
                <Image
                  src={t.cart}
                  alt=""
                  width={29}
                  height={29}
                  className="hidden h-[23px] w-[23px] object-contain sm:h-[27px] sm:w-[27px] md:block"
                />
              </Link>

              <Link
                href="/account"
                aria-label="My account"
                onClick={closeAll}
                className="transition-opacity duration-300 hover:opacity-60"
              >
                <Image
                  src={phone.account}
                  alt=""
                  width={31}
                  height={31}
                  className="h-[27px] w-[27px] object-contain sm:h-[31px] sm:w-[31px] md:hidden"
                />
                <Image
                  src={t.account}
                  alt=""
                  width={31}
                  height={31}
                  className="hidden h-[27px] w-[27px] object-contain sm:h-[31px] sm:w-[31px] md:block"
                />
              </Link>
            </div>
          </div>
        </motion.nav>

        <div
          aria-hidden={!dropdownOpen}
          className={`absolute left-0 right-0 top-full mt-3 hidden rounded-[40px] border px-14 py-10 shadow-[0_8px_32px_rgba(0,0,0,0.06)] backdrop-blur-xl backdrop-saturate-150 transition-all duration-300 md:block ${t.panel} ${
            dropdownOpen
              ? "visible translate-y-0 opacity-100"
              : "invisible -translate-y-2 opacity-0"
          }`}
        >
          <div className="grid grid-cols-3 gap-10 font-linden">
            <div className="flex flex-col items-center">
              <Link
                href={ETHNIC_PATH}
                onClick={closeAll}
                tabIndex={dropdownOpen ? 0 : -1}
                className={`border-b ${t.divider} pb-2 text-[20px] tracking-[0.18em] transition-opacity duration-300 ${t.itemHover}`}
              >
                ETHNIC WEAR
              </Link>
              <ul className={`${mooli.className} mt-6 flex flex-col items-center gap-5`}>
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
              <ul className={`${mooli.className} mt-6 flex flex-col items-center gap-5`}>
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
              <Link
                href={BRIDAL_PATH}
                onClick={closeAll}
                tabIndex={dropdownOpen ? 0 : -1}
                className={`border-b ${t.divider} pb-2 text-[20px] tracking-[0.18em] transition-opacity duration-300 ${t.itemHover}`}
              >
                BRIDAL COLLECTION
              </Link>
            </div>
          </div>
        </div>
      </header>

      <div
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
        className={`fixed inset-0 z-[60] transition-opacity duration-300 md:hidden ${theme === "dark" ? "bg-black/30" : "bg-black/15"} ${drawerOpen ? "opacity-100" : "pointer-events-none opacity-0"}`}
      />

      <aside
        aria-hidden={!drawerOpen}
        className={`fixed bottom-0 left-0 top-0 z-[70] flex w-[72%] max-w-[320px] flex-col border-r backdrop-blur-md transition-transform duration-300 ease-out md:hidden ${phone.drawer} ${drawerOpen ? "translate-x-0" : "-translate-x-full"}`}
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
              stroke={phone.closeStroke}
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
          <ul className={`${mooli.className} mt-3`}>
            {ETHNIC_WEAR.map((item) => (
              <li key={item.label} className={`border-b ${phone.drawerLine}`}>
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
          <ul className={`${mooli.className} mt-3`}>
            {WESTERN_WEAR.map((item) => (
              <li key={item.label} className={`border-b ${phone.drawerLine}`}>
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
            href={BRIDAL_PATH}
            onClick={closeAll}
            tabIndex={drawerOpen ? 0 : -1}
            className="mt-7 block text-[15px] tracking-[0.18em]"
          >
            BRIDAL COLLECTION
          </Link>
        </div>

        <div
          className={`flex items-center justify-around border-t ${phone.drawerLine} px-7 py-5`}
        >
          {SOCIALS.map((social) => (
            <a
              key={social.label}
              href={social.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={social.label}
              tabIndex={drawerOpen ? 0 : -1}
              className="transition-opacity duration-300 hover:opacity-60"
            >
              <Image
                src={`/${social.icon}${iconSuffix}.png`}
                alt=""
                width={26}
                height={26}
                className={`${social.iconClass} object-contain`}
              />
            </a>
          ))}
        </div>
      </aside>
    </>
  );
}