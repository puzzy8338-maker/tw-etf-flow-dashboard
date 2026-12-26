/* Pure calculations ported from the user's Colab project; null != zero. */
(function(g){
"use strict";
const GROUPS={
 index:{label:"指數型ETF動能",long:"0050 0052 006208 009816 00631L 00675L 00663L 00685L 00922 00888".split(" "),inverse:["00632R","00664R"]},
 income:{label:"收益型ETF動能",long:"00881 00878 00929 00891 00406A 00918 00919 00935 009802 00961 00962 00896 0056 00930 00400A 00984A 00999A 00408A 00401A 00940".split(" "),inverse:[]},
 growth:{label:"台股主動成長型ETF動能",long:"00981A 00403A 00985A 00991A 00405A 00982A 00992A 00407A 00980A 00993A 00994A 00995A 00996A 00404A 00987A 00410A".split(" "),inverse:[]}
};
const valid=x=>typeof x==="number"&&Number.isFinite(x);
const sum=a=>a.reduce((n,x)=>n+(valid(x)?x:0),0);
const compareSort=(a,b)=>(a.amount==null)-(b.amount==null)||(b.amount??0)-(a.amount??0)||(b.change_pct??0)-(a.change_pct??0)||a.etf_code.localeCompare(b.etf_code);
function resolve(rows,query){
  const q=query.trim().toUpperCase();if(!q)throw Error("請輸入 ETF 代碼或名稱");
  let found=rows.filter(r=>r.etf_code.toUpperCase()===q);
  if(!found.length)found=rows.filter(r=>r.etf_name.toUpperCase()===q);
  if(!found.length)found=rows.filter(r=>r.etf_code.toUpperCase().includes(q)||r.etf_name.toUpperCase().includes(q));
  if(found.length!==1)throw Error(found.length?"符合多檔 ETF，請輸入完整代碼："+found.slice(0,8).map(r=>r.etf_code+" "+r.etf_name).join("、"):"找不到 ETF："+query);
  return found[0];
}
function summary(rows){
 const good=rows.filter(r=>valid(r.amount)),pos=good.filter(r=>r.amount>0),neg=good.filter(r=>r.amount<0),p=sum(pos.map(r=>r.amount)),n=sum(neg.map(r=>r.amount));
 return [{item:"positive_amount_total",etf_count:pos.length,total_amount:p,note:"amount > 0 ETF 加總"},
 {item:"negative_amount_total",etf_count:neg.length,total_amount:n,note:"amount < 0 ETF 加總"},
 {item:"net_amount",etf_count:good.length,total_amount:good.length?p+n:null,note:"正金額 + 負金額"},
 {item:"positive_vs_negative_abs_compare",etf_count:null,total_amount:good.length?p+n:null,note:"abs(正金額) - abs(負金額)"},
 {item:"missing_amount",etf_count:rows.length-good.length,total_amount:null,note:"缺值不計入"}];
}
function compare(base,today){
 const a=new Map(base.map(r=>[r.etf_code,r])),b=new Map(today.map(r=>[r.etf_code,r]));
 return [...new Set([...a.keys(),...b.keys()])].map(code=>{
  const x=a.get(code),y=b.get(code),u=x?.units_outstanding,v=y?.units_outstanding,p=y?.price;
  const diff=valid(u)&&valid(v)?v-u:null;
  return {etf_code:code,etf_name:y?.etf_name??x?.etf_name,price_today:p??null,
  units_outstanding_base:u??null,units_outstanding_today:v??null,units_outstanding_diff:diff,
  units_change_base:x?.units_change??null,units_change_today:y?.units_change??null,
  change_pct:valid(diff)&&v!==0?diff/v*100:null,amount:valid(diff)&&valid(p)?diff*p:null,
  data_date_base:x?.data_date??null,data_date_today:y?.data_date??null,
  comparison_status:!x?"缺比較日資料":!y?"缺今日資料":diff==null||!valid(p)?"欄位缺值":"可比較"};
 }).sort(compareSort);
}
function flow(taiex,snapshots,start,end,long,inverse,single){
 const codes=new Set([...long,...inverse]),inverseSet=new Set(inverse);
 const tradingDates=Object.keys(taiex).filter(d=>d>=start&&d<=end).sort();
 let cum=0,cumHas=false,daily=[],detail=[];
 for(const date of tradingDates){
  const source=snapshots[date],selected=(source??[]).filter(r=>codes.has(r.etf_code)),usable=selected.filter(r=>valid(r.amount));
  const present=new Set(usable.map(r=>r.etf_code)),missing=[...codes].filter(c=>!present.has(c));
  const longAmount=usable.length?sum(usable.filter(r=>!inverseSet.has(r.etf_code)).map(r=>r.amount)):null;
  const inverseAmount=usable.length?sum(usable.filter(r=>inverseSet.has(r.etf_code)).map(r=>r.amount)):null;
  const net=usable.length?longAmount-inverseAmount:null;
  const positive=usable.length?sum(usable.filter(r=>r.amount>0).map(r=>r.amount)):null;
  const negative=usable.length?-sum(usable.filter(r=>r.amount<0).map(r=>r.amount)):null;
  if(valid(net)){cum+=net;cumHas=true}
  const factor=x=>valid(x)?x/100000000:null;
  const point={date,date_str:date,taiex_close:taiex[date],long_amount:longAmount,inverse_amount:inverseAmount,net_amount:net,
   positive_amount:positive,negative_abs_amount:negative,positive_vs_negative_abs_compare:usable.length?positive-negative:null,
   has_etf_json:!!source,valid_etf_count:usable.length,expected_etf_count:codes.size,missing_etfs:missing.join(", "),
   data_status:!source?"缺快照":!usable.length?"無可用 ETF":missing.length?"部分":"完整",
   cum_net_amount:cumHas?cum:null,net_amount_億:factor(net),cum_net_amount_億:cumHas?cum/100000000:null,
   positive_vs_negative_abs_compare_億:usable.length?(positive-negative)/100000000:null};
  if(single)point.etf_price=selected.find(r=>r.etf_code===single)?.price??null;
  daily.push(point);
  detail.push(...selected.map(r=>({date,date_str:date,group:inverseSet.has(r.etf_code)?"inverse":"long",...r})));
 }
 return {daily,detail,summary:[
  {item:"LONG_ETFS",value:long.join(", ")},{item:"INVERSE_ETFS",value:inverse.join(", ")||"無"},
  {item:"net_amount_formula",value:"sum(long amount) - sum(inverse amount)"},
  {item:"period_net_amount_available_only",value:daily.some(r=>valid(r.net_amount))?cum:null},
  {item:"period_net_amount_億_available_only",value:daily.some(r=>valid(r.net_amount))?cum/1e8:null},
  {item:"period_positive_vs_negative_abs_compare_available_only",value:daily.some(r=>valid(r.positive_vs_negative_abs_compare))?sum(daily.map(r=>r.positive_vs_negative_abs_compare)):null},
  {item:"trading_days",value:daily.length},{item:"etf_json_days",value:daily.filter(r=>r.has_etf_json).length},
  {item:"missing_etf_json_days",value:daily.filter(r=>!r.has_etf_json).length},{item:"partial_days",value:daily.filter(r=>r.data_status==="部分").length},
  {item:"missing_policy",value:"null; cumulative carries forward only"}]};
}
function rank(snapshots,start,end,limit=10){
 let all=new Map(),detail=[],availableDates=[];
 for(const date of Object.keys(snapshots).filter(d=>d>=start&&d<=end).sort()){
  const rows=snapshots[date]; if(!rows)continue; availableDates.push(date);
  for(const r of rows){
   if(!valid(r.amount))continue;
   let x=all.get(r.etf_code)||{etf_code:r.etf_code,etf_name:r.etf_name,subscription_amount:0,redemption_amount:0,subscription_days:0,redemption_days:0,observed_days:0,net_amount:0};
   x.etf_name=r.etf_name;x.observed_days++;
   const p=Math.max(0,r.amount),n=Math.max(0,-r.amount);
   x.subscription_amount+=p;x.redemption_amount+=n;x.subscription_days+=+(p>0);x.redemption_days+=+(n>0);x.net_amount+=r.amount;
   all.set(r.etf_code,x);detail.push({snapshot_date:date,etf_code:r.etf_code,etf_name:r.etf_name,amount:r.amount,subscription_amount:p,redemption_amount:n,subscription_day:+(p>0),redemption_day:+(n>0)});
  }
 }
 const summary=[...all.values()].map(x=>({...x,net_inflow_amount:Math.max(0,x.net_amount),net_outflow_amount:Math.max(0,-x.net_amount),subscription_amount_億:x.subscription_amount/1e8,redemption_amount_億:x.redemption_amount/1e8,net_amount_億:x.net_amount/1e8,net_inflow_amount_億:Math.max(0,x.net_amount)/1e8,net_outflow_amount_億:Math.max(0,-x.net_amount)/1e8}));
 const topIn=summary.filter(x=>x.net_amount>0).sort((a,b)=>b.net_amount-a.net_amount||b.subscription_amount-a.subscription_amount||a.etf_code.localeCompare(b.etf_code)).slice(0,limit).map((x,i)=>({rank:i+1,...x}));
 const topOut=summary.filter(x=>x.net_amount<0).sort((a,b)=>a.net_amount-b.net_amount||b.redemption_amount-a.redemption_amount||a.etf_code.localeCompare(b.etf_code)).slice(0,limit).map((x,i)=>({rank:i+1,...x}));
 return {topIn,topOut,summary,detail,availableDates};
}
g.TWETF={GROUPS,valid,sum,summary,compare,flow,rank,resolve,compareSort};
})(globalThis);
