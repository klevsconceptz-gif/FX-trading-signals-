"""The dashboard (/app) has a button back to the admin console, shown only to operator accounts."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _read(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


def test_dashboard_has_admin_console_button_hidden_by_default():
    html = _read("static/index.html")
    m = re.search(r'<button[^>]*id="btn-admin"[^>]*>', html)
    assert m, "dashboard needs a #btn-admin button"
    assert "hidden" in m.group(0), "the button must start hidden"
    assert "Admin console" in m.group(0) or "Admin console" in html


def test_admin_button_shows_only_for_admin_role():
    js = _read("static/app.js")
    assert re.search(r'\$\("#btn-admin"\)\.hidden\s*=\s*s\.role\s*!==\s*"admin"', js)


def test_admin_button_is_cleared_when_paywall_locks():
    js = _read("static/app.js")
    lock = js[js.index("function lockPaywall"):]
    lock = lock[:lock.index("\n}\n")]
    assert '$("#btn-admin").hidden = true' in lock


def test_admin_button_routes_to_admin_console_via_runtime():
    js = _read("static/app.js")
    assert 'window.KLEVS.route("admin")' in js
    assert '$("#btn-admin").addEventListener("click"' in js


def test_runtime_loads_before_app_so_route_is_available():
    html = _read("static/index.html")
    assert html.index("/static/runtime.js") < html.index("/static/app.js")


def test_admin_route_exists_in_web_map():
    rt = _read("static/runtime.js")
    assert 'admin: "/admin"' in rt
