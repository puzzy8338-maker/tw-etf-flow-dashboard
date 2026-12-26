"""TWSE MIS snapshot collection; archive by verified actual trading date.
Raw ETF rows are never converted to zero for missing fields.
"""
from __future__ import annotations
import argparse
import collections
import datetime as dt
import hashlib
import json
import math
import re
import statistics
import time
from pathlib import Path
from zoneinfo import ZoneInfo

from urllib.request import Request, urlopen
from urllib.error import URLError

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "docs" / "data"
TZ = ZoneInfo("Asia/Taipei")
MIS = "https://mis.twse.com.tw/stock/data/all_etf.txt"
INDEX_URLS = (
    "https://www.twse.com.tw/rwd/zh/TAIEX/MI_5MINS_HIST?date={month}&response=json",
    "https://www.twse.com.tw/indicesReport/MI_5MINS_HIST?response=json&date={month}",
)
DEFAULT_INDEX_START = "20260306"
HEADERS = {"User-Agent": "Mozilla/5.0", "Accept": "application/json,text/plain,*/*"}
VERSION = "1.0.0-pages.1"

def now():
    return dt.datetime.now(TZ)

def date_ymd(value):
    s = str(value or "").strip()
    if re.fullmatch(r"\d{8}", s):
        return dt.datetime.strptime(s, "%Y%m%d").strftime("%Y%m%d")
    parts = re.split(r"[-/.]", s)
    if len(parts) == 3:
        y,m,d = map(int,parts)
        if y < 1911:
            y += 1911
        return dt.date(y,m,d).strftime("%Y%m%d")
    raise ValueError(f"Invalid date: {value!r}")

def number(v):
    if v is None or isinstance(v,bool):
        return None
    try:
        n = float(str(v).replace(",","").replace("%","").strip())
        return n if math.isfinite(n) else None
    except (ValueError, TypeError):
        return None

def read_json(path, default=None):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8-sig"))

def write_json(path, value):
    path.parent.mkdir(parents=True,exist_ok=True)
    content = json.dumps(value,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n"
    if path.exists() and path.read_text(encoding="utf-8")==content:
        return False
    tmp = path.with_suffix(path.suffix+".tmp")
    tmp.write_text(content,encoding="utf-8")
    tmp.replace(path)
    return True

def http_json(url, referer, retries=2):
    last = None
    for attempt in range(retries):
        try:
            request=Request(url,headers={**HEADERS,"Referer":referer,"Cache-Control":"no-cache"})
            with urlopen(request,timeout=25) as response:
                return json.load(response)
        except (URLError,OSError,ValueError) as e:
            last=e
            if attempt + 1 < retries:
                time.sleep(2)
    raise RuntimeError(f"{url}: {last}")

def rows_from_payload(payload):
    if not isinstance(payload,dict) or not isinstance(payload.get("a1"),list):
        raise ValueError("TWSE MIS response does not contain a1 blocks")
    rows=[r for block in payload["a1"] if isinstance(block,dict) for r in (block.get("msgArray") or []) if isinstance(r,dict) and str(r.get("a","")).strip()]
    if not rows:
        raise ValueError("TWSE MIS response has no ETF rows")
    return rows

def fetch_mis():
    try:
        data=http_json(MIS,"https://mis.twse.com.tw/stock/etf_nav.jsp?ex=tse")
        rows_from_payload(data)
        return data,"http"
    except Exception as first:
        # Same source, browser fallback (no credentials).
        try:
            from playwright.sync_api import sync_playwright
            with sync_playwright() as p:
                browser=p.chromium.launch(headless=True,args=["--no-sandbox"])
                page=browser.new_page(locale="zh-TW",extra_http_headers={"Referer":"https://mis.twse.com.tw/stock/etf_nav.jsp?ex=tse"})
                response=page.goto(MIS,wait_until="domcontentloaded",timeout=60000)
                if response is None or not response.ok:
                    raise RuntimeError(f"Browser HTTP {response.status if response else 'no response'}")
                try:
                    data=response.json()
                except Exception:
                    data=json.loads(page.locator("body").inner_text())
                browser.close()
            rows_from_payload(data)
            return data,"playwright"
        except Exception as fallback:
            raise RuntimeError(f"MIS HTTP failed: {first}; browser fallback failed: {fallback}") from fallback

def pick_price(rows):
    """Preserve original Colab field-selection scoring (excluding a,b,c,d,i,j).
    Missing values stay null; original filled them with zero.
    """
    excluded={"a","b","c","d","i","j"}
    cols=list(dict.fromkeys(k for r in rows for k in r if k not in excluded))
    score=-999
    best=""
    for col in cols:
        valid=[n for r in rows if (n:=number(r.get(col))) is not None and 0<n<10000]
        ratio=len(valid)/len(rows) if rows else 0
        if ratio<0.20:
            continue
        median=statistics.median(valid)
        value=ratio+(3 if 5<=median<=500 else 1 if 1<=median<5 else .5 if 500<median<=10000 else 0)+{"e":1,"f":.6,"g":.3}.get(col,0)
        if value>score:
            score,best=value,col
    # Fail closed on an ambiguous non-price field; g is premium %, k is category.
    return best if best in ("e","f","h") else ""

def raw_row_date(row):
    try:
        return date_ymd(row.get("i"))
    except (ValueError, TypeError):
        return None

def valid_time(row):
    s=str(row.get("j") or "")
    return s if re.fullmatch(r"\d{2}:\d{2}:\d{2}",s) else ""

def quality(row,price_col):
    u=number(row.get("c")); change=number(row.get("d")); price=number(row.get(price_col)) if price_col else None
    return int(u is not None and u>=0)+int(change is not None)+int(price is not None and price>0)

def partition_payload(payload,date):
    # Retain original raw rows and block metadata, excluding rows of other dates.
    blocks=[]
    for block in payload.get("a1",[]):
        if not isinstance(block,dict): continue
        rows=[r for r in (block.get("msgArray") or []) if isinstance(r,dict) and str(r.get("a","")).strip() and raw_row_date(r)==date]
        if rows:
            blocks.append({**block,"msgArray":rows})
    return {**payload,"a1":blocks}

def merge_raw(old,new):
    """Same date only: keep one row per ETF; prefer complete, then newer source time."""
    oldrows=rows_from_payload(old) if old else []
    newrows=rows_from_payload(new)
    price_col=pick_price(newrows+oldrows)
    selected={}
    for r in [*oldrows,*newrows]:
        k=str(r["a"]).strip()
        prev=selected.get(k)
        if prev is None or (quality(r,price_col),valid_time(r)) >= (quality(prev,price_col),valid_time(prev)):
            selected[k]=r
    # Keep the original source metadata on each block and exact original row data.
    result=[]
    remaining=set(selected)
    for payload in (new,old or {}):
        for block in payload.get("a1",[]):
            if not isinstance(block,dict): continue
            out=[]
            for r in block.get("msgArray",[]):
                k=str(r.get("a","")).strip()
                if k in remaining and selected[k]==r:
                    out.append(r); remaining.remove(k)
            if out: result.append({**block,"msgArray":out})
    return {"a1":result}

def normalize(payload,date):
    raw=rows_from_payload(payload)
    if any(raw_row_date(r)!=date for r in raw):
        raise ValueError("Mixed date in archive")
    pc=pick_price(raw)
    result=[]
    for r in raw:
        u=number(r.get("c")); change=number(r.get("d")); price=number(r.get(pc)) if pc else None
        u=round(u) if u is not None and u>=0 else None
        change=round(change) if change is not None else None
        price=round(price,4) if price is not None and price>0 else None
        result.append({"etf_code":str(r.get("a","")).strip(),"etf_name":str(r.get("b","")).strip(),"price":price,"units_outstanding":u,"units_change":change,
            "change_pct":change/u*100 if u and change is not None else None,
            "amount":change*price if change is not None and price is not None else None,
            "data_date":date,"data_time":valid_time(r),"price_source_col":pc})
    return sorted(result,key=lambda r:(r["amount"] is None,-(r["amount"] or 0),r["etf_code"]))

def months(start,end):
    y,m=int(start[:4]),int(start[4:6])
    while f"{y:04d}{m:02d}01"<=end:
        yield f"{y:04d}{m:02d}01"
        y,m=(y+1,1) if m==12 else (y,m+1)

def fetch_index_month(month):
    last=None
    for template in INDEX_URLS:
        try:
            payload=http_json(template.format(month=month),"https://www.twse.com.tw/",retries=1)
            fields=payload.get("fields",[])
            d_idx=next((i for i,v in enumerate(fields) if "日期" in str(v)),0)
            c_idx=next((i for i,v in enumerate(fields) if "收盤" in str(v)),4)
            result={}
            for row in payload.get("data",[]):
                try:
                    day=date_ymd(row[d_idx]); close=number(row[c_idx])
                    if day.startswith(month[:6]) and close and close>0 and day<=now().strftime("%Y%m%d"):
                        result[day]=close
                except (ValueError,IndexError,TypeError):
                    continue
            if result:
                return result
            last=RuntimeError(payload.get("stat","empty index response"))
        except Exception as e:
            last=e
    raise RuntimeError(f"TAIEX {month}: {last}")

def refresh_index(data_dir,start=None, *, force=False):
    old=read_json(data_dir/"taiex.json",{"dates":{},"months":[]})
    index=dict(old.get("dates",{}))
    known=set(old.get("months",[]))
    raw_files=list((data_dir/"raw").glob("all_etf_raw_*.json"))
    oldest=min([start or DEFAULT_INDEX_START]+[p.stem[-8:] for p in raw_files])
    today=now().strftime("%Y%m%d")
    ms=list(months(oldest,today)); errors=[]
    for m in ms:
        if force or m in ms[-2:] or m not in known:
            try:
                index.update(fetch_index_month(m)); known.add(m)
            except Exception as e:
                errors.append(str(e))
            time.sleep(.30)
    write_json(data_dir/"taiex.json",{"source":"TWSE MI_5MINS_HIST","dates":dict(sorted(index.items())),"months":sorted(known)})
    return index,errors

def archive(data_dir,payload,date,metadata=None):
    raw_path=data_dir/"raw"/f"all_etf_raw_{date}.json"
    new=partition_payload(payload,date)
    selected=rows_from_payload(new)
    old=read_json(raw_path)
    merged=merge_raw(old,new)
    normalized=normalize(merged,date)
    write_json(raw_path,merged)
    daily_path=data_dir/"daily"/f"{date}.json"
    write_json(daily_path,normalized)
    old_manifest=read_json(data_dir/"index.json",{"dates":[]})
    prev=next((d for d in old_manifest.get("dates",[]) if d["date"]==date),{})
    meta={**prev,**(metadata or {})}
    manifest={**meta,"date":date,"file":f"daily/{date}.json","raw_file":f"raw/{raw_path.name}","rows":len(normalized),"valid_amount_rows":sum(r["amount"] is not None for r in normalized),"price_source_col":normalized[0]["price_source_col"],"sha256":hashlib.sha256(daily_path.read_bytes()).hexdigest()}
    entries={r["date"]:r for r in old_manifest.get("dates",[])}
    entries[date]=manifest
    write_json(data_dir/"index.json",{"version":VERSION,"dates":sorted(entries.values(),key=lambda r:r["date"])})
    return {**manifest,"incoming_rows":len(selected),"retained_rows":max(0,len(normalized)-len(selected))}

def collect(data_dir=DATA,payload=None,start=DEFAULT_INDEX_START):
    started=now().isoformat(timespec="seconds")
    errors=[]
    result={"started_at_taipei":started,"status":"error","fetched":{},"archived":[],"errors":errors}
    data_dir.mkdir(parents=True,exist_ok=True)
    try:
        index,index_errors=refresh_index(data_dir,start=start)
        errors.extend(index_errors)
        source="local verified response" if payload is not None else None
        if payload is None:
            payload,source=fetch_mis()
        rows=rows_from_payload(payload)
        counts=collections.Counter(raw_row_date(r) or "unknown" for r in rows)
        previous=read_json(data_dir/"index.json",{"dates":[]}).get("dates",[])
        prior_max=max((d.get("rows",0) for d in previous[-5:]),default=0)
        if len(rows)<max(100,prior_max*0.5):
            raise RuntimeError(f"Suspiciously small live response: {len(rows)} rows; existing archive retained")
        today=now().strftime("%Y%m%d")
        verified=[d for d in counts if d in index and d<=today]
        result["fetched"]={"source":source,"total_rows":len(rows),"source_dates":dict(counts)}
        if not index or not verified:
            raise RuntimeError("MIS 日期無法與 TWSE 加權指數交易日核對；保留既有資料")
        # Only the latest verified market session. Never backfill older days from
        # a live mixed snapshot; never overwrite trading-day records with holiday rows.
        target=max(verified)
        expected=max(d for d in index if d<=today)
        if target!=expected:
            errors.append(f"MIS latest verified date {target} is older than latest TWSE trading date {expected}")
        other={d:n for d,n in counts.items() if d!=target}
        if prior_max and counts[target]<prior_max*0.9:
            errors.append(f"Target-date coverage {counts[target]} vs recent {prior_max} rows; partial")
        if other:
            errors.append(f"MIS mixed dates; excluded from target {target}: {other}")
        current=archive(data_dir,payload,target,{"source":"TWSE MIS","fetched_at_taipei":now().isoformat(timespec="seconds"),"source_total_rows":len(rows),"excluded_source_dates":other})
        result["archived"]=[current]
        if current["valid_amount_rows"]<current["rows"]:
            errors.append(f"Missing amount fields: {current['rows']-current['valid_amount_rows']} ETFs")
        result["status"]="partial" if errors else "ok"
    except Exception as e:
        errors.append(str(e))
    finally:
        result["completed_at_taipei"]=now().isoformat(timespec="seconds")
        write_json(data_dir/"last-run.json",result)
    return result

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--data-dir",type=Path,default=DATA)
    p.add_argument("--payload",type=Path,help="Use a locally captured real MIS payload instead of fetching it")
    p.add_argument("--start",default=DEFAULT_INDEX_START)
    args=p.parse_args()
    result=collect(args.data_dir,read_json(args.payload) if args.payload else None,date_ymd(args.start))
    print(json.dumps(result,ensure_ascii=False,indent=2))
    return 1 if result["status"]=="error" else 0
if __name__=="__main__":
    raise SystemExit(main())
