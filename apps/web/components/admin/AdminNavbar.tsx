"use client";

import { motion } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const NAV = [
  { href: "/admin", label: "DASHBOARD" },
  { href: "/admin/products", label: "PRODUCTS" },
  { href: "/admin/orders", label: "ORDERS" },
  { href: "/admin/shipping", label: "SHIPPING" },
  { href: "/admin/audit", label: "AUDIT LOG" },
  { href: "/account", label: "MY PROFILE" },
];

const INSTAGRAM_URL = "https://www.instagram.com/kirthya_/";
const WHATSAPP_NUMBER = "919163786581";
const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}`;
const FACEBOOK_URL = "https://www.facebook.com/share/19nuzeqeM3/";
const MAP_URL = "https://share.google/iHdGY4qtenh50nL2S";

const SOCIALS = [
  { label: "Instagram", icon: "/insta-2.png", href: INSTAGRAM_URL, iconClass: "size-[22px]" },
  { label: "WhatsApp", icon: "/whatsapp-2.png", href: WHATSAPP_URL, iconClass: "size-[22px]" },
  { label: "Facebook", icon: "/fb-2.png", href: FACEBOOK_URL, iconClass: "size-[23px]" },
  { label: "Find us on the map", icon: "/map-2.png", href: MAP_URL, iconClass: "size-[21px]" },
];

const iconCls = "h-[23px] w-[23px] object-contain sm:h-[27px] sm:w-[27px]";
const fadeCls = "transition-opacity duration-300 hover:opacity-60";

export default function AdminNavbar() {
  const pathname = usePathname();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  const isActive = (href: string) => (href === "/admin" ? pathname === href : pathname.startsWith(href));

  const closeAll = () => {
    setDropdownOpen(false);
    setDrawerOpen(false);
  };

  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const onPointerDown = (e: PointerEvent) => {
      if (!headerRef.current?.contains(e.target as Node)) setDropdownOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAll();
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    media.addEventListener("change", closeAll);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      media.removeEventListener("change", closeAll);
    };
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [drawerOpen]);

  const logo = (className: string) => (
    <Image src="/logo-2.png" alt="Kirthya" width={42} height={52} priority className={`object-contain ${className}`} />
  );

  return (
    <>
      <header ref={headerRef} className="absolute left-1/2 top-5 z-50 w-[90%] max-w-[1400px] -translate-x-1/2">
        <motion.nav
          aria-label="Admin"
          initial={{ opacity: 0, y: -40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.8, ease: [0.76, 0, 0.24, 1] }}
          className="relative flex h-[82px] items-center justify-between px-6 sm:px-8 md:rounded-full md:border md:border-black/10 md:bg-white/40 md:px-10 md:shadow-[0_8px_32px_rgba(0,0,0,0.06)] md:backdrop-blur-xl md:backdrop-saturate-150"
        >
          <div className="flex flex-1 items-center">
            <button type="button" aria-label="Open menu" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)} className={`${fadeCls} md:hidden`}>
              <Image src="/sidebar-2.png" alt="" width={29} height={29} className={iconCls} />
            </button>
            <Link href="/" aria-label="Kirthya Home" onClick={closeAll} className="hidden md:block">
              {logo("h-[52px] w-[42px]")}
            </Link>
          </div>

          <div className="flex flex-1 items-center justify-center">
            <Link href="/" aria-label="Kirthya Home" onClick={closeAll} className="md:hidden">
              {logo("h-[44px] w-[35px] sm:h-[52px] sm:w-[42px]")}
            </Link>
            <button
              type="button"
              aria-haspopup="true"
              aria-expanded={dropdownOpen}
              onClick={() => setDropdownOpen((open) => !open)}
              className={`font-linden hidden whitespace-nowrap px-10 py-3.5 text-[17px] tracking-[0.16em] text-[#292929]! md:block ${fadeCls}`}
            >
              ADMIN MENU
            </button>
          </div>

          <div className="flex flex-1 items-center justify-end">
            <div className="flex translate-y-6 flex-col items-center gap-6 md:translate-y-0 md:flex-row md:gap-10">
              <Link href="/cart" aria-label="Shopping bag" onClick={closeAll} className={fadeCls}>
                <Image src="/cart-2.png" alt="" width={29} height={29} className={iconCls} />
              </Link>
              <Link href="/account" aria-label="My account" onClick={closeAll} className={fadeCls}>
                <Image src="/account-2.png" alt="" width={31} height={31} className="h-[27px] w-[27px] object-contain sm:h-[31px] sm:w-[31px]" />
              </Link>
            </div>
          </div>
        </motion.nav>

        <div
          aria-hidden={!dropdownOpen}
          className={`font-linden absolute left-0 right-0 top-full mt-3 hidden rounded-[40px] border border-black/10 bg-white/40 px-14 py-10 text-[#292929] shadow-[0_8px_32px_rgba(0,0,0,0.06)] backdrop-blur-xl backdrop-saturate-150 transition-all duration-300 md:block ${
            dropdownOpen ? "visible translate-y-0 opacity-100" : "invisible -translate-y-2 opacity-0"
          }`}
        >
          <ul className="grid grid-cols-3 justify-items-center gap-8">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={closeAll}
                  tabIndex={dropdownOpen ? 0 : -1}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={`text-[14px] tracking-[0.25em] ${fadeCls}`}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </header>

      <div
        onClick={closeAll}
        aria-hidden="true"
        className={`fixed inset-0 z-[60] bg-black/30 transition-opacity duration-300 md:hidden ${drawerOpen ? "opacity-100" : "pointer-events-none opacity-0"}`}
      />

      <aside
        aria-hidden={!drawerOpen}
        inert={!drawerOpen}
        className={`fixed bottom-0 left-0 top-0 z-[70] flex w-[72%] max-w-[320px] flex-col border-r border-white/40 bg-[#6b6455]/40 text-[#1f1f1f] shadow-[inset_0_1px_0_rgba(255,255,255,0.6),inset_0_0_30px_rgba(255,255,255,0.12)] backdrop-blur-md transition-transform duration-300 ease-out md:hidden ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="font-linden flex-1 overflow-y-auto px-7 py-6">
          <button type="button" aria-label="Close menu" onClick={closeAll}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#292929" strokeWidth="1.2" strokeLinecap="round">
              <path d="M4 4L20 20M20 4L4 20" />
            </svg>
          </button>

          <h2 className="mt-6 text-[18px] tracking-[0.18em]">ADMIN MENU</h2>

          <ul className="mt-5">
            {NAV.map((item) => (
              <li key={item.href} className="border-b border-white/35">
                <Link
                  href={item.href}
                  onClick={closeAll}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={`block py-3 text-[12px] tracking-[0.25em] ${isActive(item.href) ? "font-bold" : ""}`}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center justify-around border-t border-white/35 px-7 py-5">
          {SOCIALS.map((social) => (
            <a key={social.label} href={social.href} target="_blank" rel="noopener noreferrer" aria-label={social.label} className={fadeCls}>
              <Image src={social.icon} alt="" width={26} height={26} className={`${social.iconClass} object-contain`} />
            </a>
          ))}
        </div>
      </aside>
    </>
  );
}