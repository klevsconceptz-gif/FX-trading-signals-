"""Static checks for the deployment files on the existing Cloudflare route.

The deploy path is the Worker in worker/ (D1 and KV) plus the Pages function in
functions/. These checks run offline. They catch drift: a variable the Worker or
the app reads that the guide does not document, a binding that would bring in a
paid or non-Cloudflare service, or a Pages proxy that no longer points at the Worker.
"""

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEPLOY_DOC = ROOT / "docs" / "CLOUDFLARE_DEPLOYMENT.md"
REQUIREMENTS = ROOT / "docs" / "CLOUDFLARE_REQUIREMENTS.md"
ENV_PATTERN = r"\b((?:KLEVS|KFX)_[A-Z0-9_]+)\b"


def _app_env_vars() -> set[str]:
    names: set[str] = set()
    for path in (ROOT / "fxbot").glob("*.py"):
        names.update(re.findall(ENV_PATTERN, path.read_text(encoding="utf-8")))
    return names


def _worker_env_vars() -> set[str]:
    names: set[str] = set()
    for path in list((ROOT / "worker" / "src").glob("*.js")) + list((ROOT / "functions").rglob("*.js")):
        names.update(re.findall(r"\benv\.([A-Z][A-Z0-9_]+)\b", path.read_text(encoding="utf-8")))
    return names


def _worker_config() -> dict:
    return json.loads((ROOT / "worker" / "wrangler.jsonc").read_text(encoding="utf-8"))


def test_deployment_guide_documents_every_variable_the_app_reads():
    doc = DEPLOY_DOC.read_text(encoding="utf-8")
    missing = {name for name in _app_env_vars() if name not in doc}
    assert not missing, f"document these in {DEPLOY_DOC.name}: {sorted(missing)}"


def test_deployment_guide_documents_every_variable_the_worker_reads():
    doc = DEPLOY_DOC.read_text(encoding="utf-8")
    missing = {name for name in _worker_env_vars() if name not in doc}
    assert not missing, f"document these in {DEPLOY_DOC.name}: {sorted(missing)}"


def test_worker_binds_only_free_tier_cloudflare_resources():
    config = _worker_config()
    assert [b["binding"] for b in config["d1_databases"]] == ["DB"]
    assert [b["binding"] for b in config["kv_namespaces"]] == ["KV"]
    for paid_or_stored_elsewhere in ("r2_buckets", "containers", "send_email", "durable_objects", "routes"):
        assert paid_or_stored_elsewhere not in config, (
            f"worker/wrangler.jsonc must not bind {paid_or_stored_elsewhere}: it is not part of the existing deploy"
        )


def test_no_container_or_bucket_code_on_the_worker_route():
    for path in list((ROOT / "worker").rglob("*.js")) + list((ROOT / "functions").rglob("*.js")):
        text = path.read_text(encoding="utf-8")
        for banned in ("BACKUPS", "send_email", "Container", "R2", "__internal"):
            assert banned not in text, f"{path.relative_to(ROOT)} must not use {banned}"


def test_pages_function_proxies_to_the_worker_and_declares_its_origin_variable():
    text = (ROOT / "functions" / "api" / "[[path]].js").read_text(encoding="utf-8")
    assert "fx-trading-signals.klevsconceptz.workers.dev" in text
    assert "KLEVS_API_ORIGIN" in text


def test_dockerfile_copy_sources_exist():
    text = (ROOT / "Dockerfile").read_text(encoding="utf-8")
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("COPY "):
            continue
        parts = line.split()[1:]
        for src in [p for p in parts[:-1] if not p.startswith("--")]:
            assert (ROOT / src).exists(), f"Dockerfile COPY source missing: {src}"


def test_dockerignore_keeps_secrets_and_local_state_out_of_the_image():
    lines = {
        line.strip()
        for line in (ROOT / ".dockerignore").read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.strip().startswith("#")
    }
    for pattern in (".env", ".env.*", ".git", ".venv", "data", "models", "*.db", "*.pkl"):
        assert pattern in lines, f".dockerignore should exclude {pattern}"


def test_every_external_host_in_code_is_in_the_requirements_doc():
    """A new outbound host in fxbot/ must be added to the egress list in the requirements."""
    doc = REQUIREMENTS.read_text(encoding="utf-8")
    hosts: set[str] = set()
    for path in (ROOT / "fxbot").glob("*.py"):
        hosts.update(re.findall(r"https?://([A-Za-z0-9.-]+)", path.read_text(encoding="utf-8")))
    missing = {h for h in hosts if h not in doc}
    assert not missing, f"add these hosts to {REQUIREMENTS.name}: {sorted(missing)}"


def test_requirements_doc_states_the_free_tier_limits_and_open_costs():
    doc = REQUIREMENTS.read_text(encoding="utf-8")
    for phrase in ("10 ms", "Workers Paid", "D1", "KV", "signal engine", "KLEVS_RESET_EMAIL_URL"):
        assert phrase in doc, f"{REQUIREMENTS.name} should state: {phrase}"


# -- automated deploy with build secrets ------------------------------------------------

WORKFLOW = ROOT / ".github" / "workflows" / "cloudflare-deploy.yml"


SIGNALS_WORKFLOW = ROOT / ".github" / "workflows" / "signals.yml"


def _workflow_text(path: Path = WORKFLOW) -> str:
    return path.read_text(encoding="utf-8")


def test_deploy_workflow_is_gated_on_tests_and_an_environment():
    text = _workflow_text()
    assert "workflow_dispatch" in text
    assert re.search(r"^  deploy:\n(?:.*\n)*?    needs: test$", text, re.M)
    assert re.search(r"^    environment: production$", text, re.M)


def test_secrets_only_enter_through_env_mappings_never_run_lines():
    # Every secret reference must be an env mapping, `NAME: ${{ secrets.NAME }}`.
    for line in _workflow_text().splitlines():
        if "${{ secrets." not in line:
            continue
        assert re.fullmatch(r"\s+[A-Z_]+: \$\{\{ secrets\.[A-Z0-9_]+ \}\}", line), line


def test_passwords_reach_wrangler_on_stdin_not_argv_and_are_never_echoed():
    text = _workflow_text()
    assert "printf '%s' \"$2\" | npx wrangler secret put \"$1\"" in text
    # no `wrangler secret put NAME VALUE` form that would expose the value in argv
    assert not re.search(r"wrangler secret put \S+ [^-\s]", text)
    for line in text.splitlines():
        if "echo" in line:
            assert "$KFX_" not in line and "secrets." not in line and "$2" not in line, line


def test_repository_holds_no_literal_admin_password():
    from tests.admin_credentials import ADMIN_PW

    text = _workflow_text()
    assert ADMIN_PW not in text
    assert "Local-Only-Strong#2026" not in text


def test_every_secret_and_variable_the_workflow_reads_is_documented():
    text = _workflow_text()
    secret_names = set(re.findall(r"secrets\.([A-Z][A-Z0-9_]+)", text))
    var_names = set(re.findall(r"vars\.([A-Z][A-Z0-9_]+)", text))
    guide = DEPLOY_DOC.read_text(encoding="utf-8")
    for name in sorted(secret_names | var_names):
        assert name in guide, f"{name} is used by the deploy workflow but not documented"


def test_worker_has_no_signal_engine_proxy_left():
    # Signals now come from the D1 snapshot. The Worker must not call an external engine.
    for path in (ROOT / "worker" / "src").glob("*.js"):
        text = path.read_text(encoding="utf-8")
        assert "KFX_SIGNAL_ENGINE" not in text, path.name
        assert "X-KLEVS-ENGINE-TOKEN" not in text, path.name


def test_signal_publish_runs_twice_hourly_without_a_clock_gate_and_uses_build_secrets():
    text = _workflow_text(SIGNALS_WORKFLOW)
    assert 'cron: "5,35 * * * *"' in text  # twice an hour, so a late or skipped GitHub run still leaves a fresh snapshot
    assert "cron: \"5 12,13" not in text and "TZ=America/New_York" not in text  # no fixed Eastern slots
    assert not re.search(r"^  gate:$", text, re.M)  # the clock gate job is gone; every run publishes
    assert "needs: gate" not in text
    assert "workflow_dispatch" in text
    assert re.search(r"^    environment: production$", text, re.M)
    assert "python -m scripts.publish_signals" in text
    assert "KFX_LIVE_DATA: \"1\"" in text  # the publisher must never fall back silently
    for line in text.splitlines():
        if "${{ secrets." in line:
            assert re.fullmatch(r"\s+[A-Z_]+: \$\{\{ secrets\.[A-Z0-9_]+ \}\}", line), line
    guide = DEPLOY_DOC.read_text(encoding="utf-8")
    for name in set(re.findall(r"secrets\.([A-Z][A-Z0-9_]+)", text)) | set(re.findall(r"vars\.([A-Z][A-Z0-9_]+)", text)):
        assert name in guide, name


def test_no_engine_token_secret_is_requested_by_any_workflow():
    for path in (WORKFLOW, SIGNALS_WORKFLOW):
        assert "KFX_SIGNAL_ENGINE_TOKEN" not in _workflow_text(path), path.name


def test_signal_publish_is_the_only_writer_of_the_signal_cache():
    publisher = (ROOT / "fxbot" / "publish.py").read_text(encoding="utf-8")
    assert "INSERT OR REPLACE INTO signal_cache" in publisher
    worker_writes = [
        p.name for p in (ROOT / "worker" / "src").glob("*.js")
        if re.search(r"(INSERT|UPDATE|DELETE)[^\n]*signal_cache", p.read_text(encoding="utf-8"))
    ]
    assert worker_writes == []


def test_deploy_creates_cloudflare_resources_before_migrations():
    text = _workflow_text()
    bootstrap = text.index("npm run cloudflare:bootstrap")
    migrate = text.index("wrangler d1 migrations apply DB --remote")
    assert bootstrap < migrate, "resources must exist before migrations run"
    assert "npm run cloudflare:bootstrap:test" in text, "test job should run the bootstrap tests"
    assert (ROOT / "scripts" / "cloudflare_bootstrap.mjs").is_file()
    assert (ROOT / "scripts" / "test" / "cloudflare-bootstrap.test.mjs").is_file()


def test_pages_deploy_runs_from_repository_root():
    # Wrangler uploads the functions/ folder that sits where the command runs (the /api proxy).
    text = _workflow_text()
    assert "npx wrangler pages deploy dist" in text
    assert "cd dist" not in text

PAGES_WORKFLOW = ROOT / ".github" / "workflows" / "pages-deploy.yml"


def test_pages_workflow_deploys_pages_only_on_main_pushes_and_manual_runs():
    text = PAGES_WORKFLOW.read_text(encoding="utf-8")
    assert "branches: [main]" in text
    assert "workflow_dispatch" in text
    assert "environment: production" in text
    # Pages only: the Worker, its migrations and its secrets stay in cloudflare-deploy.yml.
    for forbidden in ("wrangler deploy", "d1 migrations", "wrangler secret", "KFX_ADMIN", "TELEGRAM"):
        assert forbidden not in text, forbidden
    assert "npx wrangler pages deploy dist" in text
    assert "--branch \"$prod_branch\"" in text
    assert "concurrency:" in text and "cloudflare-deploy" in text


def test_deploy_does_not_require_an_admin_email():
    text = _workflow_text()
    assert "ADMIN_EMAIL_ADDRESS must be set" not in text
    assert "ADMIN_EMAIL_ADDRESS is optional" in text
    assert "<ADMIN_USERNAME>@bootstrap.invalid" in text


def test_worker_deploys_on_main_pushes_that_change_the_worker_and_leaves_pages_manual():
    text = _workflow_text()
    assert "push:" in text and "branches: [main]" in text
    assert '"worker/**"' in text
    # Pages is deployed only when the manual input asks for it, never on a push.
    assert "if: ${{ inputs.deploy_pages }}" in text


def test_deploy_reports_secret_presence_without_values():
    text = _workflow_text()
    assert "Report which production secrets reached the job" in text
    assert "presence only" in text
    report = text.split("Report which production secrets reached the job", 1)[1].split("# Finds or creates", 1)[0]
    assert "secrets." in report  # only in env mappings
    assert "echo \"$" not in report and "${!n}" in report



def test_every_put_secret_variable_is_mapped_in_step_env():
    # Regression (deploy run #82): the step referenced $METAAPI_TOKEN under `set -u`
    # without mapping it in the step env, aborting the deploy. Every variable the
    # step passes to put_secret must be mapped from secrets in that step's env.
    text = _workflow_text()
    step = text.split("- name: Set Worker secrets from build secrets", 1)[1].split("- name: Deploy the Pages site", 1)[0]
    env_block, run_block = step.split("run: |", 1)
    mapped = set(re.findall(r"^\s+([A-Z][A-Z0-9_]+): \$\{\{ secrets\.", env_block, re.M))
    used = re.findall(r'put_secret ([A-Z][A-Z0-9_]+) "\$([A-Z][A-Z0-9_]+)"', run_block)
    assert used, "expected put_secret calls in the deploy workflow"
    for name, var in used:
        assert name == var, f"put_secret {name} should pass ${name}, not ${var}"
        assert var in mapped, f"${var} is used in the step but not mapped in its env (unbound under set -u)"


def test_telegram_chat_id_format_is_checked_without_printing_value():
    publish = _workflow_text(SIGNALS_WORKFLOW)
    assert "^-?[0-9]+$" in publish
    assert "Telegram chat ID format" in publish
    assert '${#TELEGRAM_CHAT_ID}' in publish


def test_channel_membership_is_removed_but_signal_posting_stays():
    deploy = _workflow_text()
    # The join-tracking webhook is deleted, not registered, and nothing in the deploy sets its secret.
    assert "scripts/remove_telegram_webhook.mjs" in deploy
    assert "register_telegram_webhook" not in deploy
    assert "TELEGRAM_WEBHOOK_SECRET" not in deploy
    assert "telegram/webhook" not in (ROOT / "worker" / "src" / "index.js").read_text(encoding="utf-8")
    # Signal posting from the publish job and the Worker cron is still wired.
    assert "python -m scripts.post_telegram" in _workflow_text(SIGNALS_WORKFLOW)
    assert "postSignalUpdates" in (ROOT / "worker" / "src" / "index.js").read_text(encoding="utf-8")


def test_deploys_and_the_publish_only_run_from_main():
    # Production deploys and signal publishes come from main only, never from a session branch.
    for path in (ROOT / ".github" / "workflows" / "cloudflare-deploy.yml", ROOT / ".github" / "workflows" / "pages-deploy.yml"):
        assert "if: github.ref == 'refs/heads/main'" in path.read_text(encoding="utf-8"), path.name
    publish = _workflow_text(SIGNALS_WORKFLOW)
    assert "if: github.ref == 'refs/heads/main'\n" in publish

