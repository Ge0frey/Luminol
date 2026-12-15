"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AddressBox } from "./AddressBox";
import { ModeSwitch } from "./ModeSwitch";
import { useDraft, useLast } from "@/lib/client/store";

/** The header: brand, address box, the wording switch and the draft count. */
export function TopBar() {
  const { draft } = useDraft();
  return (
    <header className="top">
      <Link className="brand" href="/">Luminol</Link>
      <AddressBox />
      <ModeSwitch />
      <Link className="draftbtn" href="/draft">Draft <b>{draft.items.length}</b></Link>
    </header>
  );
}

/** The step bar: where this investigation is, and where it can go next. */
export function StepBar({ path = "" }: { path?: string }) {
  const { draft } = useDraft();
  const [last] = useLast();
  const mint = path.match(/^\/token\/([^/]+)/)?.[1] ?? (last?.mint || null);
  const caseHref = path.startsWith("/case/") ? path : `/case/${last?.caseId ?? "home"}`;
  const steps: { key: string; label: string; href: string | null; on: boolean; count?: string }[] = [
    { key: "case", label: "Case", href: caseHref, on: path.startsWith("/case/") },
    { key: "token", label: "Token", href: mint ? `/token/${mint}` : null, on: /^\/token\/[^/]+$/.test(path) || path.startsWith("/wallet/") },
    { key: "flows", label: "Flows", href: mint ? `/token/${mint}/flows` : null, on: path.endsWith("/flows") },
    { key: "patterns", label: "Patterns", href: mint ? `/token/${mint}/patterns` : null, on: path.endsWith("/patterns") },
    { key: "draft", label: "Draft", href: "/draft", on: path === "/draft", count: String(draft.items.length) },
  ];
  return (
    <nav className="steps" aria-label="Investigation">
      {steps.map((s) =>
        s.href ? (
          <Link key={s.key} href={s.href} aria-current={s.on ? "step" : undefined} className="stepbtn">
            <span>{s.label}</span>
            {s.count ? <em>{s.count}</em> : null}
          </Link>
        ) : (
          <span key={s.key} className="stepbtn off" aria-disabled="true" title="Open a token first">
            <span>{s.label}</span>
          </span>
        ),
      )}
    </nav>
  );
}

export function StepBarLive() {
  return <StepBar path={usePathname()} />;
}

export function Footer() {
  return (
    <footer className="foot">
      <Link href="/method">How Luminol counts</Link>
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Powered by Coingecko API</a>
      <span>Token, wallet, trade and transfer data from CoinGecko; SOL transfers from Helius. Findings computed by Luminol.</span>
    </footer>
  );
}
