"""Import downloaded original all_etf_raw_YYYYMMDD.json files or ZIP (no Drive token)."""
from pathlib import Path
import argparse, json, re, zipfile
from collector import DATA, archive, refresh_index, rows_from_payload, raw_row_date, read_json

def source_files(src):
    if src.is_dir():
        yield from ((p.name, p.read_bytes()) for p in sorted(src.rglob("all_etf_raw_*.json")))
    elif src.suffix.lower()==".zip":
        with zipfile.ZipFile(src) as z:
            for item in z.infolist():
                if not item.is_dir() and re.fullmatch(r"all_etf_raw_\d{8}\.json",Path(item.filename).name):
                    if item.file_size>20_000_000: raise ValueError(f"Unexpected file size: {item.filename}")
                    yield Path(item.filename).name,z.read(item)
    else:
        yield src.name,src.read_bytes()

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("source",type=Path)
    parser.add_argument("--data-dir",type=Path,default=DATA)
    args=parser.parse_args()
    files=[(n,raw) for n,raw in source_files(args.source) if re.fullmatch(r"all_etf_raw_\d{8}\.json",n)]
    if not files: raise SystemExit("No all_etf_raw_YYYYMMDD.json files found")
    index,errors=refresh_index(args.data_dir,min(n[-13:-5] for n,_ in files))
    accepted=0; failures=[]
    for n,raw in files:
        date=n[-13:-5]
        try:
            data=json.loads(raw.decode("utf-8-sig")); rows=rows_from_payload(data)
            if date not in index: raise ValueError("Filename date has no verified TAIEX trading session")
            actual=[x for x in rows if raw_row_date(x)==date]
            if not actual: raise ValueError("No source rows matching filename date")
            from collections import Counter
            other=dict(Counter(raw_row_date(r) or "unknown" for r in rows if raw_row_date(r)!=date))
            archive(args.data_dir,data,date,{"source":"Imported TWSE MIS snapshot","source_total_rows":len(rows),"excluded_source_dates":other})
            accepted+=1
        except Exception as e:
            failures.append(f"{n}: {e}")
    print(json.dumps({"imported":accepted,"rejected":failures,"index_warnings":errors},ensure_ascii=False,indent=2))
    if failures or errors: return 1
    return 0
if __name__=="__main__":
    raise SystemExit(main())
