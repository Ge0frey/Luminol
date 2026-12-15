/** Formatting shared by the server and the screens. No secrets, no I/O. */

export function short(address: string): string {
  return address.length > 10 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}

export function usd(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "no price";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000) return `${sign}$${Math.round(abs).toLocaleString("en-US")}`;
  if (abs >= 1) return `${sign}$${abs.toFixed(2)}`;
  if (abs === 0) return "$0";
  return `${sign}$${abs.toPrecision(3)}`;
}

export function price(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "no price";
  if (n >= 1) return `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (n === 0) return "$0";
  // Below $0.0001 the run of zeros is written as a count: $0.0₈175 is $0.00000000175.
  const zeros = Math.max(0, -Math.floor(Math.log10(n)) - 1);
  const digits = Math.round(n * 10 ** (zeros + 3));
  if (zeros < 4) return `$${n.toPrecision(3).replace(/0+$/, "")}`;
  const sub = String(zeros).replace(/\d/g, (c) => "₀₁₂₃₄₅₆₇₈₉"[Number(c)]);
  return `$0.0${sub}${String(digits >= 1000 ? 100 : digits).replace(/0+$/, "")}`;
}

export function amount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString("en-US", { maximumFractionDigits: 2 })}M`;
  if (n >= 1000) return Math.round(n).toLocaleString("en-US");
  return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

export function pct(n: number): string {
  if (Number.isInteger(n)) return `${n}%`;
  // Small shares keep two significant digits, so 0.03% doesn't read as 0.0%.
  if (Math.abs(n) < 1) return `${Number(n.toPrecision(2))}%`;
  return `${n.toFixed(1)}%`;
}

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
/** Small counts at the start of a plain sentence are spelled out. */
export function countWord(n: number): string {
  return n >= 0 && n < WORDS.length ? WORDS[n] : String(n);
}

export function utcTime(iso: string): string {
  return `${iso.slice(11, 16)} UTC`;
}

export function utcDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getUTCDate()} ${d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })} ${d.getUTCFullYear()}, ${iso.slice(11, 16)} UTC`;
}

export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 90) return `${s} seconds`;
  if (s < 5400) return `${Math.round(s / 60)} minutes`;
  if (s < 129600) return `${Math.round(s / 3600)} hours`;
  return `${Math.round(s / 86400)} days`;
}

export function duration(seconds: number): string {
  if (seconds < 90) return `${seconds} seconds`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} minutes`;
  if (seconds < 129600) return `${Math.round(seconds / 3600)} hours`;
  return `${Math.round(seconds / 86400)} days`;
}

export function explorerTx(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}`;
}

export function explorerAddress(address: string): string {
  return `https://explorer.solana.com/address/${address}`;
}

/** Removes control and bidirectional-override characters from names that come from token metadata. */
export function cleanName(s: string | null | undefined): string {
  return (s ?? "").replace(/[\u0000-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩﻿]/g, "").trim();
}
