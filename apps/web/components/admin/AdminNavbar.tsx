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
  { href: "/admin/customizations", label: "CUSTOMIZATIONS" },
  { href: "/admin/shipping", label: "SHIPPING" },
  { href: "/admin/audit", label: "AUDIT LOG" },
];

const SOCIALS = [
  {
    label: "Instagram",
    href: "https://instagram.com",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    label: "WhatsApp",
    href: "https://wa.me/",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
        <path d="M3 21l1.6-4.8A9 9 0 1 1 8 19.5L3 21z" />
        <path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.5-2-1-1 .8c-1-.4-2-1.4-2.4-2.4l.8-1-1-2L9 8.5z" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    label: "Facebook",
    href: "https://facebook.com",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
        <path d="M14 8V6.5c0-.7.3-1 1-1h2V2h-3c-3 0-4.5 1.8-4.5 4.3V8H7v3.5h2.5V22H14V11.5h2.8L17.2 8H14z" />
      </svg>
    ),
  },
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

  // Close on outside click, Escape, or when the screen crosses the mobile breakpoint.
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

  // Stop the page scrolling behind the drawer.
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
          className="relative flex h-[82px] items-center justify-between px-6 sm:px-8 md:rounded-full md:border md:border-white/40 md:bg-[#6b6455]/20 md:px-10 md:shadow-[0_4px_25px_rgba(0,0,0,0.08)] md:backdrop-blur-sm"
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
              className={`font-linden hidden whitespace-nowrap rounded-full border px-10 py-3.5 text-[17px] tracking-[0.16em] text-[#292929]! transition-all duration-300 hover:border-white/80 hover:bg-white/15 md:block ${
                dropdownOpen ? "border-white/80 bg-white/15" : "border-white/30"
              }`}
            >
              ADMIN MENU
            </button>
          </div>

          <div className="flex flex-1 items-center justify-end">
            <div className="flex flex-col items-center gap-3 md:flex-row md:gap-10">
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
          className={`font-linden absolute left-0 right-0 top-full mt-3 hidden rounded-[40px] border border-white/40 bg-[#6b6455]/30 px-14 py-10 text-[#1f1f1f] shadow-[0_4px_25px_rgba(0,0,0,0.08)] backdrop-blur-md transition-all duration-300 md:block ${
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
              {social.icon}
            </a>
          ))}
        </div>
      </aside>
    </>
  );
}