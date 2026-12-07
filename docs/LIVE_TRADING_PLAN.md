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

## 7. Decisions needed from the owner

- Which broker or FCM partner, and in which jurisdiction.
- Whether the app should only introduce users to the broker, or whether it will also route orders.
- Whether a Windows host for MT5 is acceptable, or whether a broker API is preferred.
- Confirmation that live money waits for the forward demo test.
