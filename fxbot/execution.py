"""Order routing from generated signals, with the safety gates in front of every order.

Status: PAPER ONLY. This module can route the published BUY/SELL plans to a paper broker, which
keeps its own in-memory record. It has no live broker adapter. Asking for live mode is refused
here, in code, not only by configuration. See docs/LIVE_TRADING_PLAN.md for the gates a live
adapter must pass (licensed partner, legal review, forward demo test).

Nothing in the scheduled publish calls this module. It only reads a published scan report.
"""
from __future__ import annotations

import hashlib
import os
from dataclasses import dataclass, field
from typing import Any, Optional, Protocol

from .universe import BY_SYMBOL, price_digits

MODE_OFF = "off"
MODE_PAPER = "paper"
ENV_MODE = "KFX_EXECUTION_MODE"          # "off" (default) or "paper". Anything else is refused.
ENV_KILL = "KFX_KILL_SWITCH"             # "1" halts all routing immediately.

# A signal older than this is never routed. The scheduled publish runs twice an hour.
MAX_SIGNAL_AGE_SECONDS = 2 * 60 * 60


def resolve_mode(env: Optional[dict[str, str]] = None) -> tuple[str, str]:
    """(mode, reason). Live is refused in this build, whatever the environment says."""
    env = os.environ if env is None else env
    if str(env.get(ENV_KILL, "")).strip() == "1":
        return MODE_OFF, "kill switch is on"
    raw = str(env.get(ENV_MODE, MODE_OFF)).strip().lower() or MODE_OFF
    if raw == MODE_OFF:
        return MODE_OFF, "routing is off"
    if raw == MODE_PAPER:
        return MODE_PAPER, "paper trading"
    if raw == "live":
        return MODE_OFF, "live routing is not built in this release (see docs/LIVE_TRADING_PLAN.md)"
    return MODE_OFF, f"unknown mode {raw!r}"


@dataclass(frozen=True)
class OrderIntent:
    client_order_id: str
    symbol: str
    side: str                # 'BUY' | 'SELL'
    units: float
    lots: float
    entry: float
    stop: float
    target: float
    signal_generated_at: float


@dataclass
class OrderResult:
    intent: OrderIntent
    status: str              # 'filled' | 'refused'
    reason: str = ""
    fill_price: Optional[float] = None


class Broker(Protocol):
    name: str

    def place(self, intent: OrderIntent) -> OrderResult: ...


@dataclass
class PaperBroker:
    """Fills every order at its signal entry. Keeps its own record. Never talks to a network."""

    name: str = "paper"
    fills: list[OrderIntent] = field(default_factory=list)

    def place(self, intent: OrderIntent) -> OrderResult:
        self.fills.append(intent)
        return OrderResult(intent=intent, status="filled", fill_price=intent.entry)


@dataclass(frozen=True)
class GuardLimits:
    max_lots_per_order: float = 1.0          # per order, in standard lots of the instrument
    max_orders_per_run: int = 8
    daily_loss_limit_pct: float = 3.0        # matches RiskConfig.daily_loss_limit_pct


def client_order_id(symbol: str, side: str, entry: float, stop: float, target: float,
                    generated_at: float) -> str:
    """Deterministic: the same signal always gets the same id, so a re-run never double-orders."""
    raw = f"{symbol}|{side}|{entry:.8f}|{stop:.8f}|{target:.8f}|{int(generated_at)}"
    return "kfx-" + hashlib.sha1(raw.encode("utf-8")).hexdigest()[:16]


def intents_from_report(report: dict[str, Any], *, now: float,
                        max_age: float = MAX_SIGNAL_AGE_SECONDS) -> tuple[list[OrderIntent], list[str]]:
    """BUY/SELL signals from a published scan report, as order intents. Returns (intents, skipped)."""
    generated = float(report.get("generated_at") or 0.0)
    skipped: list[str] = []
    if not generated or now - generated > max_age:
        return [], ["signal snapshot is too old or has no timestamp; nothing routed"]
    intents: list[OrderIntent] = []
    for plan in report.get("signals") or []:
        symbol = str(plan.get("symbol", ""))
        side = str(plan.get("side", ""))
        if side not in ("BUY", "SELL") or symbol not in BY_SYMBOL:
            continue
        if plan.get("risk_veto_reason"):
            skipped.append(f"{symbol}: risk veto ({plan['risk_veto_reason']})")
            continue
        lots = float(plan.get("lots") or 0.0)
        if lots <= 0:
            skipped.append(f"{symbol}: no position size")
            continue
        digits = price_digits(symbol)
        entry = round(float(plan["entry"]), digits)
        stop = round(float(plan["stop"]), digits)
        target = round(float(plan["target"]), digits)
        intents.append(OrderIntent(
            client_order_id=client_order_id(symbol, side, entry, stop, target, generated),
            symbol=symbol, side=side, units=float(plan.get("units") or 0.0), lots=lots,
            entry=entry, stop=stop, target=target, signal_generated_at=generated,
        ))
    return intents, skipped


def route(intents: list[OrderIntent], broker: Broker, *, mode: str, reason: str,
          limits: GuardLimits = GuardLimits(), daily_pnl_pct: float = 0.0,
          kill: bool = False, already_sent: Optional[set[str]] = None) -> list[OrderResult]:
    """Send the intents through every gate. Only paper mode can place an order."""
    if mode != MODE_PAPER:
        return [OrderResult(i, "refused", f"routing off: {reason}") for i in intents]
    if kill:
        return [OrderResult(i, "refused", "kill switch is on") for i in intents]
    if daily_pnl_pct <= -abs(limits.daily_loss_limit_pct):
        return [OrderResult(i, "refused", "daily loss limit hit, trading halted") for i in intents]

    sent = set(already_sent or ())
    results: list[OrderResult] = []
    placed = 0
    for intent in intents:
        if intent.client_order_id in sent:
            results.append(OrderResult(intent, "refused", "duplicate: this signal was already routed"))
            continue
        if placed >= limits.max_orders_per_run:
            results.append(OrderResult(intent, "refused", "run order cap reached"))
            continue
        if intent.lots > limits.max_lots_per_order:
            results.append(OrderResult(intent, "refused",
                                       f"size {intent.lots:.2f} lots is over the {limits.max_lots_per_order:.2f} cap"))
            continue
        result = broker.place(intent)
        if result.status == "filled":
            sent.add(intent.client_order_id)
            placed += 1
        results.append(result)
    return results
