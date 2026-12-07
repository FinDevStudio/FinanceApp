"""Idempotent AMFI latest NAV importer. Raw NAV rows are the sole source of truth."""
from __future__ import annotations

import logging
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import requests
from supabase import Client, create_client
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

SOURCE = "https://portal.amfiindia.com/spages/NAVAll.txt"
AMFI_PAGE = "https://portal.amfiindia.com/spages/NAVAll.txt"
DATE_FORMATS = ("%d-%b-%Y", "%d-%b-%y", "%d/%m/%Y")
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("amfi-nav")


def load_local_env() -> None:
    """Load the repository .env for local runs without printing or overriding process vars."""
    env_file = Path(__file__).resolve().parent.parent / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        name, value = name.strip(), value.strip()
        if name and name.replace("_", "").isalnum() and name not in os.environ:
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            os.environ[name] = value


def parse_nav_text(text: str) -> list[dict]:
    """Parse AMFI's legacy and current NAVAll.txt semicolon-delimited layouts."""
    rows: list[dict] = []
    current_amc: str | None = None
    current_category: str | None = None
    current_scheme_type: str | None = None
    for line_no, raw in enumerate(text.splitlines(), start=1):
        stripped = raw.strip()
        # NAVAll groups rows under official scheme type/category headings, e.g.
        # "Open Ended Schemes(Equity Scheme - Large Cap Fund)".
        if stripped.startswith("Open Ended Schemes(") or stripped.startswith("Close Ended Schemes("):
            heading = stripped.partition("(")[2].rsplit(")", 1)[0]
            current_scheme_type, separator, current_category = heading.partition(" - ")
            if not separator:
                current_scheme_type, current_category = None, heading or None
        if stripped and not stripped[0].isdigit() and re.fullmatch(r"[A-Za-z0-9&.,'() /-]+ Mutual Fund", stripped, re.IGNORECASE):
            current_amc = stripped
        parts = [part.strip() for part in raw.strip().split(";")]
        if len(parts) < 4 or not parts[0].isdigit():
            continue
        try:
            if len(parts) >= 8:  # Code;ISIN;ISIN;Name;Plan;Option;NAV;Date
                code, name, nav_text, date_text = int(parts[0]), parts[3], parts[6], parts[7]
                plan_text, option_text = parts[4].strip(), parts[5].strip()
                isin_primary, isin_reinvestment = parts[1], parts[2]
            elif len(parts) >= 6:  # Older download: Code;ISIN;ISIN;Name;NAV;Date
                code, name, nav_text, date_text = int(parts[0]), parts[3], parts[4], parts[5]
                plan_text, option_text = "", ""
                isin_primary, isin_reinvestment = parts[1], parts[2]
            else:  # Code;Scheme name;NAV;Date
                code, name, nav_text, date_text = int(parts[0]), parts[1], parts[2], parts[3]
                plan_text, option_text = "", ""
                isin_primary, isin_reinvestment = "", ""
            nav = float(nav_text)
            nav_date = next(datetime.strptime(date_text, fmt).date() for fmt in DATE_FORMATS if _valid_date(date_text, fmt))
            if not name or not (nav >= 0):
                raise ValueError("invalid name or NAV")
            option_lower = option_text.lower()
            option_type = "IDCW" if "idcw" in option_lower or "dividend" in option_lower or "payout" in option_lower or "reinvestment" in option_lower else ("Growth" if "growth" in option_lower else None)
            rows.append({
                "scheme_code": code,
                "scheme_name": name,
                "amc_name": current_amc,
                "category": current_category,
                "scheme_type": current_scheme_type,
                "nav": nav,
                "nav_date": nav_date.isoformat(),
                "plan_type": "Direct" if "direct" in plan_text.lower() else ("Regular" if "regular" in plan_text.lower() else None),
                "option_type": option_type,
                "isin_primary": isin_primary if isin_primary != "-" else None,
                "isin_reinvestment": isin_reinvestment if isin_reinvestment != "-" else None,
            })
        except (ValueError, StopIteration, IndexError):
            log.warning("Skipping invalid NAV row %d", line_no)
    return rows


def _valid_date(value: str, fmt: str) -> bool:
    try:
        datetime.strptime(value, fmt)
        return True
    except ValueError:
        return False


def fetch_nav() -> str:
    retry = Retry(total=3, backoff_factor=1, status_forcelist=(429, 500, 502, 503, 504), allowed_methods={"GET"})
    session = requests.Session()
    session.mount("https://", HTTPAdapter(max_retries=retry))
    response = session.get(SOURCE, timeout=(10, 60), headers={"User-Agent": os.getenv("INGESTION_USER_AGENT", "FundscopeResearch/0.1 (contact: configure operator email)")})
    response.raise_for_status()
    response.encoding = "utf-8"
    return response.text


def sync(client: Client, rows: list[dict]) -> int:
    """Upsert scheme master and date-keyed history in bounded, retryable batches."""
    written = 0
    for offset in range(0, len(rows), 500):
        batch = rows[offset:offset + 500]
        for attempt in range(4):
            try:
                codes = [row["scheme_code"] for row in batch]
                existing_result = client.table("mutual_fund_schemes").select("id,scheme_code,amc_id,category,scheme_type,plan_type,option_type,isin_growth,isin_dividend_payout,isin_dividend_reinvestment").in_("scheme_code", codes).execute()
                existing = {item["scheme_code"]: item for item in existing_result.data}
                amc_names = sorted({row["amc_name"] for row in batch if row["amc_name"]})
                if amc_names:
                    client.table("amcs").upsert([{"name": name, "source_url": AMFI_PAGE} for name in amc_names], on_conflict="name").execute()
                amc_result = client.table("amcs").select("id,name").in_("name", amc_names).execute() if amc_names else None
                amc_ids = {item["name"]: item["id"] for item in (amc_result.data if amc_result else [])}
                schemes = []
                for row in batch:
                    old = existing.get(row["scheme_code"], {})
                    scheme = {key: old.get(key) for key in ("category", "scheme_type", "plan_type", "option_type", "isin_growth", "isin_dividend_payout", "isin_dividend_reinvestment")}
                    scheme.update({"scheme_code": row["scheme_code"], "scheme_name": row["scheme_name"], "nav": row["nav"], "nav_date": row["nav_date"], "source_url": AMFI_PAGE})
                    if row.get("category"):
                        scheme["category"] = row["category"]
                    if row.get("scheme_type"):
                        scheme["scheme_type"] = row["scheme_type"]
                    if row.get("plan_type"):
                        scheme["plan_type"] = row["plan_type"]
                    if row.get("option_type"):
                        scheme["option_type"] = row["option_type"]
                    if row.get("option_type") == "Growth" and row.get("isin_primary"):
                        scheme["isin_growth"] = row["isin_primary"]
                    elif row.get("option_type") == "IDCW" and row.get("isin_primary"):
                        scheme["isin_dividend_payout"] = row["isin_primary"]
                    if row.get("isin_reinvestment"):
                        scheme["isin_dividend_reinvestment"] = row["isin_reinvestment"]
                    scheme["amc_id"] = amc_ids.get(row["amc_name"]) if row["amc_name"] else old.get("amc_id")
                    schemes.append(scheme)
                client.table("mutual_fund_schemes").upsert(schemes, on_conflict="scheme_code").execute()
                result = client.table("mutual_fund_schemes").select("id,scheme_code").in_("scheme_code", codes).execute()
                ids = {item["scheme_code"]: item["id"] for item in result.data}
                history = [{"scheme_id": ids[row["scheme_code"]], "nav_date": row["nav_date"], "nav": row["nav"], "source_url": AMFI_PAGE} for row in batch if row["scheme_code"] in ids]
                client.table("scheme_nav_history").upsert(history, on_conflict="scheme_id,nav_date").execute()
                written += len(history)
                break
            except Exception:
                if attempt == 3:
                    raise
                time.sleep(2 ** attempt)
    return written


def main() -> int:
    load_local_env()
    url, key = os.getenv("SUPABASE_URL"), os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        log.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required")
        return 2
    client = create_client(url, key)
    log_row = client.table("data_ingestion_logs").insert({"source": AMFI_PAGE, "job_name": "amfi_latest_nav", "status": "running"}).execute().data[0]
    try:
        log.info("Fetching AMFI latest NAV file")
        text = fetch_nav()
        rows = parse_nav_text(text)
        if not rows or len(rows) < 1000:
            raise ValueError(f"Validation failed: AMFI returned {len(rows)} valid rows; refusing partial import")
        count = sync(client, rows)
        client.table("data_ingestion_logs").update({"status": "succeeded", "records_seen": len(rows), "records_written": count, "completed_at": datetime.now(timezone.utc).isoformat()}).eq("id", log_row["id"]).execute()
        log.info("Imported %d NAV rows from %s", count, AMFI_PAGE)
        return 0
    except Exception as exc:
        client.table("data_ingestion_logs").update({"status": "failed", "error_message": str(exc).splitlines()[0][:500], "completed_at": datetime.now(timezone.utc).isoformat()}).eq("id", log_row["id"]).execute()
        log.error("AMFI ingestion failed: %s", str(exc).splitlines()[0][:300])
        return 1


if __name__ == "__main__":
    sys.exit(main())
