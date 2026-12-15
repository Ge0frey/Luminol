"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { AddressBox } from "@/components/AddressBox";
import { ModeSwitch } from "@/components/ModeSwitch";
import { Sig } from "@/components/Sig";
import { useMode } from "@/lib/client/store";
import { countWord, utcDateTime } from "@/lib/format";
import type { Scene } from "@/lib/landing";
import { findingText } from "@/lib/text/findings";
import { clamp, drawRest, drawStage, makeDots, makeForms, smooth, STEPS, type Forms, type Palette } from "./dots";

/** One unit of scroll per step; in the last 0.6 the dot grows and the case section slides over it. */
const END = STEPS + 0.6;

/** The landing page: 300 real trades from the finished case, rearranged by scrolling. */
export function Landing({ scene }: { scene: Scene }) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const rest = useRef<HTMLCanvasElement>(null);
  const dots = useMemo(() => makeDots(scene), [scene]);
  useEffect(() => {
    if (!stage.current || !canvas.current || !rest.current) return;
    return animate({ stage: stage.current, canvas: canvas.current, rest: rest.current, scene, dots });
  }, [scene, dots]);

  const { symbol } = scene;
  const top = countWord(scene.top).toLowerCase();
  const rare = scene.atOrAbove / scene.sampleSize <= 0.1;
  return (
    <div data-page="landing">
      <a className="skip" href="#main">Skip to the page</a>
      <header className="l-nav">
        <span className="brand">Luminol</span>
        <Link href="/case/home">Finished case</Link>
      </header>
      <main id="main">
        <div className="stage" ref={stage}>
          <div className="pinned">
            <canvas ref={canvas} aria-hidden="true" />
            <div className="step" data-step="0">
              <h1>Every dot is one trade in {symbol}. The solid ones came from just {top} wallets.</h1>
              <AddressBox landing />
            </div>
            <div className="step" data-step="1">
              <h2><b>{scene.counts.length}</b> wallets</h2>
              <p>The same {scene.trades} trades, gathered by who made them. {countWord(scene.top)} wallets made {scene.topTrades}. They may be market makers, whose job is to trade often.</p>
            </div>
            <div className="step" data-step="2">
              <h2><b>{scene.graph.edges.length}</b> transfers</h2>
              <p>
                Follow money from wallet to wallet, past the token{scene.toDeveloper === scene.top ? `: all ${top} sent ${symbol} to its developer` : ""}. Wider streams carry more; the broken ones are SOL.
                {scene.graph.removedSwapLegs ? ` ${scene.graph.removedSwapLegs} swap halves are left out, and the page says so.` : ""}
              </p>
            </div>
            <div className="step" data-step="3">
              <h2><b>{scene.atOrAbove}</b> in {scene.sampleSize}</h2>
              <p>How common is that? Each column is a sampled token, filled to its top {top} wallets’ share. {rare ? `${symbol} stands among the fullest.` : `${symbol} is the column of dots.`}</p>
            </div>
            <div className="step" data-step="4">
              <h2><b>1</b> transaction</h2>
              <p>Behind every dot is a signed Solana transaction. <Sig s={scene.signature} /></p>
            </div>
          </div>
          <ol className="marks" aria-hidden="true">{Array.from({ length: STEPS }, (_, k) => <li key={k} />)}</ol>
        </div>
        <section className="l-case" aria-labelledby="h-case">
          <h2 id="h-case">What you pin becomes one link.</h2>
          <TwoWordings scene={scene} />
          <div className="l-why">
            <p>Publishing freezes the case. Nobody can edit it afterwards, you included; a change makes a new version with its own link.</p>
            <p>Readers need no account. They choose the wording and open the transactions themselves.</p>
            <Link className="btn main" href="/case/home">Read the finished case</Link>
          </div>
        </section>
      </main>
      <footer className="l-foot">
        <canvas ref={rest} aria-hidden="true" />
        <p className="fine">
          <span>{scene.trades} trades in {symbol}, captured {utcDateTime(scene.capturedAt)}, at rest.</span>
          <Link href="/method">How Luminol counts</Link>
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Powered by Coingecko API</a>
          <span>Trades and transfers from CoinGecko; SOL transfers from Helius.</span>
        </p>
      </footer>
    </div>
  );
}

/** One finding from the case, said twice: the switch is the same one the case page uses. */
function TwoWordings({ scene }: { scene: Scene }) {
  const [mode] = useMode();
  const t = findingText(scene.finding, mode);
  return (
    <div className="l-two">
      <ModeSwitch />
      <p className="lead">{t.head}</p>
      <p>{t.more}</p>
    </div>
  );
}

function palette(el: HTMLElement): Palette {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return { field: v("--color-field"), ink: v("--color-on-field"), dot: v("--color-dot"), onDot: v("--color-on-dot"), display: v("--font-anybody") || "sans-serif", text: v("--font-archivo") || "sans-serif" };
}

/** Ties the drawing to the scroll position until the page is left. Returns the cleanup. */
function animate({ stage, canvas, rest, scene, dots }: { stage: HTMLElement; canvas: HTMLCanvasElement; rest: HTMLCanvasElement; scene: Scene; dots: ReturnType<typeof makeDots> }) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const steps = [...stage.querySelectorAll<HTMLElement>("[data-step]")];
  const marks = [...stage.querySelectorAll<HTMLElement>(".marks li")];
  const colors = palette(stage);
  let forms: Forms | null = null;
  let shown = 0;
  let frame = 0;
  let timer = 0;
  let live = true;

  const where = () => {
    const r = stage.getBoundingClientRect();
    return clamp(-r.top / (r.height - window.innerHeight), 0, 1) * END;
  };
  const draw = () => {
    if (!forms) return;
    drawStage(canvas, forms, scene, dots, shown, colors);
    const i = Math.min(STEPS - 1, Math.floor(shown));
    const part = shown - i;
    const last = i === STEPS - 1;
    steps.forEach((s, k) => {
      const o = k === i ? (last ? 1 - smooth(0.3, 0.5, part) : 1 - smooth(0.42, 0.6, part)) : k === i + 1 ? smooth(0.8, 0.98, part) : 0;
      s.style.opacity = String(o);
      s.style.visibility = o < 0.02 ? "hidden" : "visible";
    });
    marks.forEach((m, k) => m.classList.toggle("on", k === (!last && part > 0.75 ? i + 1 : i)));
    stage.classList.toggle("paper", last && smooth(0.45, 1, part) > 0.55);
  };
  const tick = () => {
    frame = 0;
    const target = where();
    if (still.matches) {
      // Reduced motion: each step shows finished, and switches without travel.
      const step = Math.floor(target);
      shown = step >= STEPS - 1 ? target : target - step > 0.6 ? step + 1 : step;
      draw();
      return;
    }
    shown += (target - shown) * 0.16;
    if (Math.abs(target - shown) < 0.0008) shown = target;
    draw();
    if (shown !== target) frame = requestAnimationFrame(tick);
  };
  const kick = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };
  const start = () => {
    if (!live) return;
    forms = makeForms(canvas, scene, dots, colors.display);
    shown = where();
    draw();
    drawRest(rest, dots, colors);
    if (still.matches) kick();
  };

  let width = window.innerWidth;
  let height = window.innerHeight;
  const resized = () => {
    // A phone's address bar sliding away is not a resize.
    const bar = window.innerWidth < 900 && Math.abs(window.innerHeight - height) < 130;
    if (window.innerWidth === width && (bar || window.innerHeight === height)) return;
    width = window.innerWidth;
    height = window.innerHeight;
    clearTimeout(timer);
    timer = window.setTimeout(start, 120);
  };

  window.addEventListener("scroll", kick, { passive: true });
  window.addEventListener("resize", resized);
  still.addEventListener("change", start);
  start();
  // The dots are measured from the drawn number, so they are placed again once its font has loaded.
  document.fonts
    .load(`900 80px ${colors.display}`, "0123456789")
    .then(() => document.fonts.ready)
    .then(start, () => {});
  return () => {
    live = false;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    window.removeEventListener("scroll", kick);
    window.removeEventListener("resize", resized);
    still.removeEventListener("change", start);
  };
}
