import type { Metadata } from "next";
import { RuleArt } from "@/components/method/RuleArt";
import { SampleStrip } from "@/components/method/SampleStrip";
import { STABLECOINS } from "@/lib/known-tokens";
import { CONCENTRATION_RULE, MIN_TRADES } from "@/lib/rules/concentration";
import { BUSY_COUNTERPARTIES, EDGE_RULE, MAX_EDGES } from "@/lib/rules/edges";
import { LOOP_MAX_GAP, LOOP_MIN_TRADES, LOOPING_RULE, TOGETHER_MIN_SECONDS, TOGETHER_RULE } from "@/lib/rules/patterns";
import { TRADES_READ } from "@/lib/rules/trader";
import { SELLERS_CHECKED, TRAIL_RULE } from "@/lib/rules/trail";
import { baselines } from "@/lib/server/baseline";
import { SEED_COUNT } from "@/lib/server/flows";

export const metadata: Metadata = { title: "How Luminol counts", description: "Every rule, its threshold, and the sample it is compared with." };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** SC7: each rule and threshold in words, the sample behind the base rates, gaps in the data and what Luminol can't tell. Static. */
export default function MethodPage() {
  const { concentration, looping, together } = baselines;
  const sorted = [...(concentration?.distribution ?? [])].sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
  const reach = median === null ? 0 : sorted.filter((v) => v >= median).length;
  return (
    <section className="sc sc7" data-screen="SC7" aria-labelledby="t7">
      <div className="content">
        <header className="pagehead">
          <h2 id="t7">How Luminol counts</h2>
          <p>Every rule, its threshold and the sample it’s compared with. Luminol computes these; the trades and transfers come from CoinGecko and Helius.</p>
        </header>

        <section className="sampled onfield" aria-labelledby="h-sam">
          {concentration && median !== null ? (
            <>
              <div className="words">
                <h3 id="h-sam">The sample: {concentration.sampleSize} tokens, read on {day(concentration.sampledAt)}</h3>
                <p>Each drop is one token, placed by the share of its last {TRADES_READ} trades that five wallets made. {reach} of them are at {median}% or more.</p>
                <p>{concentration.selection} A small or new token may not be like them.</p>
                <p>A base rate says how common a pattern is. It doesn’t say how often the rule is wrong.</p>
              </div>
              <figure>
                <SampleStrip distribution={concentration.distribution} summary={`${concentration.sampleSize} sampled tokens by the share of trades five wallets made, from ${sorted[0]}% to ${sorted.at(-1)}%. ${reach} are at ${median}% or more.`} />
              </figure>
            </>
          ) : (
            <div className="words"><h3 id="h-sam">No sample yet</h3><p>Findings are shown without a base rate until one is read.</p></div>
          )}
        </section>

        <div className="rules">
          <article className="rule" id="rule-top5">
            <p className="numeral">5<span>busiest wallets, at least {MIN_TRADES} trades</span></p>
            <h3>Who makes the trades</h3>
            <div>
              <p>Count the last {TRADES_READ} trades by wallet, add up the five busiest, and divide. Below {MIN_TRADES} trades, Luminol lists them and makes no comparison.</p>
              <p>One transaction by one wallet is one trade. When one wallet buys what another sells in the same transaction, that is two trades, one for each. CoinGecko lists a swap once for every pool it passed through, so Luminol adds those parts up and reads back until it has {TRADES_READ}.</p>
              <p>A trade belongs to the wallet whose token balance it changed. CoinGecko names the wallet that paid the network fee, which can be an app paying for many people, so Luminol reads each transaction from Helius. When Helius isn’t available, trades stay under the fee payer, the finding says so, and it isn’t compared with the sample. All the rules below use the same trades.</p>
              <p className="ver">Rule {CONCENTRATION_RULE.id}, version {CONCENTRATION_RULE.version}. {concentration ? `Compared with ${concentration.sampleSize} sampled tokens.` : "No base rate yet."}</p>
            </div>
            <RuleArt k="top5" />
          </article>

          <article className="rule" id="rule-together">
            <p className="numeral">{TOGETHER_MIN_SECONDS}<span>separate seconds or more</span></p>
            <h3>Wallets that trade together</h3>
            <div>
              <p>Two wallets on the same side in the same second, in at least {TOGETHER_MIN_SECONDS} different seconds of the last {TRADES_READ} trades. Two bots reacting to one price can do this without knowing each other. On a token with several trades a second, it can be chance.</p>
              <p className="ver">Rule {TOGETHER_RULE.id}, version {TOGETHER_RULE.version}. {together ? `${together.matched} of ${together.sampleSize} sampled tokens have such a pair${(together.matched ?? 0) > together.sampleSize / 2 ? ", so one pair says little by itself" : ""}.` : "No base rate yet."}</p>
            </div>
            <RuleArt k="together" />
          </article>

          <article className="rule" id="rule-looping">
            <p className="numeral">{LOOP_MAX_GAP * 100}%<span>or less between bought and sold, over {LOOP_MIN_TRADES}+ trades</span></p>
            <h3>A wallet that trades in a loop</h3>
            <div>
              <p>One wallet, {LOOP_MIN_TRADES} trades or more, whose total bought and total sold are within {LOOP_MAX_GAP * 100}% of each other in dollars. The order of its trades doesn’t matter. Market makers and arbitrage bots do this all day.</p>
              <p>A transaction that buys and sells at once leaves the wallet’s balance where it was. That is neither a buy nor a sale, so it isn’t one of the {LOOP_MIN_TRADES}, and it never matches another wallet’s trade.</p>
              <p className="ver">Rule {LOOPING_RULE.id}, version {LOOPING_RULE.version}. {looping ? `${looping.matched} of ${looping.sampleSize} sampled tokens have such a wallet.` : "No base rate yet."}</p>
            </div>
            <RuleArt k="looping" />
          </article>

          <article className="rule" id="rule-next">
            <p className="numeral">{SELLERS_CHECKED}<span>largest sellers in the window</span></p>
            <h3>What sellers bought next</h3>
            <div>
              <p>The first buy after a wallet’s last sale, leaving out the token itself, SOL and {STABLECOINS.length} stablecoins. Each buy is checked against the wallet’s own balance, so a token it only passed through on the way to another doesn’t count. A sale that left the balance where it was doesn’t count either.</p>
              <p>A wallet counts as machine-like with 10 trades of the token or more, five tokens or more, or a buy and a sale of one token within 30 seconds, all inside the window of those trades. SOL and stablecoins don’t count as tokens. Results are given with and without those wallets.</p>
              <p className="ver">Rule {TRAIL_RULE.id}, version {TRAIL_RULE.version}. Computed per token; no base rate is claimed.</p>
            </div>
            <RuleArt k="next" />
          </article>

          <article className="rule" id="rule-edges">
            <p className="numeral">{MAX_EDGES}<span>largest transfers drawn, with the total</span></p>
            <h3>Money sent from wallet to wallet</h3>
            <div>
              <p>The graph starts from {SEED_COUNT} wallets: the busiest traders, the largest holders, then the traders with the most profit. It draws the token they sent and received, and their SOL once you expand them. Transfers between the same two wallets are added up.</p>
              <p>A transfer that belongs to a swap is left out, also when an app paid for the swap. So is SOL that came back to a wallet in a transaction it paid for itself, or that it exchanged for something else, and SOL worth less than $1.</p>
              <p>Pools, vaults and multisigs are program accounts: they hold money for many people, so they can’t be expanded. Neither can a busy address, one that dealt with {BUSY_COUNTERPARTIES} or more others on its latest page of transfers in 7 days. Swaps don’t count toward that.</p>
              <p className="ver">Rule {EDGE_RULE.id}, version {EDGE_RULE.version}. Computed per token; no base rate is claimed.</p>
            </div>
            <RuleArt k="edges" />
          </article>
        </div>

        <div className="limits">
          <section aria-labelledby="h-gap">
            <h3 id="h-gap">Gaps in the data</h3>
            <ul>
              <li><b>Only recent trades are read</b>Luminol reads a token’s last {TRADES_READ}. On a busy token that is a few minutes; each finding gives its window.</li>
              <li><b>Holders and traders are beta data</b>CoinGecko marks both as beta. Luminol shows the time of each reading.</li>
              <li id="rule-wallet"><b>A wallet’s holdings and profit are CoinGecko’s figures</b>Luminol shows them as they come. Its trade list can include trades it only paid the fee for, and the panel says how many.</li>
              <li><b>SOL comes from a second source</b>Helius supplies SOL transfers. When it doesn’t answer, token transfers stay and the graph says what’s missing.</li>
            </ul>
          </section>
          <section aria-labelledby="h-cant">
            <h3 id="h-cant">What Luminol can’t tell you</h3>
            <ul>
              <li><b>Who owns a wallet</b>Labels come from CoinGecko, and most wallets have none. Two wallets can belong to one person without any sign of it here.</li>
              <li><b>Whether a person is behind a trade</b>Some addresses that buy and sell belong to an app’s own program and never sign for themselves. They count as wallets here when nothing marks them as a pool.</li>
              <li><b>Why people traded</b>Every pattern here has an innocent explanation, and the finding names it.</li>
              <li><b>Whether a seller left</b>“No later buy seen” means exactly that. Their SOL may have moved to another wallet.</li>
            </ul>
          </section>
        </div>
      </div>
    </section>
  );
}
