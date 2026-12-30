"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
export default function AccountButton({ user }: { user: string | null }) {
  const chat = useTranslations("Chat");
  const account = useTranslations("Account");
  const [failed, setFailed] = useState(false);
  async function logout() {
    const response = await fetch("/api/account", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    }).catch(() => null);
    if (response?.ok) window.location.reload();
    else setFailed(true);
  }
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const t = useTranslations("Navbar");
  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !menuRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }

    document.addEventListener("pointerdown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("pointerdown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen]);

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        aria-label={t("account")}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        onClick={() => setIsOpen(!isOpen)}
        className="rounded-lg px-2 py-1 text-xl hover:bg-zinc-100 dark:hover:bg-zinc-800"
      >
        {user ? <span className="grid size-7 place-items-center rounded-full bg-teal-800 text-sm font-bold text-white">{user[0].toUpperCase()}</span> : "👤"}
      </button>

      {isOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-52 rounded-lg border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
        >
          {user ? <>
            <p className="truncate px-3 py-2 text-sm">{user}</p>
            <p className="px-3 text-xs opacity-70">{account(user === "owner" ? "owner" : "reader")}</p>
            <Link href="/ai/bookings" role="menuitem" prefetch={false} onClick={() => setIsOpen(false)}
              className="mt-2 block rounded px-3 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800">
              {chat(user === "owner" ? "manage" : "mine")}
            </Link>
            <button type="button" role="menuitem" className="mt-2 cursor-pointer px-3 py-2 text-sm" onClick={logout}>{account("logout")}</button>
            {failed && <p role="alert">{account("failed")}</p>}
          </> : <>
          <Link
            role="menuitem"
            href="/login"
            onClick={() => setIsOpen(false)}
            className="block rounded px-3 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
           {t("login")}
          </Link>

          <Link
            role="menuitem"
            href="/register"
            onClick={() => setIsOpen(false)}
            className="block rounded px-3 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            {t("register")}
          </Link>
          </>}
        </div>
      )}
    </div>
  );
}