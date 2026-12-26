"use strict";
const C=TWETF,$=id=>document.getElementById(id),fmt=new Intl.NumberFormat("zh-TW",{maximumFractionDigits:2}),num0=new Intl.NumberFormat("zh-TW",{maximumFractionDigits:0}),N=100000000;
let manifest=[],market={},lastRun={},tab="index",cache=new Map(),exports=null,views={},sequence=0;
const desc={
 index:["指數型ETF動能","加權指數 + 指數型 ETF 申購贖回資金差分析"],
 income:["收益型ETF動能","加權指數 + 收益型 ETF 申購贖回資金差分析"],
 growth:["台股主動成長型ETF動能","加權指數 + 台股主動成長型 ETF 申購贖回資金差分析"],
 single:["個別ETF動能","加權指數 + 個別 ETF 價格 + 申購贖回資金差分析"],
 rank:["期間 ETF 淨流入 / 淨流出 Top 10","所有 ETF，依期間申購總額減去贖回總額排名"],
 daily:["每日 ETF 報告","指定資料日的流通在外單位數、日變化及資金量"],
 compare:["比較報告產生器","兩個快照日期的流通單位數差異 × 今日價格/NAV"]
};
const labels={date:"日期",date_str:"日期",etf_code:"ETF 代碼",etf_name:"名稱",price:"價格/NAV",price_today:"今日價格/NAV",price_source_col:"價格來源欄",units_outstanding:"流通單位數",units_change:"日變化單位數",change_pct:"變化 (%)",amount:"資金量（元）",data_date:"資料日",data_time:"資料時間",units_outstanding_base:"比較日流通單位",units_outstanding_today:"今日流通單位",units_outstanding_diff:"流通單位差",units_change_base:"比較日變化單位",units_change_today:"今日變化單位",data_date_base:"比較日",data_date_today:"今日",comparison_status:"資料狀態",taiex_close:"加權指數",long_amount:"多方金額",inverse_amount:"反向金額",net_amount_億:"單日資金差 (億)",positive_vs_negative_abs_compare_億:"申購 - 贖回 (億)",cum_net_amount_億:"累積資金差 (億)",etf_price:"ETF 價格",data_status:"完整度",valid_etf_count:"有效 ETF 數",expected_etf_count:"設定 ETF 數",missing_etfs:"缺少/未上市 ETF",has_etf_json:"快照",rank:"排名",net_inflow_amount_億:"淨流入 (億)",net_outflow_amount_億:"淨流出 (億)",net_amount_億:"淨額 (億)",subscription_amount_億:"申購 (億)",redemption_amount_億:"贖回 (億)",subscription_days:"申購天數",redemption_days:"贖回天數",observed_days:"有效天數",group:"群組"};
const dailyCols=["etf_code","etf_name","price","units_outstanding","units_change","change_pct","amount","data_date","data_time","price_source_col"];
const compareCols=["etf_code","etf_name","price_today","units_outstanding_base","units_outstanding_today","units_outstanding_diff","change_pct","amount","comparison_status","data_date_base","data_date_today"];
const negPos=/^(amount|change_pct|units_change|units_outstanding_diff|net_amount|net_amount_億|cum_net_amount_億|positive_vs_negative_abs_compare_億|net_outflow_amount_億|net_inflow_amount_億)$/;
const dateFormat=d=>d?String(d).replace(/^(\d{4})(\d{2})(\d{2})$/,"$1-$2-$3"):"—";
const dateValue=d=>String(d||"").replaceAll("-","");
function el(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e}
function sign(e,value,reverse=false){if(C.valid(value)&&value!==0)e.classList.add((reverse?-value:value)>0?"pos":"neg");return e}
function amountB(v){return C.valid(v)?fmt.format(v/N):"—"}
function display(v){if(v==null||v==="")return "—";if(typeof v==="boolean")return v?"有":"無";return typeof v==="number"?fmt.format(v):String(v)}
function todayTaipei(){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());return ["year","month","day"].map(k=>parts.find(p=>p.type===k).value).join("")}
async function get(path){const response=await fetch(path,{cache:"no-cache"});if(!response.ok)throw Error("無法載入 "+path+"（HTTP "+response.status+"）");return response.json()}
async function getDay(date){const m=manifest.find(r=>r.date===date);if(!m)throw Error("找不到資料日 "+dateFormat(date));if(!cache.has(date)){cache.set(date,get("data/"+m.file+"?v="+encodeURIComponent(m.sha256||"")).catch(e=>{cache.delete(date);throw e}));}return cache.get(date)}
async function getRange(start,end){
 const days=manifest.filter(r=>r.date>=start&&r.date<=end).map(r=>r.date),out={},errors=[];
 let i=0;await Promise.all(Array.from({length:Math.min(8,days.length)},async()=>{while(i<days.length){const d=days[i++];try{out[d]=await getDay(d)}catch(e){errors.push(d+": "+e.message)}}}));
 return {snapshots:out,errors};
}
function setNotice(t,kind=""){const n=$("notice");n.className="notice "+kind;n.textContent=t}
function setExports(name,sheets){exports={name,sheets};$("export").disabled=false}
function clearAnalysis(){document.querySelectorAll("#analysis .js-plotly-plot").forEach(e=>{if(window.Plotly)Plotly.purge(e)});$("analysis").replaceChildren()}
function field(parent,label,id,type,value,options){
 const f=el("div",null,"field"),l=el("label",label);l.htmlFor=id;f.append(l);
 let input=el(type==="select"?"select":"input");input.id=id;input.name=id;
 if(type==="select"){for(const option of options){let o=el("option",option.label??option.value);o.value=option.value;input.append(o)}}
 else{input.type=type;if(type==="search")input.placeholder=label}
 input.value=value??"";f.append(input);parent.append(f);return input;
}
function dateField(parent,label,id,date){const e=field(parent,label,id,"date",dateFormat(date));e.required=true;return e}
function latestDate(){return manifest.at(-1)?.date??todayTaipei()}
function dateOptions(){return manifest.slice().reverse().map(m=>({value:m.date,label:dateFormat(m.date)+" · "+m.rows+" 筆"}))}
function saveControls(){if(!$("controls").children.length)return;views[tab]=Object.fromEntries([...$("controls").querySelectorAll("input,select")].map(e=>[e.id,e.type==="checkbox"?e.checked:e.value]))}
function setupControls(){
 const form=$("controls");form.replaceChildren();const v=views[tab]??{},latest=latestDate(),now=todayTaipei(),opts=dateOptions();
 $("title").textContent=desc[tab][0];$("subtitle").textContent=desc[tab][1];
 if(["index","income","growth","single","rank"].includes(tab)){
  if(tab==="single"){const input=field(form,"ETF 代碼或名稱","keyword","search",v.keyword??"00981A");input.required=true;input.setAttribute("list","etfSuggestions");const list=el("datalist");list.id="etfSuggestions";form.append(list);getDay(latest).then(rows=>{if(!document.contains(list))return;for(const r of rows){let o=el("option");o.value=r.etf_code;o.label=r.etf_name;list.append(o)}}).catch(()=>{});}
  dateField(form,"開始日期","start",v.start?dateValue(v.start):tab==="rank"?now.slice(0,6)+"01":"20260306");
  dateField(form,"結束日期","end",v.end?dateValue(v.end):now);
  if(tab!=="rank"){const label=el("label",null,"check"),ck=el("input");ck.type="checkbox";ck.id="clip";ck.checked=v.clip??true;label.append(ck,document.createTextNode("自動裁切至快照區間"));form.append(label)}
 }else if(tab==="daily"){
  field(form,"ETF 資料日","day","select",v.day??latest,opts);
  field(form,"選擇 ETF（選填）","codes","search",v.codes??"").placeholder="代碼，以空格或逗號分隔";
 }else{
  field(form,"比較日期","base","select",v.base??manifest.at(-2)?.date??latest,opts);
  field(form,"今日日期","day","select",v.day??latest,opts);
  field(form,"選擇 ETF（選填）","codes","search",v.codes??"").placeholder="代碼，以空格或逗號分隔";
 }
 const run=el("button",["daily","compare"].includes(tab)?"產生報告":"產生圖表","primary");run.type="submit";run.id="run";form.append(run);
}
function mini(title,value,small,signValue=null){const m=el("article",null,"mini");m.append(el("div",title,"label"));m.append(sign(el("strong",value),signValue));if(small)m.append(el("div",small,"footnote"));return m}
function table(container,title,rows,cols){
 container.append(el("h3",title,"table-title"));
 if(!rows.length){container.append(el("div","沒有符合條件的資料","empty"));return}
 const toolbar=el("div",null,"table-toolbar"),search=el("input");search.type="search";search.placeholder="搜尋代碼或文字";
 const paging=el("div"),prev=el("button","‹"),next=el("button","›"),counter=el("span");prev.type=next.type="button";paging.append(prev,counter,next);toolbar.append(search,paging);container.append(toolbar);
 const wrap=el("div",null,"table-wrap"),t=el("table"),head=el("thead"),hr=el("tr"),body=el("tbody");let page=0,key="",dir=-1;const per=60;
 for(const k of cols){const th=el("th",labels[k]||k);th.tabIndex=0;th.title="點擊排序";const sort=()=>{dir=key===k?-dir:-1;key=k;page=0;render();};th.onclick=sort;th.onkeydown=e=>{if(e.key==="Enter")sort()};hr.append(th)}head.append(hr);t.append(head,body);wrap.append(t);container.append(wrap);
 function render(){
  const q=search.value.trim().toLowerCase();let list=q?rows.filter(r=>cols.some(k=>String(r[k]??"").toLowerCase().includes(q))):rows.slice();
  if(key)list.sort((a,b)=>{const x=a[key],y=b[key];if(x==null)return y==null?0:1;if(y==null)return -1;return (typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y)))*dir});
  const pages=Math.max(1,Math.ceil(list.length/per));page=Math.min(page,pages-1);counter.textContent=" "+(page+1)+" / "+pages+" · "+num0.format(list.length)+" 筆 ";prev.disabled=page===0;next.disabled=page===pages-1;body.replaceChildren();
  for(const row of list.slice(page*per,(page+1)*per)){const tr=el("tr");for(const k of cols){const value=row[k],td=el("td",display(value));if(value==null)td.classList.add("muted");if(negPos.test(k))sign(td,value,k==="net_outflow_amount_億");tr.append(td)}tr.tabIndex=0;body.append(tr)}
 }search.addEventListener("input",()=>{page=0;render()});prev.onclick=()=>{page--;render()};next.onclick=()=>{page++;render()};render();
}
function chartConfig(){return {responsive:true,displaylogo:false,scrollZoom:true,modeBarButtonsToRemove:["lasso2d","select2d"],toImageButtonOptions:{format:"png",filename:"tw_etf_flow",scale:2}}}
function plotFlow(div,rows,single){
 if(!window.Plotly){div.textContent="互動圖表元件載入失敗；仍可使用下方資料表與 Excel。";return}
 const x=rows.map(r=>dateFormat(r.date)),value=k=>rows.map(r=>r[k]),common={x,hovertemplate:"%{x|%Y-%m-%d}<br>%{y:,.2f}<extra>%{fullData.name}</extra>"};
 const dayMs=86400000,onlyDay=x.length===1,singleRange=onlyDay?[new Date(Date.parse(x[0]+"T00:00:00Z")-dayMs/2).toISOString(),new Date(Date.parse(x[0]+"T00:00:00Z")+dayMs/2).toISOString()]:null;
 const traces=[{...common,y:value("taiex_close"),name:"加權指數收盤",type:"scatter",mode:"lines+markers",line:{color:"#2169bb",width:2},marker:{size:3},yaxis:"y",xaxis:"x"}];
 if(single)traces.push({...common,y:value("etf_price"),name:single+" 價格/NAV",type:"scatter",mode:"lines+markers",line:{color:"#d3842b",width:2},marker:{size:3},connectgaps:false,yaxis:"y2",xaxis:"x"});
 traces.push({...common,y:value("net_amount_億"),name:"每日 ETF 資金差（多方 - 反向）",type:"bar",width:dayMs*.72,marker:{color:value("net_amount_億").map(v=>v>=0?"#37a17d":"#d86c78")},opacity:.8,xaxis:"x2",yaxis:"y3"});
 traces.push({...common,y:value("positive_vs_negative_abs_compare_億"),name:"申購 - 贖回",type:"bar",width:dayMs*.34,marker:{color:"rgba(0,0,0,0)",line:{color:"#5b6d98",width:1.5}},opacity:.8,xaxis:"x2",yaxis:"y3"});
 traces.push({...common,y:value("cum_net_amount_億"),name:"累積資金差",type:"scatter",mode:"lines+markers",line:{color:"#6953ac",width:2,dash:"dash"},marker:{size:3},xaxis:"x2",yaxis:"y4"});
 const missing=rows.filter(r=>!C.valid(r.net_amount));if(missing.length)traces.push({x:missing.map(r=>dateFormat(r.date)),y:missing.map(()=>0),name:"缺快照 / 無有效 ETF",type:"scatter",mode:"markers",marker:{symbol:"x",size:8,color:"#a0a9b4"},xaxis:"x2",yaxis:"y3",hovertemplate:"%{x}<br>缺資料，不是 0<extra></extra>"});
 const layout={margin:{l:64,r:72,t:65,b:65},height:570,plot_bgcolor:"#fff",paper_bgcolor:"#fff",font:{family:"Microsoft JhengHei,Noto Sans TC, sans-serif",size:12,color:"#38506b"},
  showlegend:true,legend:{orientation:"h",x:0,y:1.1,font:{size:11}},hovermode:"x unified",barmode:"overlay",
  xaxis:{type:"date",anchor:"y",showticklabels:false,domain:[0,1],matches:"x2",showgrid:true,gridcolor:"#e8eff6"},
  yaxis:{domain:[.57,1],title:{text:"加權指數"},gridcolor:"#e8eff6",fixedrange:false},
  yaxis2:{overlaying:"y",anchor:"x",side:"right",title:{text:"ETF 價格 / NAV",font:{color:"#d3842b"}},showgrid:false},
  xaxis2:{type:"date",anchor:"y3",domain:[0,1],gridcolor:"#e8eff6",tickformat:"%m/%d",...(onlyDay?{range:singleRange,dtick:dayMs,tick0:x[0]}:{}),rangeslider:{visible:false},rangeselector:{buttons:[{count:1,label:"1月",step:"month",stepmode:"backward"},{count:3,label:"3月",step:"month",stepmode:"backward"},{step:"all",label:"全部"}],x:0,y:.53}},
  yaxis3:{domain:[0,.43],title:{text:"單日資金量（億）"},gridcolor:"#e8eff6",zeroline:true,zerolinecolor:"#9daec0"},
  yaxis4:{overlaying:"y3",anchor:"x2",side:"right",title:{text:"累積資金量（億）",font:{color:"#6953ac"}},showgrid:false}};
 return Plotly.newPlot(div,traces,layout,chartConfig());
}
function plotRank(div,rows,inflow){
 if(!window.Plotly){div.textContent="互動圖表元件未載入";return}
 const key=inflow?"net_inflow_amount_億":"net_outflow_amount_億",list=rows.slice().reverse();
 return Plotly.newPlot(div,[{type:"bar",orientation:"h",x:list.map(r=>r[key]),y:list.map(r=>r.etf_code),text:list.map(r=>r.etf_name),marker:{color:inflow?"#278c6b":"#bd5263"},hovertemplate:"%{y} %{text}<br>%{x:,.2f} 億<extra></extra>"}],{title:{text:inflow?"期間淨流入 Top 10":"期間淨流出 Top 10",font:{size:15}},height:375,margin:{l:76,r:18,t:45,b:45},xaxis:{title:"新台幣億元",gridcolor:"#e8eff6"},yaxis:{type:"category"},paper_bgcolor:"#fff",plot_bgcolor:"#fff",font:{family:"Microsoft JhengHei,Noto Sans TC, sans-serif",size:12}},chartConfig());
}
function filterCodes(rows,text){const codes=text.trim().toUpperCase().split(/[\s,，、;]+/).filter(Boolean);return codes.length?rows.filter(r=>codes.includes(r.etf_code.toUpperCase())):rows.slice()}
async function run(){
 const id=++sequence,mode=tab;exports=null;$("export").disabled=true;const btn=$("run");btn.disabled=true;setNotice("正在載入資料並計算…");clearAnalysis();const root=$("analysis");
 try{
  if(!manifest.length)throw Error("尚未有 ETF 快照。請先執行 Update TW ETF snapshots 或匯入歷史 JSON。");
  if(mode==="daily"||mode==="compare"){
   const date=$("day").value,base=$("base")?.value,codes=$("codes").value;
   if(!date)throw Error("請選擇資料日");
   if(mode==="compare"&&(!base||base>=date))throw Error("比較日期必須早於今日日期；至少需兩份不同日期的快照。");
   const today=await getDay(date);if(id!==sequence)return;
   let rows,all,sheets,name;
   if(mode==="daily"){all=today.slice().sort(C.compareSort);rows=filterCodes(all,codes);sheets={selected_etf:rows,all_etf:all,amount_summary:C.summary(all)};name="etf_units_change_"+date+".xlsx"}
   else{const earlier=await getDay(base);if(id!==sequence)return;all=C.compare(earlier,today);rows=filterCodes(all,codes);sheets={compare_report:rows,amount_summary:C.summary(rows)};name="etf_units_compare_"+base+"_vs_"+date+".xlsx"}
   if(!rows.length)throw Error("指定 ETF 未找到，請檢查代碼");
   const s=C.summary(mode==="daily"?all:rows),p=s[0].total_amount,n=s[1].total_amount,net=s[2].total_amount,m=el("div",null,"minis");m.append(mini("申購金額",amountB(p)+" 億",s[0].etf_count+" 檔",p),mini("贖回金額",amountB(n)+" 億",s[1].etf_count+" 檔",n),mini("淨資金量",amountB(net)+" 億",s[2].etf_count+" 檔有效",net));root.append(m);
   const unavailable=rows.filter(r=>r.amount==null).length,info=manifest.find(r=>r.date===date);
   setNotice((mode==="daily"?"資料日 "+dateFormat(date):dateFormat(base)+" → "+dateFormat(date))+" · "+rows.length+" 筆"+(unavailable?" · "+unavailable+" 筆缺資料，未計入金額":"")+(Object.keys(info?.excluded_source_dates??{}).length?" · 原始來源混有其他日期，已排除":""),unavailable||Object.keys(info?.excluded_source_dates??{}).length?"warning":"");
   table(root,mode==="daily"?"ETF 明細":"ETF 流通單位比較",rows,mode==="daily"?dailyCols:compareCols);
   if(mode==="daily"){const a=el("a","下載原始 JSON","raw-link");a.href="data/"+info.raw_file;a.download=info.raw_file.split("/").at(-1);root.append(a)}
   setExports(name,sheets);return;
  }
  let start=dateValue($("start").value),end=dateValue($("end").value),originalStart=start,originalEnd=end;if(!start||!end||start>end)throw Error("請輸入有效的開始與結束日期");
  let eligible=manifest.filter(r=>r.date>=start&&r.date<=end);if(!eligible.length)throw Error("區間沒有 ETF 快照。請調整日期或先匯入歷史資料。");
  if(mode!=="rank"&&$("clip").checked){start=eligible[0].date;end=eligible.at(-1).date}
  const {snapshots,errors}=await getRange(start,end);if(id!==sequence)return;
  const totalDates=Object.keys(market).filter(d=>d>=start&&d<=end).length,used=Object.keys(snapshots).length;
  let notice=dateFormat(start)+" ~ "+dateFormat(end)+" · 交易日 "+totalDates+" 天 / ETF 快照 "+used+" 天";
  if(start!==originalStart||end!==originalEnd)notice+=" · 已裁切至可用快照期間";
  if(errors.length)notice+=" · "+errors.length+" 個快照無法讀取";
  if(mode==="rank"){
   const result=C.rank(snapshots,start,end);if(!result.availableDates.length)throw Error("指定區間沒有可用快照");
   const grids=el("div",null,"rankcharts"),a=el("div",null,"rankchart"),b=el("div",null,"rankchart");grids.append(a,b);root.append(grids);await Promise.all([plotRank(a,result.topIn,true),plotRank(b,result.topOut,false)]);if(id!==sequence)return;
   const rankCols=["rank","etf_code","etf_name","net_inflow_amount_億","subscription_amount_億","redemption_amount_億","subscription_days","redemption_days","observed_days"];
   table(root,"淨流入 Top 10",result.topIn,rankCols);
   table(root,"淨流出 Top 10",result.topOut,rankCols.map(k=>k==="net_inflow_amount_億"?"net_outflow_amount_億":k));
   setNotice(notice+" · 僅統計可用快照；缺資料不算 0。",used<totalDates||errors.length?"warning":"");
   setExports("etf_period_top10_"+start+"_"+end+".xlsx",{top_inflow:result.topIn,top_outflow:result.topOut,all_etf_summary:result.summary,daily_detail:result.detail,coverage:[{start,end,trading_days:totalDates,snapshot_days:used}]});return;
  }
  let group=C.GROUPS[mode],single=null;
  if(mode==="single"){const all=new Map();for(const d of Object.keys(snapshots).sort())for(const r of snapshots[d])all.set(r.etf_code,r);single=C.resolve([...all.values()],$("keyword").value);group={label:single.etf_code+" "+single.etf_name,long:[single.etf_code],inverse:[]}}
  const result=C.flow(market,snapshots,start,end,group.long,group.inverse,single?.etf_code);
  if(!result.daily.length)throw Error("此區間缺少加權指數交易日資料");
  const valid=result.daily.filter(r=>C.valid(r.net_amount)),net=valid.length?C.sum(valid.map(r=>r.net_amount)):null,p=valid.length?C.sum(valid.map(r=>r.positive_vs_negative_abs_compare)):null,partial=result.daily.filter(r=>r.data_status==="部分").length;
  const minis=el("div",null,"minis");minis.append(mini("期間累積 ETF 資金差",amountB(net)+" 億","多方 - 反向",net),mini("期間申購 - 贖回",amountB(p)+" 億","可用 ETF 資料",p),mini("有效資料天數",valid.length+" / "+result.daily.length,partial+" 天部分資料"));
  root.append(minis,el("div","多方："+group.long.join("、")+"　反向："+(group.inverse.join("、")||"無"),"group-text"));
  const chart=el("div",null,"chart");root.append(chart);await plotFlow(chart,result.daily,single?.etf_code);if(id!==sequence)return;
  const cols=["date","taiex_close",...(single?["etf_price"]:[]),"net_amount_億","positive_vs_negative_abs_compare_億","cum_net_amount_億","data_status","valid_etf_count","expected_etf_count","missing_etfs"];
  table(root,"每日資金流",result.daily.slice().reverse(),cols);
  table(root,"ETF 成分每日明細",result.detail.slice().reverse(),["date","group",...dailyCols.filter(k=>k!=="data_date"&&k!=="data_time")]);
  setNotice(notice+" · "+partial+" 天部分資料。缺少/未上市的 ETF 不補 0；累積線僅加總有效金額。",partial||used<totalDates||errors.length?"warning":"");
  setExports((mode==="single"?"single_etf_"+single.etf_code:mode+"_etf_flow")+"_"+start+"_"+end+".xlsx",{daily_flow:result.daily,etf_detail:result.detail,summary:result.summary});
 }catch(e){if(id===sequence){clearAnalysis();setNotice(e.message,"error");root.append(el("div","無法產生分析，請確認資料日期與可用快照。","empty"))}}
 finally{if(id===sequence)btn.disabled=false}
}
async function init(){
 try{
  const [index,taiex,runInfo]=await Promise.all([get("data/index.json"),get("data/taiex.json"),get("data/last-run.json").catch(()=>({}))]);
  manifest=(index.dates??[]).sort((a,b)=>a.date.localeCompare(b.date));market=taiex.dates??{};lastRun=runInfo;
  const latest=manifest.at(-1),mk=Object.keys(market).sort().at(-1);
  $("latest").textContent=latest?dateFormat(latest.date):"尚無快照";$("coverage").textContent=latest?latest.valid_amount_rows+" / "+latest.rows+" 筆有效金額":"先執行資料更新";
  $("taiex").textContent=mk?fmt.format(market[mk]):"—";$("taiexDate").textContent=mk?dateFormat(mk)+" · 收盤":"尚無指數資料";
  $("days").textContent=num0.format(manifest.length)+" 天";$("range").textContent=manifest.length?dateFormat(manifest[0].date)+" ~ "+dateFormat(latest.date):"尚未累積";
  if(runInfo.status){$("runstate").textContent={ok:"更新成功",partial:"部分資料",error:"更新失敗"}[runInfo.status]||runInfo.status;$("runstate").classList.add(runInfo.status==="ok"?"ok":runInfo.status==="error"?"error":"partial")}
  $("update").textContent=runInfo.completed_at_taipei?"更新 "+runInfo.completed_at_taipei.slice(0,16).replace("T"," ")+" (台灣)":"尚無執行紀錄";
  const alert=$("sourceAlert"),messages=[];
  if(latest&&Object.keys(latest.excluded_source_dates??{}).length)messages.push("最新 MIS 回應排除了其他日期資料："+Object.entries(latest.excluded_source_dates).map(([d,n])=>dateFormat(d)+" "+n+" 筆").join("、")+"；以 "+dateFormat(latest.date)+" 為有效交易日。");
  if(runInfo.status==="error")messages.push("最新更新失敗，保留既有快照："+(runInfo.errors??[]).join("；"));
  if(manifest.length<2)messages.push("歷史快照尚未匯入；已有資料可生成每日報告，兩日比較及長期資金流需更多快照。");
  if(messages.length){alert.hidden=false;alert.textContent=messages.join(" ")}
  if(latest){const rows=await getDay(latest.date),amounts=rows.filter(r=>C.valid(r.amount));const net=amounts.length?C.sum(amounts.map(r=>r.amount)):null;$("net").textContent=amountB(net);sign($("net"),net)}
  setupControls();run();
 }catch(e){$("runstate").textContent="載入失敗";$("runstate").classList.add("error");setNotice(e.message,"error")}
}
$("controls").addEventListener("submit",event=>{event.preventDefault();saveControls();run()});
document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{if(b.dataset.tab===tab)return;saveControls();tab=b.dataset.tab;document.querySelectorAll("[data-tab]").forEach(x=>x.classList.toggle("selected",x===b));setupControls();run()});
$("export").onclick=()=>{if(!exports)return;const file=ETFWorkbook(exports.sheets),url=URL.createObjectURL(file),a=el("a");a.href=url;a.download=exports.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000)};
init();
