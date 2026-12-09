# Live trading, funding and withdrawals: plan (not built)

Status: **planning only.** Nothing in this repository places orders, takes deposits, or pays
out withdrawals. This document records the requirement, the blockers, and the order in which
the work would have to happen. It is not a commitment to build.

## 1. What was requested

The owner asked (2026-11-29) for:

- MetaTrader 5 integration for live trading;
- users funding their accounts and placing trades on the signals straight from this app;
- users withdrawing profits from this app.

Earlier instructions said manual trading only, with no broker and no order placement. This plan
covers the reversed request. The owner chose "full live trading with funding and withdrawals" on
2026-11-29. The choice does not remove the blockers in section 4.

**Later clarification (owner):** the app does not hold money. Users fund their broker accounts, and
withdraw from them, directly with the broker, through the broker's approved funding channels. The app
never receives, holds or sends trading money, so the "funding" and "withdrawals" items above mean
links to the broker's own pages, not app-run payment flows. The app's own subscription payments
(`/api/payments`) are separate and are not trading funds.

**Decision (owner, after the options were presented):** live order routing is not being built now.
The gates in section 4 (licensed partner, legal review, forward demo test) stay in force. Demo routing
also waits for a named partner and legal review, as in section 6.

## 2. What the app is today

- Analysis only. `README.md` states the app never sends orders.
- Signals are generated from market data in `fxbot/data.py`: Yahoo Finance, plus a gold fallback
  (`GC=F` futures shifted to gold-api.com spot). None of these are broker prices.
- Spreads and costs in the engine are estimates (`fxbot/universe.py`, `typical_spread_pips`).
  Gold and silver spreads were corrected to 30 pips (`963f90a`), but a broker's real spread and
  fill prices are not measured yet.
- Backtest results are not verified. The gold backtest on `main` (run `46030204007`) ran, but its
  metrics could not be read.

## 3. Architecture the app would need (only after the blockers are cleared)

**Money never touches this app.** Funding, custody, withdrawals and KYC belong to a regulated
broker or futures commission merchant (FCM). The app links users to that broker and shows their
balance; it does not hold customer funds.

- **Broker partner.** A regulated broker that offers MT5 to US clients, or a broker with a public
  trading API. Registration and licensing are checked by the partner, not by this app.
- **Execution bridge.** The official `MetaTrader5` Python package is Windows-only: the wheels
  listed on PyPI are Windows x86-64 (checked 2026-11-29). This app runs on Linux, so MT5 execution
  would need a separate Windows host running a terminal and a small bridge service. A broker REST
  or FIX API avoids that host, if the partner offers one.
- **Per-user accounts.** Each user links their own broker account. There is no shared trading
  account. The app should not store a trading password. Read-only access is preferred for showing
  positions.
- **Order flow.** Signal → user confirms the order → risk checks → order sent → fill recorded →
  exit orders managed → positions reconciled with the broker. The existing lot-size and
  risk-per-trade settings (`worker/src/tradeSettings.js`, `fxbot/risk.py`) feed the size check.
- **Safety.** A kill switch, duplicate-order protection, a daily loss stop (the current risk code
  says this breaker is not active without a live account connection), and an audit trail of every
  order.
- **Withdrawals.** Handled entirely by the broker's own portal. The app shows a link.

## 4. Blockers (must be cleared before any build)

1. **Licensed partner.** A named broker or FCM that will onboard the app's users. The owner has not
   named one yet.
2. **Legal and regulatory review.** Retail forex in the US is regulated by the CFTC and the NFA.
   The review should decide whether the app needs a registration (for example as an introducing
   broker), how marketing and performance claims may be made, and what disclosures apply. The
   owner is in New Jersey, USA.
3. **Verified results.** No performance claim is made until results are measured on real prices.
   Backtest metrics must be readable and reproducible. The gold fallback is not a broker price.
4. **Forward demo test.** Signals must be run on a broker demo account for a set period, with fills
   compared against the signal's entry and stop. Only then should live money be considered.

## 5. Results and claims

- No "best case" or projected returns are published, in the app, the landing page or this plan.
- Any figure shown to users must be measured, dated, net of spreads and costs, and carry the
  disclosures from section 4.2. Projections are not presented as results.
- Current evidence is insufficient for any return claim. Backtest metrics are unread, the gold
  feed is a fallback, and no forward test has run.

## 6. Proposed order of work

1. Choose a broker partner and confirm its jurisdiction and MT5 or API access.
2. Legal and compliance review. Written answer on registration and claims.
3. Build the execution bridge with a broker **demo** account only. No live funds.
4. Run the forward demo test. Record every signal, fill, slippage and exit, and compare them with the
   signal engine's predictions.
5. Review the demo results with the owner and counsel.
6. Only then consider live accounts, behind a per-user opt-in and the kill switch.

## 7. Decisions (owner answers, 2026-11-29)

1. **Broker:** Interactive Brokers (US entity, IBLLC), chosen for its API and US spot gold. See section 8.
2. **Routing:** the app routes orders from generated signals. Built so far as **paper only**: `fxbot/execution.py`.
   Live routing is refused in code (`resolve_mode`). No live broker adapter exists.
3. **API:** the broker's API. The IB adapter is not built yet (it needs IB Gateway running on a host
   that can reach IBKR, and a paper account). The sandbox cannot reach IBKR's hosts, so nothing has
   been tested against a broker.

Still open: the legal review and the forward demo test (section 4). No live money until both are done.

## 8. Broker choice

The broker list and the best-fit matcher live in `worker/src/brokers.js`, the single source for broker
facts. They are served at `GET /api/brokers` and `GET /api/brokers/best-fit`, and shown in the "Find your
broker" card on the How it works tab. The list covers US brokers (Interactive Brokers, OANDA US, tastyfx,
Tradovate, tastytrade, Alpaca) and brokers outside the US (Saxo, IG, Pepperstone, FP Markets). Each fact has
a source, and an unconfirmed fact excludes a broker from matches rather than being assumed. Residence and
funding method are filters. The text below is the earlier IBKR analysis.

## 9. Residence and funding (2026-11-29)

- **Residence decides the broker.** Most offshore brokers refuse US residents. US residents can use the
  US-regulated brokers in the list. Everyone else sees the non-US brokers that serve their country. A US
  resident is not shown offshore brokers, because they usually provide no US protection.
- **Crypto deposits are the broker's rule.** Each broker's crypto answer is confirmed from its own help
  pages or, where those are silent, from a list of its deposit methods. Crypto is accepted by IBKR
  (stablecoins, individual accounts), tastytrade (stablecoins, individual accounts), Alpaca (USDC, select US
  states), Pepperstone and FP Markets (entity- and country-dependent). It is refused by Saxo, IG, OANDA US,
  tastyfx and Tradovate. The app does not take crypto.
- **Authenticated card or bank payments** are the broker's rule too. The registry records what each broker
  reports, and a broker with no confirmed method is excluded from that filter.
- **Amounts are shown in USD.** A broker that takes crypto converts it at its own rate.
- **The app takes no money.** Taking or routing customer deposits, or converting crypto, would make the
  app a payment intermediary. That likely needs money-transmitter, AML/KYC and sanctions compliance (US
  federal and state rules, and the rules of each country served). This needs legal review before any
  such feature is built. It is not built.


- **Interactive Brokers (IBKR), US entity.** Its US Spot Gold product (`USGOLD`) is open to US
  legal residents, except residents of Arizona, Montana, New Hampshire and Rhode Island. The minimum
  order is 1 oz. Commission is 1.5 basis points, with a $2 minimum per trade, on monthly volume up to
  $500,000. Metals need a trading permission on the account. Sources:
  https://www.interactivebrokers.com/campus/trading-lessons/trading-spot-gold-and-silver-using-ibkrs-tws/ ,
  https://www.interactivebrokers.com/en/pricing/commissions-metals.php ,
  https://www.interactivebrokers.com/support/faq/content/trade-metals-through-interactive-brokers-35791970
- **Not chosen: OANDA US.** Its API covers currency pairs only. A third-party guide says metals are
  outside the API's scope for US accounts (https://blog.traderspost.io/article/what-is-oanda-forex-broker).
  A secondary review says US OANDA funds are not segregated and there is no negative balance protection
  (https://www.fxempire.com/brokers/oandaus). Check both against OANDA's own disclosures before rejecting it.

**Gaps to close before any routing to IBKR:**
- The signals are generated on **XAUUSD** (London spot) data. IBKR's US product is **USGOLD**, a
  different instrument quoted in USD. Its price can differ, so signal levels must be re-checked against
  USGOLD quotes before an order is placed. This is not built.
- Forex availability for US clients on IBKR is not verified here. Confirm it during onboarding.
- Account opening, KYC and the metals permission are the owner's actions. The app does not create
  accounts or handle broker credentials.
- The sandbox cannot reach IBKR. Adapter testing needs a machine with IB Gateway and a paper account.

