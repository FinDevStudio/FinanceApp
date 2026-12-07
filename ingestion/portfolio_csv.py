"""Import an operator-normalized AMC disclosure CSV without rewriting snapshots.

Required columns: scheme_code,stock_name,portfolio_weight,disclosure_month.
Optional: isin,quantity,market_value. disclosure_month is YYYY-MM-01.
"""
from __future__ import annotations
import argparse
import csv
import logging
import os
import re
import sys
from datetime import datetime, timezone
from collections import defaultdict
from decimal import Decimal, InvalidOperation
from pathlib import Path
from urllib.parse import urlparse

from supabase import create_client

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("portfolio-csv")
REQUIRED = {"scheme_code", "stock_name", "portfolio_weight", "disclosure_month"}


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


def read_rows(path: Path) -> list[dict]:
    with path.open("r", newline="", encoding="utf-8-sig") as source:
        reader = csv.DictReader(source)
        if not reader.fieldnames or not REQUIRED.issubset(set(reader.fieldnames)):
            raise ValueError("CSV must include scheme_code, stock_name, portfolio_weight, disclosure_month")
        rows = []
        for line, raw in enumerate(reader, 2):
            try:
                code = int(raw["scheme_code"].strip())
                name = raw["stock_name"].strip()
                month = raw["disclosure_month"].strip()
                if not name or not re.fullmatch(r"\d{4}-\d{2}-01", month):
                    raise ValueError("stock name and first-day-of-month date are required")
                weight = Decimal(raw["portfolio_weight"].strip())
                quantity = Decimal(raw["quantity"].strip()) if raw.get("quantity", "").strip() else None
                value = Decimal(raw["market_value"].strip()) if raw.get("market_value", "").strip() else None
                isin = raw.get("isin", "").strip().upper() or None
                if weight < 0 or weight > 100 or (quantity is not None and quantity < 0) or (value is not None and value < 0):
                    raise ValueError("weight must be 0–100 and quantity/value must be non-negative")
                rows.append({"scheme_code": code, "stock_name": name, "isin": isin, "portfolio_weight": float(weight), "quantity": float(quantity) if quantity is not None else None, "market_value": float(value) if value is not None else None, "disclosure_month": month})
            except (ValueError, InvalidOperation, KeyError) as exc:
                raise ValueError(f"Invalid CSV row {line}: {exc}") from exc
    if not rows:
        raise ValueError("CSV contains no holdings")
    months = {r["disclosure_month"] for r in rows}
    if len(months) != 1:
        raise ValueError("One file must contain one disclosure month")
    keys = {(r["scheme_code"], r["isin"] or r["stock_name"].casefold()) for r in rows}
    if len(keys) != len(rows):
        raise ValueError("Duplicate scheme/stock rows detected; deduplicate before import")
    sums: dict[int, Decimal] = defaultdict(Decimal)
    for r in rows:
        sums[r["scheme_code"]] += Decimal(str(r["portfolio_weight"]))
    if any(v > Decimal("100.5") for v in sums.values()):
        raise ValueError("A scheme's reported stock weights exceed 100.5%; check units and duplicate rows")
    return rows


def ingest(rows: list[dict], source_url: str) -> int:
    parsed = urlparse(source_url)
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError("source_url must be an https AMC/AMFI disclosure URL")
    url, key = os.getenv("SUPABASE_URL"), os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise ValueError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required")
    db = create_client(url, key)
    codes = sorted({r["scheme_code"] for r in rows})
    scheme_data = db.table("mutual_fund_schemes").select("id,scheme_code,amc_id").in_("scheme_code", codes).execute().data
    schemes = {x["scheme_code"]: x for x in scheme_data}
    missing = set(codes) - set(schemes)
    if missing:
        raise ValueError(f"Unknown scheme codes: {sorted(missing)[:10]}")
    month = rows[0]["disclosure_month"]
    amc_ids = {schemes[r["scheme_code"]]["amc_id"] for r in rows}
    for amc_id in amc_ids:
        if amc_id is None:
            raise ValueError("Scheme-to-AMC mapping is missing; add the official AMC mapping before importing holdings")
        prior = db.table("monthly_portfolio_disclosures").select("id,source_url,status").eq("amc_id", amc_id).eq("disclosure_month", month).maybe_single().execute().data
        if prior and prior.get("source_url") != source_url:
            raise ValueError("A different disclosure source is already recorded for this AMC/month; historical snapshots are immutable")
        if not prior:
            db.table("monthly_portfolio_disclosures").insert({"amc_id": amc_id, "disclosure_month": month, "source_url": source_url, "status": "processing"}).execute()
    stocks: dict[str, str] = {}
    for row in rows:
        identity = row["isin"] or f"name:{row['stock_name'].casefold()}"
        if identity in stocks:
            continue
        q = db.table("stocks").select("id").eq("isin", row["isin"]).maybe_single().execute() if row["isin"] else db.table("stocks").select("id").eq("name", row["stock_name"]).maybe_single().execute()
        found = q.data
        if found:
            stocks[identity] = found["id"]
        else:
            created = db.table("stocks").insert({"isin": row["isin"], "name": row["stock_name"]}).execute().data
            stocks[identity] = created[0]["id"]
    records = []
    for row in rows:
        sch = schemes[row["scheme_code"]]
        identity = row["isin"] or f"name:{row['stock_name'].casefold()}"
        records.append({"scheme_id": sch["id"], "stock_id": stocks[identity], "disclosure_month": month, "quantity": row["quantity"], "market_value": row["market_value"], "portfolio_weight": row["portfolio_weight"], "source_url": source_url})
    # ignore_duplicates makes reruns idempotent and leaves any existing historical row untouched.
    for offset in range(0, len(records), 500):
        db.table("monthly_fund_holdings").upsert(records[offset:offset + 500], on_conflict="scheme_id,stock_id,disclosure_month", ignore_duplicates=True).execute()
    for amc_id in amc_ids:
        db.table("monthly_portfolio_disclosures").update({"status": "ingested"}).eq("amc_id", amc_id).eq("disclosure_month", month).execute()
    write_activity_events(db, rows, schemes, stocks, month)
    return len(records)


def write_activity_events(db, rows: list[dict], schemes: dict, stocks: dict[str, str], month: str) -> None:
    """Compare against the previous available snapshot; preserve quantity and weight separately."""
    by_code: dict[int, list[dict]] = defaultdict(list)
    for row in rows:
        by_code[row["scheme_code"]].append(row)
    for code, current_rows in by_code.items():
        scheme_id = schemes[code]["id"]
        previous_result = db.table("monthly_fund_holdings").select("stock_id,quantity,portfolio_weight,disclosure_month").eq("scheme_id", scheme_id).lt("disclosure_month", month).order("disclosure_month", desc=True).limit(20000).execute()
        previous_rows = previous_result.data or []
        if not previous_rows:
            continue
        previous_month = previous_rows[0]["disclosure_month"]
        previous = {r["stock_id"]: r for r in previous_rows if r["disclosure_month"] == previous_month}
        # Read persisted current snapshot so a rerun compares the immutable records actually stored.
        current_result = db.table("monthly_fund_holdings").select("stock_id,quantity,portfolio_weight").eq("scheme_id", scheme_id).eq("disclosure_month", month).limit(20000).execute()
        current = {r["stock_id"]: r for r in (current_result.data or [])}
        events = []
        for stock_id in previous.keys() | current.keys():
            old, new = previous.get(stock_id), current.get(stock_id)
            old_q = Decimal(str(old["quantity"])) if old and old.get("quantity") is not None else None
            new_q = Decimal(str(new["quantity"])) if new and new.get("quantity") is not None else None
            old_w = Decimal(str(old["portfolio_weight"])) if old and old.get("portfolio_weight") is not None else None
            new_w = Decimal(str(new["portfolio_weight"])) if new and new.get("portfolio_weight") is not None else None
            qty_delta = new_q - old_q if new_q is not None and old_q is not None else None
            weight_delta = new_w - old_w if new_w is not None and old_w is not None else None
            qty_pct = (qty_delta / old_q * 100) if qty_delta is not None and old_q not in (None, Decimal(0)) else None
            if old is None:
                kind, basis = "new_buy", "entry"
            elif new is None:
                kind, basis = "exit", "exit"
            elif qty_delta is not None and qty_delta != 0:
                kind = "increase" if qty_delta > 0 else "reduction"
                basis = "both" if weight_delta is not None else "quantity"
            elif weight_delta is not None and weight_delta != 0:
                kind, basis = "weight_change", "portfolio_weight"
            else:
                continue
            current_q = new_q or Decimal(0) if new is None else new_q
            current_w = new_w or Decimal(0) if new is None else new_w
            common = {"scheme_id": scheme_id, "stock_id": stock_id, "disclosure_month": month, "previous_quantity": float(old_q) if old_q is not None else None, "current_quantity": float(current_q) if current_q is not None else None, "previous_weight": float(old_w) if old_w is not None else None, "current_weight": float(current_w) if current_w is not None else None, "change_percentage": float(qty_pct) if qty_pct is not None else None, "quantity_change_percentage": float(qty_pct) if qty_pct is not None else None, "weight_change_percentage": float(weight_delta) if weight_delta is not None else None, "change_basis": basis, "corporate_action_adjusted": False}
            events.append({**common, "event_type": kind})
            # Thresholds are explicit and describe observation changes, not investor advice.
            significant = (weight_delta is not None and abs(weight_delta) >= Decimal("1.0")) or (qty_pct is not None and abs(qty_pct) >= Decimal("20"))
            if significant and kind not in ("new_buy", "exit"):
                events.append({**common, "event_type": "significant_change"})
        for offset in range(0, len(events), 500):
            db.table("fund_activity_events").upsert(events[offset:offset + 500], on_conflict="scheme_id,stock_id,event_type,disclosure_month", ignore_duplicates=True).execute()


def main() -> int:
    load_local_env()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_file", type=Path)
    parser.add_argument("--source-url", required=True, help="Official AMC disclosure page or file URL")
    args = parser.parse_args()
    db = None
    log_row = None
    try:
        url, key = os.getenv("SUPABASE_URL"), os.getenv("SUPABASE_SERVICE_ROLE_KEY")
        if not url or not key:
            raise ValueError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required")
        db = create_client(url, key)
        log_row = db.table("data_ingestion_logs").insert({"source": args.source_url, "job_name": "portfolio_disclosure_csv", "status": "running"}).execute().data[0]
        rows = read_rows(args.csv_file)
        count = ingest(rows, args.source_url)
        db.table("data_ingestion_logs").update({"status": "succeeded", "records_seen": len(rows), "records_written": count, "completed_at": datetime.now(timezone.utc).isoformat()}).eq("id", log_row["id"]).execute()
        log.info("Processed %d disclosure rows from %s", count, args.source_url)
        return 0
    except Exception as exc:
        # Avoid printing HTTP responses or environment data that could contain secrets.
        if db is not None and log_row is not None:
            try:
                db.table("data_ingestion_logs").update({"status": "failed", "error_message": str(exc).splitlines()[0][:500], "completed_at": datetime.now(timezone.utc).isoformat()}).eq("id", log_row["id"]).execute()
            except Exception:
                log.error("Could not update the disclosure ingestion log")
        log.error("Disclosure import failed: %s", str(exc).splitlines()[0][:300])
        return 1


if __name__ == "__main__":
    sys.exit(main())
