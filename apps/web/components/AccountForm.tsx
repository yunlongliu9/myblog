"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

export default function AccountForm({ action, next }: { next: string; action: "login" | "register" }) {
  const t = useTranslations("Account");
  const nav = useTranslations("Navbar");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const register = action === "register";
  const other = register ? "login" : "register";
  // Never redirect to a caller-supplied URL.
  const destination = next === "chat" ? "/ai" :
    next === "bookings" ? "/ai/bookings" :
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(next) ? "/ai/bookings/" + next : "/explore/map";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/account", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, action }),
      });
      if (response.ok) return window.location.replace(destination);
      setError((await response.json()).error);
    } catch {
      setError("failed");
    }
    setBusy(false);
  }

  return (
    <main className="mx-auto max-w-md px-6 py-20">
      <h1 className="font-serif text-5xl">{nav(action)}</h1>
      <p className="mt-4 text-sm opacity-75">{t(register ? "readOnly" : "welcome")}</p>
      <form method="post" onSubmit={submit} className="my-8 grid gap-5 text-sm">
        <label>{t("name")}
          <input required autoComplete="username" name="name" pattern="[a-zA-Z0-9_\-]{3,32}" maxLength={32}
            className="mt-2 block w-full rounded-lg border border-zinc-400 p-3" />
        </label>
        <label>{t("password")}
          <input required name="password" type="password" minLength={10} maxLength={128}
            autoComplete={register ? "new-password" : "current-password"}
            className="mt-2 block w-full rounded-lg border border-zinc-400 p-3" />
        </label>
        {register && <p className="text-xs opacity-75">{t("invalid")}</p>}
        {error && <p role="alert" className="text-red-500">{t(error)}</p>}
        <button disabled={busy} className="cursor-pointer rounded-lg bg-teal-800 p-3 text-white hover:bg-teal-700 disabled:opacity-50">{nav(action)}</button>
      </form>
      <Link href={"/" + other + (destination === "/explore/map" ? "" : "?next=" + next)} className="underline underline-offset-4">{nav(other)} →</Link>
    </main>
  );
}
