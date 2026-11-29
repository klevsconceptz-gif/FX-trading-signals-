"""Gold and silver are always in the published scan (watchlist and instruction feed), even when they rank low."""

from types import SimpleNamespace as P

from fxbot import engine as eng


def _waiting(symbols):
    return [P(symbol=s, side="WAIT", confidence=1.0 - i / 100) for i, s in enumerate(symbols)]


def test_gold_ranked_below_the_top_ten_is_still_on_the_watchlist():
    others = [f"FX{i:02d}" for i in range(15)]
    waiting = _waiting([*others, "XAUUSD", "XAGUSD"])  # both metals rank last
    symbols = [p.symbol for p in eng.select_watchlist(waiting)]
    assert "XAUUSD" in symbols and "XAGUSD" in symbols
    assert len(symbols) == eng.WATCHLIST_SIZE + 2


def test_other_markets_keep_the_top_ten_cap():
    waiting = _waiting([f"FX{i:02d}" for i in range(20)])
    assert len(eng.select_watchlist(waiting)) == eng.WATCHLIST_SIZE


def test_metal_already_in_the_top_ten_is_not_duplicated():
    waiting = _waiting(["XAUUSD", "FX01", "FX02", "FX03", "FX04", "FX05", "FX06", "FX07", "FX08", "FX09",
                        "FX10", "FX11"])
    symbols = [p.symbol for p in eng.select_watchlist(waiting)]
    assert symbols.count("XAUUSD") == 1
    assert len(symbols) == eng.WATCHLIST_SIZE


def test_instruction_feed_covers_top_five_and_always_published_metals():
    watch = eng.select_watchlist(_waiting([f"FX{i:02d}" for i in range(12)] + ["XAUUSD", "XAGUSD"]))
    got = [p.symbol for p in eng.select_instruction_watch(watch)]
    assert got[:eng.INSTRUCTION_WATCH_SIZE] == ["FX00", "FX01", "FX02", "FX03", "FX04"]
    assert "XAUUSD" in got and "XAGUSD" in got
    assert all(s.startswith("FX") for s in got[eng.INSTRUCTION_WATCH_SIZE:] if s not in ("XAUUSD", "XAGUSD"))


def test_scan_uses_the_selection_helpers():
    from pathlib import Path
    src = (Path(__file__).resolve().parent.parent / "fxbot" / "engine.py").read_text(encoding="utf-8")
    assert "select_watchlist([p for p in plans if p.side ==" in src
    assert "for p in select_instruction_watch(watch):" in src
