// Broker registry and "best fit" matcher, for users in the US and outside it.
//
// Information only. Nothing here connects to a broker, places an order, takes a deposit, or holds
// money. The app does not process crypto or card payments. Each broker's own deposit rules apply.
//
// Every fact has a source URL and a check date. A fact that could not be confirmed is `null` and
// is never treated as yes: a broker is excluded from a match when a feature the user needs is
// unconfirmed, and it is listed under "not a fit" with the reason.

// Set this to the date the facts were last checked against each source before release.
export const BROKER_CHECK_DATE = null;

export const INSTRUMENTS = {
  fx_spot: "Spot currency pairs (EUR/USD, USD/JPY, …)",
  gold_spot_us: "US Spot Gold (unallocated, USD-quoted; US residents)",
  gold_futures: "COMEX gold futures (GC, micro MGC)",
  gold_etf: "Gold ETF shares (GLD, IAU, GLDM)",
  gold_cfd: "Spot gold CFD (outside the US)",
};

export const DEPOSITS = {
  any: "Any method",
  crypto: "Crypto (broker converts to USD)",
  card: "Card (authenticated, e.g. 3-D Secure)",
  bank: "Bank transfer or wire",
};

export const BROKERS = [
  // ---- US residents ----------------------------------------------------------
  {
    id: "ibkr",
    name: "Interactive Brokers (US)",
    legal_entity: "Interactive Brokers LLC",
    regulator: "CFTC/NFA (futures, FX); SEC/FINRA (securities)",
    serves: { us: true, non_us: null },           // non-US entities exist; eligibility not confirmed here
    instruments: { fx_spot: null, gold_spot_us: true, gold_futures: true, gold_etf: true, gold_cfd: null },
    api: { available: true, type: "TWS API / Client Portal Web API (needs IB Gateway or TWS running)", sandbox: true },
    paper: true,
    api_min_balance_usd: null,                     // no universal minimum for basic API connectivity on a cash account
    deposits: { crypto: true, card: true, bank: true },
    deposit_notes: {
      crypto: "Stablecoins only (USDC, PYUSD, RLUSD), sent from your own wallet through zerohash. Individual accounts in supported countries; $10 minimum, $25,000 per day. Stablecoins are converted to USD on arrival.",
      card: "Debit card only, for IBKR LLC accounts; first deposit up to $1,000, then up to $10,000 a year.",
    },
    funds_protection: "SIPC for securities; futures segregated under CFTC rules",
    metals_note: "Metals need a trading permission. USGOLD is not available in AZ, MT, NH or RI.",
    sources: [
      "https://www.interactivebrokers.com/campus/trading-lessons/trading-spot-gold-and-silver-using-ibkrs-tws/",
      "https://www.interactivebrokers.com/en/pricing/commissions-metals.php",
      "https://www.interactivebrokers.com/support/faq/content/trade-metals-through-interactive-brokers-35791970",
      "https://www.interactivebrokers.com/support/faq/content/ibkr-spot-metals-delivery-offering-154832847",
      "https://www.interactivebrokers.com/en/trading/stablecoin.php",
      "https://www.interactivebrokers.com/support/faq/content/deposit-via-stablecoin-1331500535",
      "https://www.interactivebrokers.com/lib/cstools/faq/#/content/1315480207",
    ],
  },
  {
    id: "oanda_us",
    name: "OANDA (US)",
    legal_entity: "OANDA Corporation",
    regulator: "CFTC FCM and Retail Foreign Exchange Dealer; NFA member (No. 0325821)",
    serves: { us: true, non_us: false },
    instruments: { fx_spot: true, gold_spot_us: false, gold_futures: false, gold_etf: false, gold_cfd: false },
    api: { available: true, type: "REST v20 (currency pairs only)", sandbox: true },
    paper: true,
    api_min_balance_usd: null,
    deposits: { crypto: false, card: true, bank: true },
    deposit_notes: {
      card: "Visa or Mastercard debit cards only; $20,000 per calendar month. Credit cards and prepaid cards are not accepted.",
      crypto: "OANDA's help page says crypto cannot be deposited to its spot crypto account. Crypto is traded through Paxos, a separate product, funded in USD.",
    },
    funds_protection: "Not segregated and no negative-balance protection for US accounts (secondary review; check OANDA's disclosures)",
    metals_note: "The API covers currency pairs only. Metals and CFDs are outside its US scope.",
    sources: [
      "https://help.oanda.com/us/en/faqs/deposit-methods-us.htm",
      "https://developer.oanda.com/rest-live-v20/development-guide/",
      "https://blog.traderspost.io/article/what-is-oanda-forex-broker",
      "https://www.fxempire.com/brokers/oandaus",
      "https://www.dailyforex.com/forex-brokers/best-forex-brokers/usa",
    ],
  },
  {
    id: "tastyfx",
    name: "tastyfx (US retail forex)",
    legal_entity: "tastyfx LLC (formerly IG US)",
    regulator: "CFTC (registration 0509630); NFA",
    serves: { us: true, non_us: false },
    instruments: { fx_spot: true, gold_spot_us: false, gold_futures: false, gold_etf: false, gold_cfd: false },
    api: { available: null, type: "not confirmed", sandbox: null },
    paper: null,
    api_min_balance_usd: null,
    deposits: { crypto: false, card: true, bank: true },
    deposit_notes: {
      crypto: "tastyfx's own deposit help covers bank accounts and debit cards only; crypto is not offered to its US clients.",
      card: "Debit card, verified through the app. Credit cards are not accepted.",
    },
    funds_protection: "CFTC/NFA retail forex regime (secondary review; check the broker's disclosures)",
    metals_note: "US retail forex only. No gold products are confirmed for this entity.",
    sources: [
      "https://www.tastyfx.com/help-and-support/deposits/how-do-i-add-my-bank-account-to-deposit-funds/",
      "https://www.tastyfx.com/help-and-support/deposits/how-do-i-verify-my-debit-card-by-desktop/",
      "https://www.forexbrokers.com/reviews/tastyfx",
      "https://www.fx-find.com/broker-reviews/ig-review/",
      "https://www.dailyforex.com/forex-brokers/best-forex-brokers/usa",
    ],
  },
  {
    id: "tradovate",
    name: "Tradovate (US)",
    legal_entity: "Tradovate, LLC",
    regulator: "US futures brokerage (CFTC/NFA)",
    serves: { us: true, non_us: null },
    instruments: { fx_spot: false, gold_spot_us: false, gold_futures: null, gold_etf: false, gold_cfd: false },
    api: { available: true, type: "REST (demo and live hosts); market data needs a CME agreement", sandbox: true },
    paper: true,
    api_min_balance_usd: 1000,                      // a live, funded account of at least $1,000, plus a $25/month add-on
    deposits: { crypto: false, card: true, bank: true },
    deposit_notes: {
      crypto: "Not in Tradovate's list of deposit methods (wire, check, ACH, debit card).",
      card: "Debit card only, individual brokerage accounts; $5 minimum, $5,000 per day; one card at a time. Credit cards are not accepted.",
    },
    funds_protection: "Futures; not SIPC-protected",
    metals_note: "Real-time market data through the API needs a separate CME agreement (secondary source: $290–$500/month).",
    sources: [
      "https://support.tradovate.com/s/article/Tradovate-API-Access?language=en_US",
      "https://tradovate.zendesk.com/hc/en-us/articles/4403105829523-How-Do-I-Get-Access-to-the-Tradovate-API",
      "https://tradovate.zendesk.com/hc/en-us/articles/205815927-How-can-I-deposit-funds-into-my-account",
      "https://support.tradovate.com/s/article/Depositing-Funds-Debit-Card-Tradovate?language=en_US",
      "https://www.fx-brokers.com/broker-reviews/tradovate-review/",
    ],
  },
  {
    id: "tastytrade",
    name: "tastytrade (US)",
    legal_entity: "tastytrade, Inc.; futures cleared by Apex Clearing",
    regulator: "FINRA (securities); CFTC/NFA (futures)",
    serves: { us: true, non_us: null },
    instruments: { fx_spot: false, gold_spot_us: false, gold_futures: true, gold_etf: true, gold_cfd: false },
    api: { available: true, type: "Open API: REST over HTTPS + WebSocket (DXLink market data)", sandbox: true },
    paper: true,                                    // sandbox at api.cert.tastyworks.com
    api_min_balance_usd: null,                      // not confirmed: check the account requirements
    deposits: { crypto: true, card: null, bank: true },
    deposit_notes: {
      crypto: "Stablecoins only (USDC, USDT, PYUSD, RLUSD), $1 minimum, for individual crypto-enabled accounts. Not available in IRAs or joint accounts. Stablecoin withdrawals are not supported.",
    },
    funds_protection: "Futures positions and cash segregated by Apex Clearing; futures are not SIPC-protected",
    metals_note: "Futures carry higher leverage than equity margin.",
    sources: [
      "https://support.tastytrade.com/support/s/solutions/articles/Stablecoin-Transfers",
      "https://tastytrade.com/learn/accounts/account-resources/how-to-fund/",
      "https://tastytrade.com/crypto/",
      "https://developer.tastytrade.com/reference/instruments/getInstrumentsFutures/",
      "https://developer.tastytrade.com/docs/concepts/market-data/",
      "https://tastytrade.com/learn/trading-products/futures/available-futures-products/",
      "https://curvedtrading.com/articles/en/brokers/tastytrade/",
    ],
  },
  {
    id: "alpaca",
    name: "Alpaca (US)",
    legal_entity: "Alpaca Securities LLC",
    regulator: "FINRA/SEC (securities)",
    serves: { us: true, non_us: false },
    instruments: { fx_spot: false, gold_spot_us: false, gold_futures: false, gold_etf: true, gold_cfd: false },
    api: { available: true, type: "REST trading API (free paper trading)", sandbox: true },
    paper: true,
    api_min_balance_usd: null,                      // $0 minimum deposit (secondary source)
    deposits: { crypto: true, card: false, bank: true },
    deposit_notes: {
      crypto: "USDC through Alpaca's Crypto Wallets, for users who have signed the crypto agreement in supported US states and international jurisdictions. No Alpaca deposit fee; you pay network fees.",
      card: "Alpaca's funding options list ACH, wire, local currency transfer and crypto, not card.",
    },
    funds_protection: "SIPC for securities",
    metals_note: "No forex, futures or spot gold. Gold exposure is through ETF shares, which track gold and do not match XAUUSD.",
    sources: [
      "https://docs.alpaca.markets/docs/about-alpaca",
      "https://docs.alpaca.markets/us/docs/crypto-wallets-api",
      "https://alpaca.markets/learn/fund-live-trading-account",
      "https://alpaca.markets/support/crypto-wallet-faq",
      "https://brokerchooser.com/broker-reviews/alpaca-trading-review",
    ],
  },

  // ---- outside the US ----------------------------------------------------------
  {
    id: "saxo",
    name: "Saxo Bank",
    legal_entity: "Saxo Bank A/S (Denmark); Saxo Capital Markets UK Ltd (FCA)",
    regulator: "Finanstilsynet (Denmark, bank); FCA (UK); other entities by country",
    serves: { us: false, non_us: true },            // does not accept US residents; sanctioned countries excluded
    instruments: { fx_spot: null, gold_spot_us: false, gold_futures: null, gold_etf: null, gold_cfd: true },
    api: { available: true, type: "OpenAPI (REST) and FIX API for qualifying clients", sandbox: null },
    paper: null,                                    // not confirmed
    api_min_balance_usd: null,
    deposits: { crypto: false, card: null, bank: true },
    deposit_notes: {
      crypto: "Saxo's help center says it does not allow funding or withdrawal in cryptocurrencies.",
    },
    funds_protection: "Client-money rules; Danish Guarantee Fund for Danish-booked clients; FSCS for the UK entity",
    metals_note: "Gold spot CFDs; retail leverage follows ESMA limits in the EU and UK. Eligibility depends on your country.",
    sources: [
      "https://www.help.saxo/hc/en-us/articles/360020420978-Can-I-deposit-or-withdraw-cryptocurrencies-to-from-my-account",
      "https://www.home.saxo/en-mena/products/cfds",
      "https://www.tradingpedia.com/forex-brokers/saxo-bank/",
    ],
  },
  {
    id: "ig",
    name: "IG",
    legal_entity: "IG Markets Limited (UK); IG Australia Pty Ltd (ASIC); others by country",
    regulator: "FCA (UK, 195355); ASIC (Australia, AFSL 515106); others by country",
    serves: { us: false, non_us: true },            // IG restricts service in several countries, including the US
    instruments: { fx_spot: true, gold_spot_us: false, gold_futures: false, gold_etf: null, gold_cfd: true },
    api: { available: true, type: "REST and Streaming API (labs.ig.com)", sandbox: null },
    paper: null,
    api_min_balance_usd: null,
    deposits: { crypto: false, card: true, bank: true },
    deposit_notes: {
      crypto: "IG's crypto help says you cannot deposit or withdraw crypto from external wallets; IG's Australian payment list has no crypto.",
      card: "Visa, Mastercard and debit cards in the Australian and UK help pages; the card must be in your name.",
    },
    funds_protection: "FSCS up to £85,000 on the UK entity; segregated client funds on the ASIC entity",
    metals_note: "Restricted countries include Cuba, Venezuela, the US, Russia, Iran, Iraq, North Korea, Afghanistan and Belarus.",
    sources: [
      "https://www.ig.com/uk/help-and-support/ig-crypto-48136b48/getting-started-90d7f827/how-do-i-fund-and-withdraw-from-my-cryptocurrency-accoun-e1b9b859",
      "https://intercom-help.eu/ig-prod-help-center/en/articles/675992-payments",
      "https://www.iggroup.com/governance/regulations",
      "https://www.fx-find.com/broker-reviews/ig-review/",
      "https://opesadvisors.com/ig-markets/",
    ],
  },
  {
    id: "pepperstone",
    name: "Pepperstone",
    legal_entity: "Pepperstone group entities by country",
    regulator: "ASIC, FCA, CySEC, BaFin, DFSA, CMA and others (by entity)",
    serves: { us: false, non_us: true },            // blocks US clients; the entity serving you depends on your country
    instruments: { fx_spot: true, gold_spot_us: false, gold_futures: null, gold_etf: null, gold_cfd: null },
    api: { available: null, type: "MT4/MT5 and cTrader platforms; API not confirmed", sandbox: null },
    paper: null,
    api_min_balance_usd: null,
    deposits: { crypto: true, card: true, bank: true },
    deposit_notes: {
      crypto: "USDT and other crypto through approved providers, with no deposit fee from Pepperstone. Availability depends on your entity and country; some pages show a $10 or $25 minimum.",
      card: "Visa and Mastercard, instant, no Pepperstone fee on the official funding pages.",
    },
    funds_protection: "Entity-dependent (for example segregated client funds under ASIC and FCA rules)",
    metals_note: "Crypto deposits depend on your country and entity. Crypto CFDs are not available to UK retail clients.",
    sources: [
      "https://pepperstone.com/en/support/instruction-for-using-usdt-payment/",
      "https://pepperstone.com/en/trading/funding-methods",
      "https://www.bestbrokers.com/forex-brokers/forex-brokers-accepting-cryptocurrencies/",
      "https://investingchef.com/brokers/us-clients/",
      "https://investingintheweb.com/brokers/mt5-crypto-brokers/",
    ],
  },
  {
    id: "fp_markets",
    name: "FP Markets",
    legal_entity: "FP Markets group entities by country",
    regulator: "ASIC, CySEC, FSCA, FSA (Seychelles) and others (by entity)",
    serves: { us: false, non_us: true },            // listed among brokers that block US clients
    instruments: { fx_spot: true, gold_spot_us: false, gold_futures: null, gold_etf: null, gold_cfd: null },
    api: { available: null, type: "MT4/MT5, cTrader and TradingView; API not confirmed", sandbox: null },
    paper: null,
    api_min_balance_usd: null,
    deposits: { crypto: true, card: true, bank: true },
    deposit_notes: {
      crypto: "Listed on FP Markets' own funding page. Reviews say crypto is available in some regions only; the deposit page shows which apply to you.",
    },
    funds_protection: "Entity-dependent",
    metals_note: "Crypto deposits depend on your country and entity. Commodity CFDs are listed; gold is not confirmed here.",
    sources: [
      "https://www.fpmarkets.com/funding/",
      "https://www.bestbrokers.com/forex-brokers/forex-brokers-accepting-cryptocurrencies/",
      "https://investingchef.com/brokers/us-clients/",
      "https://investingintheweb.com/brokers/mt5-crypto-brokers/",
    ],
  },
];

export const CRITERIA = {
  instrument: Object.keys(INSTRUMENTS),
  residence: ["us", "non_us"],
  deposit: Object.keys(DEPOSITS),
};

const DEPOSIT_SHORT = { crypto: "crypto", card: "card", bank: "bank transfer" };
const money = (n) => `$${n.toLocaleString("en-US")}`;

/**
 * Best fit for one user's needs. Hard filters first, then a ranking that is a plain count of
 * verified advantages, so every result can be explained.
 *
 * criteria: { instrument, residence: 'us'|'non_us'|null, deposit: 'any'|'crypto'|'card'|'bank',
 *             api: boolean, paper: boolean, budget_usd: number|null }
 */
export function bestFit(criteria, brokers = BROKERS) {
  const need = criteria.instrument;
  if (!CRITERIA.instrument.includes(need)) throw new Error(`unknown instrument: ${need}`);
  const residence = criteria.residence || null;
  if (residence && !CRITERIA.residence.includes(residence)) throw new Error(`unknown residence: ${residence}`);
  const deposit = criteria.deposit || "any";
  if (!CRITERIA.deposit.includes(deposit)) throw new Error(`unknown deposit method: ${deposit}`);

  const matches = [];
  const excluded = [];
  const out = (b, reasons) => excluded.push({ id: b.id, name: b.name, reasons });

  for (const b of brokers) {
    const reasons = [];
    const caveats = [];

    if (residence) {
      const serves = b.serves[residence];
      if (serves === false) { out(b, [residence === "us" ? "does not accept US residents" : "serves US residents only"]); continue; }
      if (serves === null) { out(b, [`eligibility for your country is not confirmed`]); continue; }
    }

    const has = b.instruments[need];
    if (has === null) { out(b, [`${INSTRUMENTS[need]}: not confirmed`]); continue; }
    if (!has) { out(b, [`no ${INSTRUMENTS[need]}`]); continue; }
    reasons.push(`offers ${INSTRUMENTS[need]}`);

    if (deposit !== "any") {
      const ok = b.deposits[deposit];
      if (ok === false) { out(b, [`does not take ${DEPOSIT_SHORT[deposit]} deposits`]); continue; }
      if (ok === null && deposit !== "crypto") { out(b, [`${DEPOSIT_SHORT[deposit]} deposits: not confirmed`]); continue; }
      if (ok === null) {
        // Crypto is listed even when unconfirmed, so the user can see it, but it is never counted as yes.
        caveats.push("Crypto deposit: not confirmed for this broker. It is listed, but that is not a yes.");
      } else {
        reasons.push(`accepts ${DEPOSIT_SHORT[deposit]} deposits`);
      }
      if (deposit === "crypto") caveats.push("Crypto deposits depend on your country and the entity that serves you. Check the broker's deposit page for your country.");
      if (b.deposit_notes && b.deposit_notes[deposit]) caveats.push(b.deposit_notes[deposit]);
    }

    if (criteria.api) {
      if (b.api.available === null) { out(b, ["API access: not confirmed"]); continue; }
      if (!b.api.available) { out(b, ["no API"]); continue; }
      reasons.push(`API: ${b.api.type}`);
    }
    if (criteria.paper) {
      if (b.paper === null) { out(b, ["paper or demo account: not confirmed"]); continue; }
      if (!b.paper) { out(b, ["no paper or demo account"]); continue; }
      reasons.push("paper or demo account available");
    }

    if (b.api_min_balance_usd !== null && criteria.budget_usd !== null && criteria.budget_usd !== undefined
        && criteria.budget_usd < b.api_min_balance_usd) {
      out(b, [`API access needs a live balance of at least ${money(b.api_min_balance_usd)}`]);
      continue;
    }
    if (b.api_min_balance_usd !== null) caveats.push(`API access needs a live balance of at least ${money(b.api_min_balance_usd)}`);
    if (b.metals_note) caveats.push(b.metals_note);
    if (b.funds_protection) caveats.push(`Funds: ${b.funds_protection}`);

    // Ranking: each verified advantage adds one point. Nothing here predicts trading results.
    let score = 0;
    if (b.paper === true) score += 1;
    if (b.api.sandbox === true) score += 1;
    if (b.api_min_balance_usd === null) score += 1;
    if (b.instruments[need] === true) score += 1;

    matches.push({ id: b.id, name: b.name, score, reasons, caveats, sources: b.sources });
  }

  matches.sort((x, y) => y.score - x.score || x.name.localeCompare(y.name));
  return {
    criteria: { instrument: need, residence, deposit, api: !!criteria.api, paper: !!criteria.paper, budget_usd: criteria.budget_usd ?? null },
    checked: BROKER_CHECK_DATE,
    matches,
    excluded,
    notes: residence ? [] : ["Choose your residence to see which brokers accept you."],
    disclaimer: "Information only, not advice. Nothing here places orders, takes deposits or holds money. Amounts are in USD; a broker that takes crypto converts it at its own rate. Check each broker's current terms and your local rules before you open an account.",
  };
}

export function listBrokers() {
  return { checked: BROKER_CHECK_DATE, instruments: INSTRUMENTS, deposits: DEPOSITS, brokers: BROKERS,
    disclaimer: bestFit({ instrument: "fx_spot" }).disclaimer };
}

/** Parse query parameters for the best-fit endpoint. Throws Error with a message on bad input. */
export function parseCriteria(searchParams) {
  const instrument = searchParams.get("instrument") || "";
  if (!CRITERIA.instrument.includes(instrument)) throw new Error(`instrument must be one of: ${CRITERIA.instrument.join(", ")}`);
  const residence = searchParams.get("residence") || null;
  if (residence && !CRITERIA.residence.includes(residence)) throw new Error(`residence must be one of: ${CRITERIA.residence.join(", ")}`);
  const deposit = searchParams.get("deposit") || "any";
  if (!CRITERIA.deposit.includes(deposit)) throw new Error(`deposit must be one of: ${CRITERIA.deposit.join(", ")}`);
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
  return { instrument, residence, deposit, api: flag("api"), paper: flag("paper"), budget_usd: budget };
}
