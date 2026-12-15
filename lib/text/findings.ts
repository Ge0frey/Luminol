import type { Finding } from "@/lib/types";
import { amount, countWord, duration, pct, short, usd, utcTime } from "@/lib/format";

export type Mode = "plain" | "technical";

export interface FindingText {
  /** The finding sentence. */
  head: string;
  /** What it means and its innocent explanations, at body size under the sentence. */
  more: string;
}

const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0));
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

function baseRatePlain(f: Finding, what: string): string {
  if (!f.baseRate) return "It isn’t compared with a sample.";
  return `In our sample of ${f.baseRate.sampleSize} tokens, ${f.baseRate.atOrAbove} ${what}.`;
}
function baseRateTech(f: Finding, what: string): string {
  if (!f.baseRate) return "Base rate: none.";
  return `Base rate: ${f.baseRate.atOrAbove} of ${f.baseRate.sampleSize} sampled tokens ${what}.`;
}
/** A pattern that most sampled tokens show is ordinary, and the finding says so. */
const mostHave = (f: Finding) => f.baseRate !== null && f.baseRate.atOrAbove > f.baseRate.sampleSize / 2;
function windowTech(f: Finding): string {
  return f.window ? `${utcTime(f.window.from).replace(" UTC", "")} to ${utcTime(f.window.to)}` : "no window";
}
const ruleTech = (f: Finding) => `Rule ${f.rule.id} v${f.rule.version}.`;

/** F8: one set of values, two wordings. Numbers come only from the finding's values, so both modes show the same numbers. */
export function findingText(f: Finding, mode: Mode): FindingText {
  const t = wording(f, mode);
  if (!f.values.byPayer) return t;
  // Its trades could only be listed by who paid the fee. The finding says so wherever it is read.
  const caveat = mode === "plain" ? "Each trade is counted under the wallet that paid its network fee, which can be an app paying for many people." : "Trades attributed to fee payers, not traders: Helius wasn’t available.";
  return { head: t.head, more: `${t.more} ${caveat}` };
}

function wording(f: Finding, mode: Mode): FindingText {
  const v = f.values;
  const sym = s(v.symbol) || "this token";
  switch (f.kind) {
    case "trade_concentration": {
      const k = n(v.topWallets);
      if (mode === "plain")
        return {
          head: `${countWord(k)} wallets made ${n(v.topTrades)} of the last ${n(v.trades)} trades.`,
          more: `That is ${pct(n(v.sharePct))} of them, from ${n(v.wallets)} wallets in all. They may be market makers, whose job is to trade often. ${baseRatePlain(f, "were this concentrated or more")}`,
        };
      return {
        head: `Top-${k} wallet share: ${pct(n(v.sharePct))} (${n(v.topTrades)} of ${n(v.trades)} trades).`,
        more: `${n(v.wallets)} unique wallets, ${windowTech(f)}. ${ruleTech(f)} ${baseRateTech(f, "at or above")} Market makers can produce the same result.`,
      };
    }
    case "seller_trail": {
      const checked = n(v.checked);
      const none = n(v.none);
      const top = s(v.topSymbol);
      const topCount = n(v.topCount);
      const without = `${n(v.noneHuman)} of ${n(v.checkedHuman)}`;
      const age = v.sinceSale === null || v.sinceSale === undefined ? null : n(v.sinceSale);
      const early = age === null ? "" : `The typical one had sold about ${duration(age)} before we looked${age < 86_400 ? ", so a later buy may still come" : ""}. `;
      const bought = checked - none - n(v.history);
      const unread = n(v.history) ? `For ${n(v.history)} we couldn’t read back far enough. ` : "";
      // The sentence leads with the larger group.
      const mostBought = bought > none && v.boughtHuman !== undefined;
      if (mode === "plain" && mostBought)
        return {
          head: `After selling, ${bought} of ${checked} sellers bought another token.`,
          more: `${topCount > 1 ? `${top} drew the most, with ${topCount}. ` : "No two of them chose the same one. "}${none ? `For ${none} we see no later buy. ${early}` : ""}${unread}Without wallets that trade like machines, it is ${n(v.boughtHuman)} of ${n(v.checkedHuman)}.`,
        };
      if (mode === "plain")
        return {
          head: `After selling, ${none} of ${checked} sellers made no later buy we can see.`,
          more: `${early}${topCount ? `${topCount === 1 ? "One" : `Another ${topCount}`} bought ${top} next. ` : ""}${unread}Without wallets that trade like machines, it is ${without}. “No later buy seen” doesn’t mean they left: their SOL may have moved on.`,
        };
      return {
        head: `Seller trail: ${mostBought ? `${bought} of ${checked} bought another token, ${none} with no later buy seen` : `${none} of ${checked} with no later buy seen`}${topCount ? `, ${topCount} to ${top}` : ""}.`,
        more: `First buy after the last ${sym} sale, ignoring SOL and stablecoins. ${age === null ? "" : `Median time since the sale where none is seen: ${duration(age)}. `}Not enough history: ${n(v.history)}. Excluding machine-like wallets (10+ trades of ${sym}, 5+ tokens, or a buy and sell within 30 s): ${without} with no later buy${v.boughtHuman === undefined ? "" : `, ${n(v.boughtHuman)} bought`}. ${ruleTech(f)} Expand a wallet to see whether its SOL moved.`,
      };
    }
    case "together": {
      if (!v.found)
        return mode === "plain"
          ? { head: `No two wallets traded on the same side in the same second 3 or more times.`, more: `Not found in the last ${n(v.trades)} trades. ${baseRatePlain(f, "had a pair like this")}` }
          : { head: `Same side, same second: not found in ${n(v.trades)} trades.`, more: `${ruleTech(f)} 3 or more separate seconds. ${baseRateTech(f, "with a pair")}` };
      const secs = n(v.seconds);
      if (mode === "plain")
        return {
          head: `Two wallets traded on the same side in the same second, ${secs} times.`,
          more: `They traded together. Two bots reacting to one price would look the same. ${n(v.pairs) > 1 ? `${n(v.pairs)} pairs did this; this is the most frequent. ` : ""}${baseRatePlain(f, "had a pair like this")}${mostHave(f) ? " Most have one, so it says little by itself." : ""}`,
        };
      return {
        head: `Same side, same second: ${secs} separate seconds, 2 wallets.`,
        more: `${short(s(f.wallets[0]))} and ${short(s(f.wallets[1]))}; pairs found: ${n(v.pairs)}. ${ruleTech(f)} 3 or more separate seconds. ${baseRateTech(f, "with a pair")} Bots quoting one price can produce it.`,
      };
    }
    case "looping": {
      if (!v.found)
        return mode === "plain"
          ? { head: `No wallet traded ${sym} 6 or more times and came out almost level.`, more: `Not found in the last ${n(v.trades)} trades. ${baseRatePlain(f, "had a wallet like this")}` }
          : { head: `Looping: not found in ${n(v.trades)} trades.`, more: `${ruleTech(f)} 6 or more trades, totals within 10%. ${baseRateTech(f, "with a match")}` };
      const count = n(v.matches);
      if (mode === "plain")
        return {
          head: count > 1 ? `${countWord(count)} wallets each traded ${sym} 6 or more times and came out almost level.` : `One wallet traded ${sym} ${n(v.loopTrades)} times and came out almost level.`,
          more: `${count > 1 ? `The busiest made ${n(v.loopTrades)} trades. ` : ""}What it bought and what it sold are within ${pct(n(v.gapPct))} of each other in dollars. Market makers and arbitrage bots trade this way for a living. ${baseRatePlain(f, "had a wallet like this")}`,
        };
      return {
        head: `Looping: ${count} wallet${count > 1 ? "s" : ""}, busiest ${n(v.loopTrades)} trades, buys and sells within ${pct(n(v.gapPct))} in USD.`,
        more: `${ruleTech(f)} 6 or more trades, totals within 10%. ${baseRateTech(f, "with a match")} Market making and arbitrage both produce it.`,
      };
    }
    case "graph_view": {
      const edges = n(v.edges);
      const largest = v.largestUsd === null || v.largestUsd === undefined ? null : n(v.largestUsd);
      if (mode === "plain")
        return {
          head: `Money between ${n(v.nodes)} wallets and accounts: ${edges} direct ${edges === 1 ? "transfer" : "transfers"}${largest !== null ? `, the largest ${usd(largest)} from ${short(s(v.largestFrom))} to ${short(s(v.largestTo))}` : ""}.`,
          more: [
            `${n(v.removedSwapLegs)} swap halves were left out${n(v.unchecked ?? 0) ? "" : ", so only money sent from wallet to wallet is drawn"}.`,
            n(v.solEdges) ? `${n(v.solEdges)} of the transfers are plain SOL.` : "",
            n(v.unchecked ?? 0) ? `For ${n(v.unchecked)} of the wallets read, some transfers may still be swaps whose fee another wallet paid: Helius didn’t answer.` : "",
            n(v.unread ?? 0) ? `${n(v.unread)} ${n(v.unread) === 1 ? "wallet" : "wallets"} couldn’t be read.` : "",
          ].filter(Boolean).join(" "),
        };
      return {
        head: `Graph view: ${n(v.nodes)} nodes, ${edges} of ${n(v.total)} edges, largest first${largest !== null ? ` (${usd(largest)}, ${short(s(v.largestFrom))} → ${short(s(v.largestTo))})` : ""}.`,
        more: `Swap legs removed: ${n(v.removedSwapLegs)}. SOL edges: ${n(v.solEdges)} (Helius). ${n(v.unchecked ?? 0) ? `Swaps not checked for ${n(v.unchecked)} wallets (Helius unavailable). ` : ""}${n(v.unread ?? 0) ? `Wallets not read: ${n(v.unread)}. ` : ""}Token edges: CoinGecko transfers merged by sender, receiver and token. ${ruleTech(f)}`,
      };
    }
    case "wallet_profile": {
      const who = s(v.label) || short(f.subject.address);
      const money = (x: unknown) => (x === null || x === undefined ? "unknown" : usd(n(x)));
      const holds = v.holdingsUsd === null || v.holdingsUsd === undefined ? "holdings with no price" : `${usd(n(v.holdingsUsd))} in tokens`;
      const paid = n(v.paidOnly ?? 0);
      const solKnown = v.solIn !== null && v.solIn !== undefined;
      if (mode === "plain")
        return {
          head: `${who} made ${n(v.trades)}${v.more ? " or more" : ""} trades in the last ${n(v.days)} days and holds ${holds}.`,
          more: `${paid ? `At least ${paid} of those moved none of its own tokens: it paid the fee for another wallet, or ended where it started. ` : ""}CoinGecko counts ${money(v.realizedUsd)} of realized profit and ${money(v.unrealizedUsd)} unrealized. ${solKnown ? `It received ${amount(n(v.solIn))} SOL and sent ${amount(n(v.solOut))} SOL. ` : ""}${v.label ? `“${s(v.label)}” is ${s(v.labelSource)}’s label: it says who the wallet might be, not who owns it.` : "It has no public label."}`,
        };
      return {
        head: `Wallet ${short(f.subject.address)}: ${n(v.trades)}${v.more ? "+" : ""} trades in ${n(v.days)} d, ${holds}.`,
        more: `Realized PnL ${money(v.realizedUsd)}, unrealized ${money(v.unrealizedUsd)} (CoinGecko). ${solKnown ? `SOL in ${amount(n(v.solIn))}, out ${amount(n(v.solOut))} (Helius). ` : "SOL: not read. "}${v.counterparties === null || v.counterparties === undefined ? "" : `Direct counterparties: ${n(v.counterparties)}. `}${paid ? `Trades with no change to its own token balances: ${paid} or more. ` : ""}Type: ${s(v.type)}. Label: ${v.label ? `${s(v.label)} (${s(v.labelSource)})` : "none"}. ${ruleTech(f)}`,
      };
    }
  }
}
