"""Find-your-broker panel: present on the How it works tab, public endpoint, escaped output."""

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def test_panel_and_form_are_in_the_how_it_works_tab():
    html = _read("static/index.html")
    about = html[html.index('id="tab-about"'):]
    assert 'id="broker-finder"' in about
    for field in ("bf-instrument", "bf-budget", "bf-api", "bf-paper", "broker-results"):
        assert f'id="{field}"' in html or f'name="{field}"' in html or field in html


def test_panel_states_it_is_information_only():
    html = _read("static/index.html")
    assert "information only" in html.lower()


def test_app_calls_the_public_best_fit_endpoint_and_escapes_output():
    js = _read("static/app.js")
    assert "/api/brokers/best-fit?" in js
    assert "function renderBrokerMatches" in js
    block = js[js.index("function renderBrokerMatches"):]
    block = block[:block.index("\n}\n")]
    assert "${esc(m.name)}" in block and "${esc(r.disclaimer)}" in block


def test_worker_routes_are_public_and_read_only():
    src = _read("worker/src/index.js")
    assert 'path === "/api/brokers" && method === "GET"' in src
    assert 'path === "/api/brokers/best-fit" && method === "GET"' in src
    # the broker routes must not require a login or a payment
    i = src.index('path === "/api/brokers" && method === "GET"')
    assert "requirePaidAccess" not in src[i:i + 400]


def test_form_asks_for_residence_and_funding_method_and_the_app_sends_both():
    html = _read("static/index.html")
    assert 'id="bf-residence"' in html and 'value="us"' in html and 'value="non_us"' in html
    assert 'id="bf-deposit"' in html
    for method in ("crypto", "card", "bank"):
        assert f'value="{method}"' in html
    js = _read("static/app.js")
    assert 'residence: $("#bf-residence").value' in js
    assert 'deposit: $("#bf-deposit").value' in js


def test_the_panel_says_no_deposit_is_taken_here():
    html = _read("static/index.html")
    assert "no deposit is taken" in html


def test_full_broker_list_is_on_the_app_page_and_loads_from_the_public_api():
    html = _read("static/index.html")
    assert 'id="broker-list"' in html
    assert "All brokers in our list" in html
    js = _read("static/app.js")
    assert "async function loadBrokerList" in js
    assert 'request("/api/brokers"' in js
    assert "loadBrokerList();" in js


def test_unconfirmed_broker_facts_are_labelled_not_confirmed_and_never_yes():
    js = _read("static/app.js")
    block = js[js.index("const brokerFact"):js.index("async function loadBrokerList")]
    assert '"not confirmed"' in block
    assert "crypto deposit not confirmed" in block
    assert "esc(b.name)" in block and "esc(b.legal_entity)" in block


def test_panel_says_funding_and_withdrawals_happen_at_the_broker():
    html = _read("static/index.html")
    about = html[html.index('id="tab-about"'):]
    assert "Funding and withdrawals" in about
    assert "does not receive, hold or send trading money" in about
    readme = _read("README.md")
    assert "does not hold, receive or send trading money" in readme


def test_broker_picker_is_wired_and_reports_auto_trade_unavailable():
    html = _read("static/index.html")
    assert 'id="broker-select"' in html and 'id="broker-save"' in html
    js = _read("static/app.js")
    assert '"/api/me/broker"' in js
    assert "Automatic trading is not available" not in js  # the reason comes from the server
    migration = _read("worker/migrations/0009_user_broker_settings.sql")
    assert "CREATE TABLE IF NOT EXISTS user_broker_settings" in migration
    route = _read("worker/src/index.js")
    assert '"/api/me/broker"' in route
