"""Verify manifest, actual dates, row counts, hashes and index coverage before publishing."""
from __future__ import annotations
import argparse, hashlib, json
from pathlib import Path
from collector import DATA, read_json, rows_from_payload, raw_row_date

def verify(root=DATA):
    manifest=read_json(root/"index.json",{"dates":[]})
    market=read_json(root/"taiex.json",{"dates":{}}).get("dates",{})
    dates=manifest.get("dates",[])
    assert len({r["date"] for r in dates})==len(dates),"duplicate archive dates"
    for entry in dates:
        d=entry["date"]
        p=root/entry["file"]
        assert p.exists(),f"missing normalized data {p}"
        assert hashlib.sha256(p.read_bytes()).hexdigest()==entry["sha256"],f"hash mismatch {p}"
        rows=read_json(p)
        assert d in market,f"{d} not a verified TWSE session"
        assert len(rows)==entry["rows"],f"row count mismatch {d}"
        assert len({r["etf_code"] for r in rows})==len(rows),f"duplicate ETF code {d}"
        assert all(r["data_date"]==d for r in rows),f"mixed normalized dates {d}"
        raw=rows_from_payload(read_json(root/entry["raw_file"]))
        assert len(raw)==len(rows),f"raw row count mismatch {d}"
        assert all(raw_row_date(r)==d for r in raw),f"mixed raw dates {d}"
        assert sum(r["amount"] is not None for r in rows)==entry["valid_amount_rows"]
        for r in rows:
            if r["amount"] is not None:
                assert r["amount"]==r["units_change"]*r["price"],f"amount mismatch {d} {r['etf_code']}"
    print(f"Archive verified: {len(dates)} snapshot date(s), {len(market)} TAIEX sessions")
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--data-dir",type=Path,default=DATA);verify(p.parse_args().data_dir)
