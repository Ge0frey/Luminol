/** Shared contracts between the server routes, the rules and the screens. */

export type Source = "coingecko" | "helius" | "luminol" | "bundled";

/** Every read returns data plus meta. */
export interface Meta {
  source: Source | Source[];
  capturedAt: string;
  window?: Window | null;
  cached: boolean;
  /** Plain-language notes about what is missing or partial. */
  gaps: string[];
}

export interface Envelope<T> {
  data: T;
  meta: Meta;
}

export type ErrorCode =
  | "invalid"
  | "unknown"
  | "not_token"
  | "not_wallet"
  | "not_expandable"
  | "rate_limited"
  | "no_transfers"
  | "too_few_sellers"
  | "too_few_trades"
  | "bad_proof"
  | "too_large"
  | "not_found"
  | "source_failed"
  | "not_configured";

export interface ApiError {
  code: ErrorCode;
  message: string;
  source: Source | null;
  /** Seconds until a retry makes sense, when known. */
  retryAfter: number | null;
}

export interface Window {
  from: string;
  to: string;
}

/** A trade as the rules need it: who, which side, when, how much, which transaction. One per wallet and transaction. */
export interface Trade {
  /** The wallet whose balance the trade changed. */
  wallet: string;
  /** The wallet that paid the network fee, when it wasn't the trader. */
  paidBy?: string;
  /** True when the trade left the wallet with about as much of the token as before: a stop on a longer route, or an arbitrage. */
  roundTrip?: boolean;
  side: "buy" | "sell";
  at: string;
  usd: number;
  /** Token amount bought or sold. */
  amount: number;
  signature: string;
  pool: string;
  anomalous: boolean;
}

/** A wallet's trade in any token, used by the seller trail. */
export interface WalletTrade {
  wallet: string;
  side: "buy" | "sell";
  /** The token bought (for a buy) or sold (for a sell). */
  token: string;
  tokenSymbol: string | null;
  at: string;
  usd: number;
  signature: string;
}

/** One raw transfer of a wallet, from either source. */
export interface Transfer {
  from: string;
  to: string;
  token: string;
  symbol: string | null;
  amount: number;
  at: string;
  signature: string;
  source: "coingecko" | "helius";
}

export type NodeType = "wallet" | "program" | "busy" | "developer";

export interface GraphNode {
  address: string;
  type: NodeType;
  label: string | null;
  labelSource: "CoinGecko" | "Luminol list" | null;
  /** Trades of the token in the window, for the pool's size. */
  trades: number;
  seed: boolean;
}

export interface Edge {
  from: string;
  to: string;
  token: string;
  symbol: string;
  /** "sol" edges are native SOL from Helius; drawn broken. */
  kind: "token" | "sol";
  amount: number;
  usdNow: number | null;
  count: number;
  firstAt: string;
  lastAt: string;
  signatures: string[];
  source: "coingecko" | "helius";
}

export interface Graph {
  nodes: GraphNode[];
  edges: Edge[];
  /** Edges before the top-60 cut. */
  total: number;
  removedSwapLegs: number;
  removedDust: number;
}

export interface BaseRate {
  rule: string;
  sampleSize: number;
  atOrAbove: number;
  sampledAt: string;
}

export type FindingKind = "trade_concentration" | "seller_trail" | "looping" | "together" | "graph_view" | "wallet_profile";

export interface RuleRef {
  id: string;
  version: number;
}

/** A finding the server computed and signed. Text is rendered from values by templates, in either mode. */
/** One trade as a finding keeps it: enough to show and to open in an explorer. */
export interface TradeRef {
  wallet: string;
  side: "buy" | "sell";
  at: string;
  usd: number | null;
  signature: string;
  /** True when the trade bought and sold about as much, so it has no side. */
  roundTrip?: boolean;
  /** Set when the trade is in another token, as for a seller's next buy. */
  token?: string;
  symbol?: string | null;
}

export interface Finding {
  id: string;
  kind: FindingKind;
  subject: { type: "token" | "wallet"; address: string; symbol: string | null };
  values: Record<string, number | string | boolean | null | string[] | number[]>;
  rule: RuleRef;
  window: Window | null;
  baseRate: BaseRate | null;
  signatures: string[];
  capturedAt: string;
  /** For graph views and patterns: the wallets this finding names. */
  wallets: string[];
  /** For findings about trades: the named wallets' trades, so a reader can check each wallet. */
  trades?: TradeRef[];
  /** For graph views: the frozen nodes and edges. */
  graph?: { nodes: GraphNode[]; edges: Edge[]; total: number; removedSwapLegs: number } | null;
  proof: string;
}

export interface CaseItem {
  finding: Finding;
  note: string;
  /** For a pinned wallet: the author's own label for it, shown as theirs. */
  ownLabel?: string;
}

export interface Case {
  id: string;
  version: number;
  previousId: string | null;
  title: string;
  items: CaseItem[];
  capturedAt: string;
  publishedAt: string;
  fingerprint: string;
}

export interface Baseline {
  rule: string;
  version: number;
  sampleSize: number;
  sampledAt: string;
  selection: string;
  /** One value per sampled token: the measured share or count, sorted ascending. */
  distribution: number[];
  /** For pattern rules: how many sampled tokens showed the pattern. */
  matched?: number;
}
