"""Order routing: paper only, every gate in front of an order, live refused in code."""

from fxbot import execution as ex

NOW = 1_800_000_000.0


def _plan(symbol="EURUSD", side="BUY", **over):
    base = {
        "symbol": symbol, "side": side, "entry": 1.10123, "stop": 1.09900, "target": 1.10600,
        "lots": 0.25, "units": 25_000.0, "risk_amount": 56.0, "risk_veto_reason": "",
    }
    base.update(over)
    return base


def _report(plans, generated_at=NOW - 600):
    return {"generated_at": generated_at, "data_source": "live (test)", "signals": plans}


# --- mode ---------------------------------------------------------------

def test_routing_is_off_by_default():
    assert ex.resolve_mode({}) == (ex.MODE_OFF, "routing is off")


def test_paper_mode_is_the_only_way_to_turn_routing_on():
    assert ex.resolve_mode({ex.ENV_MODE: "paper"})[0] == ex.MODE_PAPER


def test_live_mode_is_refused_in_code():
    mode, reason = ex.resolve_mode({ex.ENV_MODE: "live"})
    assert mode == ex.MODE_OFF
    assert "not built" in reason


def test_unknown_mode_is_refused():
    assert ex.resolve_mode({ex.ENV_MODE: "yolo"})[0] == ex.MODE_OFF


def test_kill_switch_overrides_paper_mode():
    assert ex.resolve_mode({ex.ENV_MODE: "paper", ex.ENV_KILL: "1"})[0] == ex.MODE_OFF


# --- intents from a published report ------------------------------------

def test_only_buy_and_sell_signals_become_orders():
    intents, _ = ex.intents_from_report(_report([_plan(), _plan("GBPUSD", "WAIT")]), now=NOW)
    assert [i.symbol for i in intents] == ["EURUSD"]


def test_stale_snapshot_routes_nothing():
    intents, skipped = ex.intents_from_report(_report([_plan()], generated_at=NOW - 3 * 3600), now=NOW)
    assert intents == [] and skipped


def test_risk_vetoed_signal_is_not_routed():
    intents, skipped = ex.intents_from_report(
        _report([_plan(risk_veto_reason="portfolio risk limit")]), now=NOW)
    assert intents == []
    assert any("risk veto" in s for s in skipped)


def test_zero_size_signal_is_not_routed():
    intents, _ = ex.intents_from_report(_report([_plan(lots=0.0)]), now=NOW)
    assert intents == []


def test_prices_are_rounded_to_the_instrument():
    intents, _ = ex.intents_from_report(_report([_plan(entry=1.1012345678)]), now=NOW)
    assert intents[0].entry == round(1.1012345678, ex.price_digits("EURUSD"))


def test_gold_and_silver_can_be_routed_when_they_are_signals():
    intents, _ = ex.intents_from_report(_report([
        _plan("XAUUSD", "SELL", entry=3630.4, stop=3645.0, target=3600.0, lots=0.16, units=16.0),
    ]), now=NOW)
    assert intents and intents[0].symbol == "XAUUSD"


def test_client_order_id_is_deterministic_and_changes_with_the_signal():
    a, _ = ex.intents_from_report(_report([_plan()]), now=NOW)
    b, _ = ex.intents_from_report(_report([_plan()]), now=NOW)
    c, _ = ex.intents_from_report(_report([_plan(stop=1.0950)]), now=NOW)
    assert a[0].client_order_id == b[0].client_order_id
    assert a[0].client_order_id != c[0].client_order_id


# --- routing gates -------------------------------------------------------

def _intents(*plans):
    intents, _ = ex.intents_from_report(_report(list(plans)), now=NOW)
    return intents


def test_no_order_leaves_when_mode_is_off():
    broker = ex.PaperBroker()
    results = ex.route(_intents(_plan()), broker, mode=ex.MODE_OFF, reason="routing is off")
    assert results[0].status == "refused" and broker.fills == []


def test_paper_mode_fills_at_the_signal_entry():
    broker = ex.PaperBroker()
    results = ex.route(_intents(_plan()), broker, mode=ex.MODE_PAPER, reason="paper trading")
    assert results[0].status == "filled"
    assert results[0].fill_price == results[0].intent.entry
    assert len(broker.fills) == 1


def test_kill_switch_refuses_everything():
    broker = ex.PaperBroker()
    results = ex.route(_intents(_plan()), broker, mode=ex.MODE_PAPER, reason="paper", kill=True)
    assert results[0].status == "refused" and broker.fills == []


def test_daily_loss_limit_halts_routing():
    broker = ex.PaperBroker()
    results = ex.route(_intents(_plan()), broker, mode=ex.MODE_PAPER, reason="paper", daily_pnl_pct=-3.0)
    assert results[0].status == "refused" and "daily loss" in results[0].reason
    assert broker.fills == []


def test_duplicate_signal_is_not_ordered_twice():
    intents = _intents(_plan())
    broker = ex.PaperBroker()
    first = ex.route(intents, broker, mode=ex.MODE_PAPER, reason="paper")
    again = ex.route(intents, broker, mode=ex.MODE_PAPER, reason="paper",
                     already_sent={first[0].intent.client_order_id})
    assert again[0].status == "refused" and "duplicate" in again[0].reason
    assert len(broker.fills) == 1


def test_size_cap_refuses_an_oversized_order():
    broker = ex.PaperBroker()
    big = _intents(_plan(lots=5.0))
    results = ex.route(big, broker, mode=ex.MODE_PAPER, reason="paper",
                       limits=ex.GuardLimits(max_lots_per_order=1.0))
    assert results[0].status == "refused" and "cap" in results[0].reason


def test_run_order_cap_stops_after_the_limit():
    plans = [_plan(symbol=s) for s in ("EURUSD", "GBPUSD", "USDJPY")]
    broker = ex.PaperBroker()
    results = ex.route(_intents(*plans), broker, mode=ex.MODE_PAPER, reason="paper",
                       limits=ex.GuardLimits(max_orders_per_run=2))
    assert [r.status for r in results] == ["filled", "filled", "refused"]
    assert len(broker.fills) == 2


def test_the_router_has_no_network_or_live_broker_import():
    from pathlib import Path
    src = (Path(__file__).resolve().parent.parent / "fxbot" / "execution.py").read_text(encoding="utf-8")
    for banned in ("import requests", "import urllib", "import socket", "import httpx", "ibapi", "MetaTrader5"):
        assert banned not in src, banned
