"""Import the latest AMFI scheme-wise holdings disclosures into Supabase.

AMFI's own disclosure page publishes the AMC and quarter selectors. Its public
endpoint serves a JSON response and an Excel download for an AMC/quarter pair.
This job stores one latest snapshot per scheme and preserves its quarter end.
"""
from __future__ import annotations

import argparse
import calendar
import json
import logging
import os
import re
import sys
import time
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import requests
from requests.adapters import HTTPAdapter
from supabase import Client, create_client
from urllib3.util.retry import Retry

PORTAL = "https://www.amfiindia.com/otherdata/scheme-wise-disclosure"
DATA_API = "https://www.amfiindia.com/api/schemewisedisclosure-investment"
JOB_NAME = "amfi_latest_portfolio_holdings"
USER_AGENT = os.getenv("INGESTION_USER_AGENT", "FundscopeResearch/0.1 (AMFI disclosure ingestion)")
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("amfi-portfolio")


def load_local_env() -> None:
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
            value = value.strip().strip("\"'")
            os.environ[name] = value


def http_session() -> requests.Session:
    retry = Retry(total=3, connect=3, read=2, backoff_factor=1.5,
                  status_forcelist=(429, 500, 502, 503, 504), allowed_methods={"GET"})
    session = requests.Session()
    session.mount("https://", HTTPAdapter(max_retries=retry))
    session.headers.update({"User-Agent": USER_AGENT, "Accept": "application/json, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, */*"})
    return session


def _matching_array(text: str, property_name: str) -> list[dict[str, Any]]:
    marker = f'"{property_name}":'
    start = text.find(marker)
    if start < 0:
        return []
    start = text.find("[", start + len(marker))
    if start < 0:
        return []
    quoted = escaped = False
    depth = 0
    for index in range(start, len(text)):
        char = text[index]
        if quoted:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                quoted = False
            continue
        if char == '"':
            quoted = True
        elif char == "[":
            depth += 1
        elif char == "]":
            depth -= 1
            if depth == 0:
                try:
                    value = json.loads(text[start:index + 1])
                    return value if isinstance(value, list) else []
                except json.JSONDecodeError:
                    return []
    return []


def extract_portal_lists(html: str) -> tuple[list[dict], list[dict]]:
    """Read the same server-rendered AMC/quarter options used by AMFI's page."""
    for match in re.finditer(r"self\.__next_f\.push\((.*?)\)</script>", html, re.DOTALL):
        try:
            frame = json.loads(match.group(1))
            payload = frame[1] if isinstance(frame, list) and len(frame) > 1 else ""
        except (json.JSONDecodeError, TypeError):
            continue
        if not isinstance(payload, str):
            continue
        amcs = _matching_array(payload, "mutualFunds")
        quarters = _matching_array(payload, "quarters")
        if amcs and quarters:
            return amcs, quarters
    raise ValueError("Could not discover AMFIs and reporting quarters from the official AMFI disclosure portal")


def quarter_start(value: str) -> date:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return parsed.date().replace(day=1)


def quarter_end(start: date) -> date:
    month = start.month + 2
    year = start.year + (month - 1) // 12
    month = (month - 1) % 12 + 1
    return date(year, month, calendar.monthrange(year, month)[1])


def fetch_portal(session: requests.Session) -> tuple[list[dict], list[dict]]:
    response = session.get(PORTAL, timeout=(10, 45))
    response.raise_for_status()
    return extract_portal_lists(response.text)


def _norm(value: Any) -> str:
    return re.sub(r"[^a-z0-9]", "", str(value or "").lower())


def add_failed_scheme(report: dict, failure: dict, seen: set[str]) -> None:
    identity = str(failure.get("scheme_code") or f"{failure.get('amc', '')}:{_norm(failure.get('scheme'))}")
    key = f"{identity}:{failure.get('reason', '')}"
    if key not in seen:
        seen.add(key)
        report["failed_schemes"].append(failure)


def _number(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip().replace(",", "").replace("₹", "")
    if not text or text in ("-", "—", "NA", "N/A"):
        return None
    percent = text.endswith("%")
    if percent:
        text = text[:-1].strip()
    try:
        result = float(text)
        return result
    except ValueError:
        return None


ALIASES = {
    "scheme_name": {"schemename", "scheme", "fundname", "mutualfundscheme"},
    "scheme_code": {"scheme_code", "schemecode", "amficode", "amfischemecode"},
    "scheme_isin": {"schemeisin", "fundisin", "amfiisin"},
    "isin": {"isin", "securityisin", "stockisin"},
    "security_name": {"companyname", "companyissuername", "securityname", "stockname", "issuername", "company", "name"},
    "asset_class": {"securitytype", "assetclass", "assettype", "instrumenttype"},
    "sector": {"sector", "industry"},
    "quantity": {"quantity", "qty", "units", "holdingquantity"},
    "market_value": {"marketvalue", "marketvalueinlakhs", "value", "marketvaluecrores", "marketvalueinrupees", "marketvalueinrcr"},
    "portfolio_weight": {"marketvaluepercentage", "marketvalueasaumofscheme", "marketvalueasofaumofscheme", "marketvalueaspercentageofaumofscheme", "percentageofnav", "percentageofnetassets", "portfolioweight", "weightpercentage", "weight", "percentage"},
}


def normalize_rows(rows: list[dict]) -> list[dict]:
    normalized = []
    for source in rows:
        row = {_norm(key): value for key, value in source.items()}
        extracted = {}
        for field, names in ALIASES.items():
            value = next((row.get(_norm(name)) for name in names if row.get(_norm(name)) not in (None, "")), None)
            extracted[field] = value
        name = str(extracted.get("security_name") or "").strip()
        scheme_name = str(extracted.get("scheme_name") or "").strip()
        if not name or not scheme_name:
            continue
        raw_isin = str(extracted.get("isin") or "").strip().upper()
        isin = raw_isin if re.fullmatch(r"[A-Z]{2}[A-Z0-9]{9}[0-9]", raw_isin) else None
        raw_scheme_isin = str(extracted.get("scheme_isin") or "").strip().upper()
        scheme_isin = raw_scheme_isin if re.fullmatch(r"[A-Z]{2}[A-Z0-9]{9}[0-9]", raw_scheme_isin) else None
        weight = _number(extracted.get("portfolio_weight"))
        if weight is not None and not 0 <= weight <= 100:
            weight = None
        normalized.append({
            "scheme_name": scheme_name,
            "scheme_code": int(extracted["scheme_code"]) if str(extracted.get("scheme_code") or "").isdigit() else None,
            "scheme_isin": scheme_isin,
            "stock_name": name,
            "isin": isin,
            "asset_class": str(extracted["asset_class"]).strip() if extracted.get("asset_class") else None,
            "sector": str(extracted["sector"]).strip() if extracted.get("sector") else None,
            "quantity": _number(extracted.get("quantity")),
            "market_value": _number(extracted.get("market_value")),
            "portfolio_weight": weight,
        })
    return normalized


def parse_excel(payload: bytes) -> list[dict] | None:
    if not payload.startswith(b"PK"):
        return None
    try:
        from io import BytesIO
        from openpyxl import load_workbook
        workbook = load_workbook(BytesIO(payload), read_only=True, data_only=True)
    except Exception as exc:
        raise ValueError(f"AMFI Excel response could not be opened: {exc}") from exc
    all_rows: list[dict] = []
    for sheet in workbook.worksheets:
        matrix = sheet.iter_rows(values_only=True)
        buffered = []
        for _ in range(30):
            try:
                buffered.append(next(matrix))
            except StopIteration:
                break
        header_at = None
        for index, cells in enumerate(buffered):
            keys = {_norm(cell) for cell in cells if cell is not None}
            if any(key in ALIASES["scheme_name"] for key in keys) and any(key in ALIASES["security_name"] for key in keys):
                header_at = index
                break
        if header_at is None:
            continue
        headers = [_norm(value) for value in buffered[header_at]]
        for cells in buffered[header_at + 1:] + list(matrix):
            if not cells or all(value is None for value in cells):
                continue
            all_rows.append({headers[index]: cells[index] for index in range(min(len(headers), len(cells))) if headers[index]})
    # A header-only workbook is AMFI's normal representation of a quarter
    # without data for the selected AMC. `None` means an unknown workbook.
    return all_rows


def fetch_disclosure(session: requests.Session, mf_id: str, start: date, delay: float) -> list[dict] | None:
    params = {"MF_ID": mf_id, "strMonth": start.strftime("%d-%b-%Y"), "excel": "true"}
    response = session.get(DATA_API, params=params, timeout=(10, 90), headers={"Referer": PORTAL})
    response.raise_for_status()
    time.sleep(delay)
    records = parse_excel(response.content)
    if records is None:
        try:
            payload = response.json()
        except ValueError as exc:
            raise ValueError(f"AMFI returned neither an Excel workbook nor JSON (content-type {response.headers.get('Content-Type')})") from exc
        if isinstance(payload, dict) and any("no data" in str(value).lower() or str(value).lower() == "nil" for value in payload.values()):
            return None
        if isinstance(payload, list):
            records = payload
        elif isinstance(payload, dict) and isinstance(payload.get("data"), list):
            records = payload["data"]
        else:
            return None
    rows = normalize_rows(records)
    return rows or None


def list_schemes(db: Client) -> list[dict]:
    output: list[dict] = []
    for offset in range(0, 50000, 1000):
        result = db.table("mutual_fund_schemes").select("id,scheme_code,scheme_name,amc_id,isin_growth,isin_dividend_payout,isin_dividend_reinvestment").order("scheme_code").range(offset, offset + 999).execute()
        output.extend(result.data or [])
        if not result.data or len(result.data) < 1000:
            break
    return output


def map_scheme(row: dict, by_code: dict, by_name: dict, amc_id: str) -> dict | None:
    if row.get("scheme_code") in by_code:
        return by_code[row["scheme_code"]]
    choices = by_name.get((amc_id, _norm(row["scheme_name"])), [])
    if row.get("scheme_isin"):
        choices = [item for item in choices if row["scheme_isin"] in {item.get("isin_growth"), item.get("isin_dividend_payout"), item.get("isin_dividend_reinvestment")}]
    return choices[0] if len(choices) == 1 else None


def save_scheme_holdings(db: Client, scheme_id: str, report_date: date, source_url: str, rows: list[dict]) -> int:
    sectors = sorted({row["sector"] for row in rows if row.get("sector")})
    sector_ids = {}
    if sectors:
        db.table("sectors").upsert([{"name": name} for name in sectors], on_conflict="name").execute()
        result = db.table("sectors").select("id,name").in_("name", sectors).execute()
        sector_ids = {item["name"]: item["id"] for item in result.data or []}

    identified = {}
    unidentified = []
    for row in rows:
        if row.get("isin"):
            current = identified.get(row["isin"])
            if current is None:
                identified[row["isin"]] = row
            else:
                for field in ("quantity", "market_value", "portfolio_weight"):
                    if row.get(field) is not None:
                        current[field] = (current.get(field) or 0) + row[field]
        else:
            unidentified.append(row)

    stock_ids: dict[str, str] = {}
    if identified:
        securities = [{"isin": isin, "name": row["stock_name"], "sector_id": sector_ids.get(row.get("sector"))}
                      for isin, row in identified.items()]
        db.table("stocks").upsert(securities, on_conflict="isin").execute()
        for offset in range(0, len(securities), 500):
            batch = securities[offset:offset + 500]
            result = db.table("stocks").select("id,isin").in_("isin", [item["isin"] for item in batch]).execute()
            stock_ids.update({item["isin"]: item["id"] for item in result.data or []})
    holding_records = []
    for row in rows:
        isin = row.get("isin")
        if isin and isin not in stock_ids:
            continue
        if not isin:
            inserted = db.table("stocks").insert({"name": row["stock_name"], "sector_id": sector_ids.get(row.get("sector"))}).execute()
            if not inserted.data:
                continue
            stock_id = inserted.data[0]["id"]
        else:
            stock_id = stock_ids[isin]
        holding_records.append({
            "stock_id": stock_id,
            "quantity": row.get("quantity"),
            "market_value": row.get("market_value"),
            "portfolio_weight": row.get("portfolio_weight"),
            "asset_class": row.get("asset_class"),
        })
    if not holding_records:
        return 0
    result = db.rpc("replace_current_fund_holdings", {
        "p_scheme_id": scheme_id,
        "p_portfolio_date": report_date.isoformat(),
        "p_source_url": source_url,
        "p_holdings": holding_records,
    }).execute()
    inserted_count = result.data
    if isinstance(inserted_count, list) and inserted_count:
        inserted_count = inserted_count[0]
    return int(inserted_count or 0)


def run(db: Client, *, max_amcs: int | None = None, max_quarters: int = 4, delay: float = 0.5) -> dict:
    session = http_session()
    amcs, quarters = fetch_portal(session)
    quarters = sorted((q for q in quarters if q.get("QuarterDate")), key=lambda q: q["QuarterDate"], reverse=True)[:max_quarters]
    if max_amcs:
        amcs = amcs[:max_amcs]
    schemes = list_schemes(db)
    by_code = {int(row["scheme_code"]): row for row in schemes}
    by_name: dict[tuple[str, str], list[dict]] = {}
    for row in schemes:
        amc_id = row.get("amc_id")
        if amc_id:
            by_name.setdefault((amc_id, _norm(row["scheme_name"])), []).append(row)
    # Resolve AMFI AMC labels to local AMC IDs once.
    amc_names = sorted({str(amc.get("mf_name") or amc.get("amc_name") or "").strip() for amc in amcs if amc.get("mf_name") or amc.get("amc_name")})
    if amc_names:
        db.table("amcs").upsert([{"name": name, "source_url": PORTAL} for name in amc_names], on_conflict="name").execute()
    amc_result = db.table("amcs").select("id,name").in_("name", amc_names).execute() if amc_names else None
    local_amc_ids = {item["name"]: item["id"] for item in (amc_result.data if amc_result else [])}
    schemes_by_amc_name: dict[str, list[dict]] = {}
    for row in schemes:
        schemes_by_amc_name.setdefault(row.get("amc_id") or "", []).append(row)
    official_to_local = {name: local_amc_ids.get(name) for name in amc_names}

    report = {
        "source": PORTAL,
        "job_name": JOB_NAME,
        "amcs_discovered": len(amcs),
        "disclosure_files_found": 0,
        "schemes_discovered": len(schemes),
        "successfully_processed_schemes": 0,
        "processed_scheme_details": [],
        "failed_schemes": [],
        "schemes_missing_disclosures": [],
        "amcs_missing_disclosures": [],
        "amc_coverage": [],
        "holdings_missing_isin": 0,
        "holdings_missing_quantity": 0,
        "holdings_missing_market_value": 0,
        "holdings_missing_weight": 0,
        "holdings_missing_sector": 0,
        "reporting_dates": {},
        "errors": [],
        "holdings_written": 0,
        "last_successful_update": None,
    }
    processed_ids: set[str] = set()
    failed_keys: set[str] = set()
    log.info("Discovered %d AMC entries, %d reporting quarters and %d schemes", len(amcs), len(quarters), len(schemes))
    for index, amc in enumerate(amcs, 1):
        mf_id = str(amc.get("mf_id") or "")
        amc_name = str(amc.get("mf_name") or amc.get("amc_name") or "").strip()
        matched_for_amc: dict[str, tuple[date, list[dict], str]] = {}
        quarters_checked = 0
        selected_report_date = None
        for quarter in quarters:
            quarters_checked += 1
            start = quarter_start(str(quarter["QuarterDate"]))
            report_date = quarter_end(start)
            try:
                data = fetch_disclosure(session, mf_id, start, delay)
            except Exception as exc:
                message = f"{amc_name} ({quarter.get('QuarterName')}): {str(exc).splitlines()[0][:250]}"
                report["errors"].append(message)
                log.warning("%s", message)
                continue
            if not data:
                continue
            report["disclosure_files_found"] += 1
            selected_report_date = report_date.isoformat()
            source_url = f"{DATA_API}?MF_ID={mf_id}&strMonth={start.strftime('%d-%b-%Y')}&excel=true"
            local_amc_id = official_to_local.get(amc_name)
            for item in data:
                scheme = map_scheme(item, by_code, by_name, local_amc_id or "")
                if not scheme:
                    add_failed_scheme(report, {"amc": amc_name, "scheme": item.get("scheme_name"), "reason": "Could not uniquely map disclosure scheme to AMFI scheme code"}, failed_keys)
                    continue
                matched_for_amc[scheme["id"]] = (report_date, [candidate for candidate in data if candidate.get("scheme_name") == item.get("scheme_name")], source_url)
            # A returned quarter is this AMC's latest available disclosure.
            if matched_for_amc:
                break
        written_for_amc = sum(1 for scheme in schemes_by_amc_name.get(official_to_local.get(amc_name) or "", []) if scheme["id"] in matched_for_amc)
        coverage = {"amfi_mf_id": mf_id, "amc": amc_name, "quarters_checked": quarters_checked,
                    "reporting_date": selected_report_date, "schemes_matched_to_master": written_for_amc,
                    "status": "disclosure_found" if selected_report_date else "no_disclosure_found"}
        report["amc_coverage"].append(coverage)
        if not selected_report_date:
            report["amcs_missing_disclosures"].append({"amfi_mf_id": mf_id, "amc": amc_name})
        schemes_for_amc = schemes_by_amc_name.get(official_to_local.get(amc_name) or "", [])
        for scheme in schemes_for_amc:
            matched = matched_for_amc.get(scheme["id"])
            if not matched:
                continue
            report_date, all_scheme_rows, source = matched
            # Restrict same-name variants only when the disclosure carries a direct scheme code/ISIN.
            matching_rows = [row for row in all_scheme_rows if row.get("scheme_code") == int(scheme["scheme_code"])]
            if not matching_rows and len({item["id"] for item in by_name.get((scheme.get("amc_id"), _norm(scheme["scheme_name"])), [])}) == 1:
                matching_rows = all_scheme_rows
            if not matching_rows:
                add_failed_scheme(report, {"scheme_code": scheme["scheme_code"], "scheme": scheme["scheme_name"], "reason": "Disclosure name matched multiple scheme plans; left unchanged"}, failed_keys)
                continue
            report["holdings_missing_isin"] += sum(1 for row in matching_rows if not row.get("isin"))
            report["holdings_missing_quantity"] += sum(1 for row in matching_rows if row.get("quantity") is None)
            report["holdings_missing_market_value"] += sum(1 for row in matching_rows if row.get("market_value") is None)
            report["holdings_missing_weight"] += sum(1 for row in matching_rows if row.get("portfolio_weight") is None)
            report["holdings_missing_sector"] += sum(1 for row in matching_rows if not row.get("sector"))
            try:
                written = save_scheme_holdings(db, scheme["id"], report_date, source, matching_rows)
                if written == -1:
                    report["errors"].append(f"{scheme['scheme_code']}: skipped older {report_date.isoformat()} disclosure")
                    continue
                if written <= 0:
                    add_failed_scheme(report, {"scheme_code": scheme["scheme_code"], "scheme": scheme["scheme_name"], "reason": "No holdings with an identifiable security row"}, failed_keys)
                    continue
                processed_ids.add(scheme["id"])
                report["successfully_processed_schemes"] += 1
                report["holdings_written"] += written
                report["processed_scheme_details"].append({"scheme_code": scheme["scheme_code"], "scheme": scheme["scheme_name"], "reporting_date": report_date.isoformat(), "holdings_written": written})
                report["reporting_dates"][report_date.isoformat()] = report["reporting_dates"].get(report_date.isoformat(), 0) + 1
            except Exception as exc:
                add_failed_scheme(report, {"scheme_code": scheme["scheme_code"], "scheme": scheme["scheme_name"], "reason": str(exc).splitlines()[0][:250]}, failed_keys)
        if index % 10 == 0 or index == len(amcs):
            log.info("AMFI disclosure scan %d/%d AMCs; %d schemes processed so far", index, len(amcs), report["successfully_processed_schemes"])

    report["schemes_missing_disclosures"] = [
        {"scheme_code": row["scheme_code"], "scheme": row["scheme_name"]}
        for row in schemes if row["id"] not in processed_ids
    ]
    report["last_successful_update"] = datetime.now(timezone.utc).isoformat() if processed_ids else None
    return report


def main() -> int:
    load_local_env()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--max-amcs", type=int, help="Process only the first N AMCs (for a small live smoke test)")
    parser.add_argument("--max-quarters", type=int, default=4, help="Search this many most recent portal quarters per AMC")
    parser.add_argument("--delay", type=float, default=0.5, help="Delay between successful portal downloads")
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    db = None
    log_row = None
    try:
        url, key = os.getenv("SUPABASE_URL"), os.getenv("SUPABASE_SERVICE_ROLE_KEY")
        if not url or not key:
            raise ValueError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required")
        db = create_client(url, key)
        log_row = db.table("data_ingestion_logs").insert({"source": PORTAL, "job_name": JOB_NAME, "status": "running"}).execute().data[0]
        report = run(db, max_amcs=args.max_amcs, max_quarters=max(1, args.max_quarters), delay=max(0, args.delay))
        report_day = datetime.now(ZoneInfo("Asia/Kolkata")).date()
        report_path = args.report or Path(__file__).resolve().parent / "reports" / f"amfi-portfolio-{report_day.isoformat()}.json"
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
        status = "succeeded" if report["successfully_processed_schemes"] else "failed"
        db.table("data_ingestion_logs").update({
            "status": status,
            "records_seen": report["schemes_discovered"],
            "records_written": report["holdings_written"],
            "schemes_processed": report["successfully_processed_schemes"],
            "fetch_succeeded": report["disclosure_files_found"],
            "no_holdings": len(report["schemes_missing_disclosures"]),
            "failed_requests": len(report["errors"]) + len(report["failed_schemes"]),
            "reporting_dates": report["reporting_dates"],
            "coverage_report": report,
            "last_successful_update": report["last_successful_update"],
            "error_message": None if status == "succeeded" else "AMFI returned no usable portfolio disclosures; existing holdings were retained.",
            "completed_at": datetime.now(timezone.utc).isoformat(),
        }).eq("id", log_row["id"]).execute()
        log.info("AMFI portfolio ingestion report: %s", json.dumps({key: report[key] for key in ("amcs_discovered", "disclosure_files_found", "schemes_discovered", "successfully_processed_schemes", "holdings_written", "holdings_missing_isin", "reporting_dates", "last_successful_update")}))
        log.info("Full report written to %s", report_path)
        return 0 if status == "succeeded" else 1
    except Exception as exc:
        log.error("AMFI portfolio ingestion failed: %s", str(exc).splitlines()[0][:400])
        if db is not None and log_row is not None:
            try:
                db.table("data_ingestion_logs").update({"status": "failed", "error_message": str(exc).splitlines()[0][:500], "completed_at": datetime.now(timezone.utc).isoformat()}).eq("id", log_row["id"]).execute()
            except Exception:
                log.error("Could not update the AMFI portfolio ingestion log")
        return 1


if __name__ == "__main__":
    sys.exit(main())
