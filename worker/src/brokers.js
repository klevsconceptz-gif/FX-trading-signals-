// US brokerage registry and "best fit" matcher.
//
// Information only. Nothing here connects to a broker, places an order, or holds money.
// Every fact has a source URL and a check date. A fact that could not be confirmed is `null`
// and is never treated as yes: a broker is excluded from a match when the feature it needs is
// unconfirmed, and it is listed as "not confirmed" instead.
//
// Trading in any listed product is at the user's own risk. Broker terms, fees and availability
// change. Check the broker's current terms before opening an account.

export const BROKER_CHECK_DATE = "2026-11-29";

export const INSTRUMENTS = {
  fx_spot: "Spot currency pairs (EUR/USD, USD/JPY, …)",
  gold_spot_us: "US Spot Gold (unallocated, USD-quoted)",
  gold_futures: "COMEX gold futures (GC, micro MGC)",
  gold_etf: "Gold ETF shares (GLD, IAU, GLDM)",
};

export const BROKERS = [
  {
    id: "ibkr",
    name: "Interactive Brokers",
    legal_entity: "Interactive Brokers LLC (US)",
    regulator: "CFTC/NFA (futures, FX); SEC/FINRA (securities)",
    us_clients: true,
    instruments: {
      fx_spot: null,                 // not confirmed for US clients: confirm during onboarding
      gold_spot_us: true,            // USGOLD: US legal residents, except AZ, MT, NH, RI
      gold_futures: true,            // COMEX GC/MGC listed in IBKR's spot-metals FAQ
      gold_etf: true,
    },
    api: { available: true, type: "TWS API / Client Portal Web API (needs IB Gateway or TWS running)", sandbox: true },
    paper: true,
    api_min_balance_usd: null,       // "no universal minimum for basic API connectivity on a cash account"
    funds_protection: "SIPC for securities; futures segregated under CFTC rules",
    metals_note: "Metals need a trading permission on the account. USGOLD is not available in AZ, MT, NH or RI.",
    sources: [
      "https://www.interactivebrokers.com/campus/trading-lessons/trading-spot-gold-and-silver-using-ibkrs-tws/",
      "https://www.interactivebrokers.com/en/pricing/commissions-metals.php",
      "https://www.interactivebrokers.com/support/faq/content/trade-metals-through-interactive-brokers-35791970",
      "https://www.interactivebrokers.com/support/faq/content/ibkr-spot-metals-delivery-offering-154832847",
    ],
  },
  {
    id: "oanda_us",
    name: "OANDA (US)",
    legal_entity: "OANDA Corporation",
    regulator: "CFTC FCM and Retail Foreign Exchange Dealer; NFA member (No. 0325821)",
    us_clients: true,
    instruments: {
      fx_spot: true,                 // REST v20 API trades currency pairs
      gold_spot_us: false,           // OANDA's US help says precious metals are not open to US residents
      gold_futures: false,
      gold_etf: false,
    },
    api: { available: true, type: "REST v20", sandbox: true },   // fxpractice environment
    paper: true,                     // practice account
    api_min_balance_usd: null,
    funds_protection: "Not segregated and no negative-balance protection for US accounts (secondary review, 2024; check OANDA's current disclosures)",
    metals_note: "The API covers currency pairs only. Metals and CFDs are outside its scope for US accounts.",
    sources: [
      "https://developer.oanda.com/rest-live-v20/development-guide/",
      "https://blog.traderspost.io/article/what-is-oanda-forex-broker",
      "https://www.fxempire.com/brokers/oandaus",
    ],
  },
  {
    id: "tastytrade",
    name: "tastytrade",
    legal_entity: "tastytrade, Inc. (US); futures cleared by Apex Clearing",
    regulator: "FINRA (securities); CFTC/NFA (futures)",
    us_clients: true,
    instruments: {
      fx_spot: false,                // futures-based products only; no spot pairs confirmed
      gold_spot_us: false,
      gold_futures: true,            // Gold (/GC) and Micro Gold (/MGC) listed
      gold_etf: true,                // US-listed securities
    },
    api: { available: true, type: "Open API: REST over HTTPS + WebSocket (DXLink market data)", sandbox: true },
    paper: true,                     // sandbox at api.cert.tastyworks.com
    api_min_balance_usd: null,       // not confirmed: check the account requirements
    funds_protection: "Futures positions and cash segregated by Apex Clearing; futures are not SIPC-protected",
    metals_note: "Futures carry higher leverage than equity margin. Futures are not SIPC-protected.",
    sources: [
      "https://developer.tastytrade.com/reference/instruments/getInstrumentsFutures/",
      "https://developer.tastytrade.com/docs/concepts/market-data/",
      "https://tastytrade.com/learn/trading-products/futures/available-futures-products/",
      "https://curvedtrading.com/articles/en/brokers/tastytrade/",
    ],
  },
  {
    id: "tradovate",
    name: "Tradovate",
    legal_entity: "Tradovate, LLC (US)",
    regulator: "US futures brokerage (CFTC/NFA)",
    us_clients: true,
    instruments: {
      fx_spot: false,                // futures product model: no spot FX or CFD gold
      gold_spot_us: false,
      gold_futures: null,            // futures are offered; the gold contract list is not confirmed here
      gold_etf: false,
    },
    api: { available: true, type: "REST (demo and live hosts); market data needs a CME agreement", sandbox: true },
    paper: true,                     // simulator and demo
    api_min_balance_usd: 1000,       // live, funded account of at least $1,000, plus a $25/month add-on
    funds_protection: "Futures; not SIPC-protected",
    metals_note: "Real-time market data through the API needs a separate CME agreement (secondary source: $290–$500/month).",
    sources: [
      "https://support.tradovate.com/s/article/Tradovate-API-Access?language=en_US",
      "https://tradovate.zendesk.com/hc/en-us/articles/4403105829523-How-Do-I-Get-Access-to-the-Tradovate-API",
      "https://www.fx-brokers.com/broker-reviews/tradovate-review/",
    ],
  },
  {
    id: "alpaca",
    name: "Alpaca",
    legal_entity: "Alpaca Securities LLC (US)",
    regulator: "FINRA/SEC (securities)",
    us_clients: true,
    instruments: {
      fx_spot: false,                // forex and futures are not offered
      gold_spot_us: false,
      gold_futures: false,
      gold_etf: true,                // US-listed ETFs
    },
    api: { available: true, type: "REST trading API (free paper trading)", sandbox: true },
    paper: true,
    api_min_balance_usd: null,       // $0 minimum deposit (secondary source)
    funds_protection: "SIPC for securities",
    metals_note: "No forex, futures or spot gold. Gold exposure is through ETF shares, which track gold and do not match XAUUSD.",
    sources: [
      "https://docs.alpaca.markets/docs/about-alpaca",
      "https://brokerchooser.com/broker-reviews/alpaca-trading-review",
    ],
  },
];

export const CRITERIA = {
  instrument: Object.keys(INSTRUMENTS),
};

/**
 * Best fit for one user's needs. Hard filters first; the ranking is a plain count of verified
 * advantages, so every result can be explained.
 *
 * criteria: { instrument: 'fx_spot'|'gold_spot_us'|'gold_futures'|'gold_etf',
 *             api: boolean, paper: boolean, budget_usd: number|null }
 */
export function bestFit(criteria, brokers = BROKERS) {
  const need = criteria.instrument;
  if (!CRITERIA.instrument.includes(need)) throw new Error(`unknown instrument: ${need}`);
  const matches = [];
  const excluded = [];

  for (const b of brokers) {
    const reasons = [];
    const caveats = [];

    if (!b.us_clients) { excluded.push({ id: b.id, name: b.name, reasons: ["does not serve US clients"] }); continue; }

    const has = b.instruments[need];
    if (has === null) {
      excluded.push({ id: b.id, name: b.name, reasons: [`${INSTRUMENTS[need]}: not confirmed for US clients`] });
      continue;
    }
    if (!has) {
      excluded.push({ id: b.id, name: b.name, reasons: [`no ${INSTRUMENTS[need]}`] });
      continue;
    }
    reasons.push(`offers ${INSTRUMENTS[need]}`);

    if (criteria.api) {
      if (!b.api.available) { excluded.push({ id: b.id, name: b.name, reasons: ["no API"] }); continue; }
      reasons.push(`API: ${b.api.type}`);
    }
    if (criteria.paper && !b.paper) {
      excluded.push({ id: b.id, name: b.name, reasons: ["no paper or demo account"] });
      continue;
    }
    if (criteria.paper && b.paper) reasons.push("paper or demo account available");

    if (b.api_min_balance_usd !== null && criteria.budget_usd !== null && criteria.budget_usd !== undefined
        && criteria.budget_usd < b.api_min_balance_usd) {
      excluded.push({ id: b.id, name: b.name,
        reasons: [`API needs a live balance of at least $${b.api_min_balance_usd.toLocaleString("en-US")}`] });
      continue;
    }
    if (b.api_min_balance_usd !== null) caveats.push(`API access needs a live balance of at least $${b.api_min_balance_usd.toLocaleString("en-US")}`);
    if (b.metals_note) caveats.push(b.metals_note);
    if (b.funds_protection) caveats.push(`Funds: ${b.funds_protection}`);

    // Ranking: each verified advantage adds one point. Nothing here predicts trading results.
    let score = 0;
    if (b.paper) score += 1;
    if (b.api.sandbox) score += 1;
    if (b.api_min_balance_usd === null) score += 1;
    if (b.instruments[need] === true) score += 1;

    matches.push({ id: b.id, name: b.name, score, reasons, caveats, sources: b.sources });
  }

  matches.sort((x, y) => y.score - x.score || x.name.localeCompare(y.name));
  return { criteria: { instrument: need, api: !!criteria.api, paper: !!criteria.paper, budget_usd: criteria.budget_usd ?? null },
    checked: BROKER_CHECK_DATE, matches, excluded,
    disclaimer: "Information only, not advice. Nothing here places orders or holds money. Check each broker's current terms and your local rules before you open an account." };
}

export function listBrokers() {
  return { checked: BROKER_CHECK_DATE, instruments: INSTRUMENTS, brokers: BROKERS, disclaimer: bestFit({ instrument: "fx_spot" }).disclaimer };
}

/** Parse query parameters for the best-fit endpoint. Throws Error with a message on bad input. */
export function parseCriteria(searchParams) {
  const instrument = searchParams.get("instrument") || "";
  if (!CRITERIA.instrument.includes(instrument)) throw new Error(`instrument must be one of: ${CRITERIA.instrument.join(", ")}`);
  const flag = (name) => {
    const v = searchParams.get(name);
    if (v === null || v === "") return false;
    if (v === "1" || v === "true") return true;
    if (v === "0" || v === "false") return false;
    throw new Error(`${name} must be 1 or 0`);
  };
  let budget = null;
  const raw = searchParams.get("budget_usd");
  if (raw !== null && raw !== "") {
    budget = Number(raw);
    if (!Number.isFinite(budget) || budget < 0 || budget > 10_000_000) throw new Error("budget_usd must be a number from 0 to 10,000,000");
  }
  return { instrument, api: flag("api"), paper: flag("paper"), budget_usd: budget };
}
