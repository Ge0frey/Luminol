"use client";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { api, ClientApiError } from "@/lib/client/api";

/** Base58, 32–44 characters: checked here so bad input never reaches the server. */
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

type Resolved = { kind: "token" | "pool"; token: string } | { kind: "wallet" | "program"; address: string };

/** F1: paste a token, pool or wallet; the right screen opens. The text stays in the box after an error. */
export function AddressBox({ landing = false }: { landing?: boolean }) {
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const a = value.replace(/[\s​-‏⁠﻿]/g, "");
    if (!a) return setMsg("Paste an address first.");
    if (!ADDRESS.test(a)) return setMsg("That isn’t a Solana address. Addresses are 32 to 44 letters and digits, without 0, O, I or l.");
    setBusy(true);
    setMsg("Looking it up…");
    try {
      const { data } = await api<Resolved>(`/api/resolve?address=${encodeURIComponent(a)}`);
      setMsg("");
      if (data.kind === "token" || data.kind === "pool") router.push(`/token/${data.token}`);
      else if (data.kind === "wallet") router.push(`/wallet/${data.address}`);
      else setMsg("This is a program account (a pool, vault or multisig) that CoinGecko doesn’t list as a pool. Paste a token or a wallet instead.");
    } catch (err) {
      setMsg(err instanceof ClientApiError ? err.body.message : "The lookup failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="addr" onSubmit={submit} noValidate>
      <label className="vh" htmlFor={id}>{landing ? "Check a token yourself" : "Token, pool or wallet address"}</label>
      <input id={id} type="text" autoComplete="off" spellCheck={false} placeholder="Paste a token, pool or wallet address" value={value} onChange={(e) => setValue(e.target.value)} />
      <button type="submit" disabled={busy}>{busy ? "Opening…" : "Open"}</button>
      <p className="addr-msg" role="status">{msg}</p>
    </form>
  );
}
