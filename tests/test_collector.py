import sys,tempfile,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from collector import *
from verify import verify

def row(code="0050",date="20261224",time="17:00:00",change="10",price="20.00",units="100",name="Fund"):
    return {"a":code,"b":name,"c":units,"d":change,"e":price,"f":"19.50","g":".25","h":"18","i":date,"j":time,"k":"1"}
def payload(*rs):return {"a1":[{"msgArray":list(rs),"rtCode":"0000"}]}

class TestCollector(unittest.TestCase):
    def test_price_and_formula(self):
        r=normalize(payload(row()),"20261224")[0]
        self.assertEqual(r["price_source_col"],"e")
        self.assertEqual(r["amount"],200)
        self.assertEqual(r["change_pct"],10)
    def test_missing_fields(self):
        r=normalize(payload(row(change="--"),row("0052")),"20261224")[1]
        self.assertIsNone(r["units_change"])
        self.assertIsNone(r["amount"])
    def test_pure_trade_date(self):
        p=payload(row(),row("0052",date="20261225"))
        self.assertEqual(len(rows_from_payload(partition_payload(p,"20261224"))),1)
        with self.assertRaises(ValueError):normalize(p,"20261224")
    def test_same_day_merge(self):
        old=payload(row(change="10"),row("0052",change="-20"))
        new=payload(row(time="18:00:00",change="--"),row("0056"))
        result=normalize(merge_raw(old,new),"20261224")
        self.assertEqual(len(result),3)
        self.assertEqual(next(r for r in result if r["etf_code"]=="0050")["amount"],200)
    def test_newer_complete(self):
        old=payload(row(time="17:00:00",change="10"))
        new=payload(row(time="19:00:00",change="20"))
        r=normalize(merge_raw(old,new),"20261224")[0]
        self.assertEqual(r["amount"],400)
    def test_date_conversion(self):
        self.assertEqual(date_ymd("115/12/24"),"20261224")
        with self.assertRaises(ValueError):date_ymd("20260231")
    def test_archive_verify(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);write_json(root/"taiex.json",{"dates":{"20261224":38040.02}})
            archive(root,payload(row(),row("0052",date="20261225")),"20261224")
            archive(root,payload(row("0056")),"20261224")
            verify(root)
            entries=read_json(root/"index.json")["dates"];self.assertEqual(entries[0]["rows"],2)
    def test_duplicate(self):
        p=payload(row(),row(time="17:01:00",change="20"))
        self.assertEqual(len(rows_from_payload(merge_raw(None,p))),1)

if __name__=="__main__":unittest.main()
