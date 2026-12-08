const dashboard=document.querySelector('#dashboard'),status=document.querySelector('#status');
let report,chosen='agreement',exclude=false;
const label=c=>(c.startsWith('S')?'简单句':'复杂句')+' · '+({slow:'低',medium:'中',fast:'高'}[c.split('-')[1]])+'语速';
const fmt=(n,d=3)=>n===null||n===undefined?'—':Number(n).toFixed(d);
const pFmt=p=>p===null?'—':p<.001?'< .001':p.toFixed(3);
const download=(name,content,type)=>{
  const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
async function request(path,body){
  const response=await fetch('/api/admin/'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await response.json();if(!response.ok)throw new Error(data.error);return data;
}
document.querySelector('#login').addEventListener('submit',async event=>{
  event.preventDefault();const button=event.target.querySelector('button');button.disabled=true;
  try{await request('login',{key:document.querySelector('#key').value});await refresh();}
  catch(error){status.textContent=error.message;button.disabled=false;}
});
async function refresh() {
  report=await request('results?excludeIssues='+(exclude?'1':'0'));render();
}
function render() {
  status.textContent='';
  const item=report.outcomes.find(o=>o.key===chosen);
  dashboard.innerHTML=`
    <div class="admin-title"><h1>研究数据与结果</h1><button id="logout" class="text-button">退出研究者账户</button></div>
    <p class="lead">3 档语速 × 2 档句法复杂度，被试间设计。</p>
    <div class="stats">${[[report.assigned,'已分配'],[report.submitted,'已提交'],[report.included,'本次分析'],[report.excluded,'本次排除']].map(([value,name])=>`<div class="stat"><strong>${value}</strong><span>${name}</span></div>`).join('')}</div>
    <div class="toolbar"><label><input type="checkbox" id="exclude" ${exclude?'checked':''}> 敏感性分析中排除自报收听问题的答卷</label>
      <div class="actions"><button id="refresh" class="secondary">刷新数据</button><a class="button secondary" href="/api/admin/export">导出 CSV</a><button id="json" class="secondary">导出统计 JSON</button></div></div>
    <h2>各条件的参与情况</h2>
    <div class="table-scroll"><table><thead><tr><th>条件</th><th>已分配</th><th>已提交</th><th>尚未提交</th></tr></thead><tbody>${report.counts.map(r=>`<tr><td>${label(r.condition)}</td><td>${r.assigned}</td><td>${r.submitted}</td><td>${r.assigned-r.submitted}</td></tr>`).join('')}</tbody></table></div>
    <div class="toolbar"><h2>评分与语速</h2><select id="outcome" aria-label="选择评分指标">${report.outcomes.map(r=>`<option value="${r.key}" ${r.key===chosen?'selected':''}>${r.name}</option>`).join('')}</select></div>
    <div class="chart-wrap"><canvas id="chart" class="chart" role="img" aria-label="${item.name}按语速和句法复杂度分组的均值与95%置信区间"></canvas>
      <p class="hint">鼠尾草绿为简单句，灰紫色为复杂句。误差线为各条件均值的 95% t 置信区间。</p>
      <button id="png" class="text-button">下载图表 PNG</button></div>
    <div class="table-scroll"><table><thead><tr><th>条件</th><th>n</th><th>均值</th><th>标准差</th><th>95% CI</th></tr></thead><tbody>${item.cells.map(c=>`<tr><td>${label(c.condition)}</td><td>${c.n}</td><td>${fmt(c.mean,2)}</td><td>${fmt(c.sd,2)}</td><td>${c.lower===null?'—':fmt(c.lower,2)+' ～ '+fmt(c.upper,2)}</td></tr>`).join('')}</tbody></table></div>
    <h2>${item.name}的方差分析</h2>
    ${item.tests.length?`<div class="table-scroll"><table><thead><tr><th>效应</th><th>F</th><th>df</th><th>p</th><th>偏 η²</th></tr></thead><tbody>${item.tests.map(t=>`<tr><td>${t.effect}</td><td>${fmt(t.f)}</td><td>${t.df1}, ${t.df2}</td><td>${pFmt(t.p)}</td><td>${fmt(t.partialEtaSquared)}</td></tr>`).join('')}</tbody></table></div>`:`<p class="empty">完成足够答卷后，将在这里显示检验结果。</p>`}
    <h2>跨四项评分的复杂度检验</h2>
    ${report.manova?`<p>Wilks’ Λ = ${fmt(report.manova.lambda)}，F(${report.manova.df1}, ${report.manova.df2}) = ${fmt(report.manova.f)}，p = ${pFmt(report.manova.p)}。</p>`:'<p class="hint">完整分组、足够的残差自由度与非奇异协方差矩阵具备后，计算 Wilks’ Λ 多变量检验。</p>'}
    <div class="note"><p>${report.message}</p><p>主分析纳入全部已提交答卷。上方排除选项用于检查收听问题对结果的影响，请在查看结果前确定正式分析规则。数据较少时，统计估计可能不稳定。</p></div>
    <details><summary>分析方法与原文对应</summary><p>原文实验二检验语速的主效应及其与句法复杂度的交互作用，分别报告赞同、智力、知识与客观性评分，并跨因变量检验复杂度。这里为四项评分各拟合完整的 3 × 2 固定效应模型。</p><p>使用效应编码与 Type III 平方和，在不等组人数时检验对另一个因素等权平均的主效应。额外报告语速线性（−1, 0, 1）和二次（1, −2, 1）趋势，以及偏 η²。复杂度的 MANOVA 在完整模型中检验其 1 自由度主效应，使用 Wilks’ Λ 的精确 F 变换。原文未完整报告多变量统计量和不等组人数处理细节，本实现明确采用上述规则。</p><p>各量表独立分析，p 值未作多重比较校正。语速三档采用等距等级对比。录音的实际语速不等距，因此趋势检验描述条件等级变化。当前中文版的赞同条目依测量领域改写，原文未刊完整逐题问卷。</p><p>回顾熟悉度和操纵检查不自动加入主模型作为协变量。无前测时，评分反映听后赞同程度，无法据此计算个人态度改变值。</p></details>`;
  document.querySelector('#outcome').onchange=event=>{chosen=event.target.value;render();};
  document.querySelector('#exclude').onchange=async event=>{exclude=event.target.checked;try{await refresh();}catch(error){status.textContent=error.message;}};
  document.querySelector('#refresh').onclick=async event=>{event.target.disabled=true;try{await refresh();}catch(error){status.textContent=error.message;event.target.disabled=false;}};
  document.querySelector('#logout').onclick=async()=>{await request('logout',{});location.reload();};
  document.querySelector('#json').onclick=()=>download('study-analysis.json',JSON.stringify(report,null,2),'application/json');
  document.querySelector('#png').onclick=()=>{
    const a=document.createElement('a');a.download=chosen+'-by-speed.png';a.href=document.querySelector('canvas').toDataURL('image/png');a.click();
  };
  draw(item);
}
function draw(item){
  const canvas=document.querySelector('#chart'),width=canvas.clientWidth,height=320,ratio=window.devicePixelRatio||1;
  canvas.width=width*ratio;canvas.height=height*ratio;
  const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);
  ctx.fillStyle='#fffef8';ctx.fillRect(0,0,width,height);
  ctx.font='14px "Microsoft YaHei", sans-serif';ctx.textAlign='right';
  const pad={left:43,right:24,top:48,bottom:45};
  const x=i=>pad.left+(width-pad.left-pad.right)*(i+.15)/2.3;
  const y=v=>height-pad.bottom-(Math.max(1,Math.min(10,v))-1)/9*(height-pad.top-pad.bottom);
  ctx.fillStyle='#343d32';ctx.textAlign='left';ctx.fillText(item.name+'（1–10 分）',pad.left,20);
  [1,3,5,7,10].forEach(v=>{ctx.strokeStyle='#dedfcd';ctx.beginPath();ctx.moveTo(pad.left,y(v));ctx.lineTo(width-pad.right,y(v));ctx.stroke();ctx.fillStyle='#687061';ctx.textAlign='right';ctx.fillText(v,pad.left-10,y(v)+5);});
  ctx.textAlign='center';['低语速','中语速','高语速'].forEach((t,i)=>ctx.fillText(t,x(i),height-16));
  ['S','C'].forEach((group,series)=>{
    const color=series?'#827496':'#5f7a50',offset=series?5:-5;
    const cells=['slow','medium','fast'].map(s=>item.cells.find(c=>c.condition===group+'-'+s));
    ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=2;
    ctx.setLineDash(series?[5,4]:[]);
    ctx.beginPath();let connected=false;
    cells.forEach((c,i)=>{if(c.mean===null){connected=false;return;}if(connected)ctx.lineTo(x(i)+offset,y(c.mean));else ctx.moveTo(x(i)+offset,y(c.mean));connected=true;});ctx.stroke();ctx.setLineDash([]);
    cells.forEach((c,i)=>{
      if(c.mean===null)return;const px=x(i)+offset;
      if(c.lower!==null){ctx.beginPath();ctx.moveTo(px,y(c.lower));ctx.lineTo(px,y(c.upper));ctx.moveTo(px-5,y(c.lower));ctx.lineTo(px+5,y(c.lower));ctx.moveTo(px-5,y(c.upper));ctx.lineTo(px+5,y(c.upper));ctx.stroke();}
      ctx.beginPath();ctx.arc(px,y(c.mean),4,0,Math.PI*2);ctx.fill();
    });
  });
  if(!item.cells.some(c=>c.n)){ctx.fillStyle='#687061';ctx.textAlign='center';ctx.fillText('尚无已提交答卷',width/2,height/2);}
}
window.addEventListener('resize',()=>{if(report)draw(report.outcomes.find(o=>o.key===chosen));});
try{await refresh();}catch{}
