import { apiFetch } from './client-api.js';
const page=document.querySelector('#page'), status=document.querySelector('#status');
const exit=document.querySelector('#exit');
let activeAudio=null,objectURL=null,abandoned=false;
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(path,body) {
  const response=await apiFetch(path,{
    method:body===undefined?'GET':'POST',
    headers:body===undefined?{}:{'Content-Type':'application/json'},
    body:body===undefined?undefined:JSON.stringify(body)
  });
  const data=await response.json();
  if(!response.ok) throw new Error(data.error||'连接暂时中断，请稍后重试。');
  return data;
}
function show(step,title,html) {
  page.innerHTML='<h1 tabindex="-1">'+title+'</h1>'+html;
  document.querySelectorAll('.steps span').forEach((item,i)=>{if(i===step)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');});
  status.textContent='';
  page.querySelector('h1').focus({preventScroll:true});
}
function act(id,fn) {
  const button=document.getElementById(id);
  button.addEventListener('click',async()=>{
    button.disabled=true;status.textContent='';
    try{await fn(button);}catch(error){status.textContent=error.message;if(button.isConnected)button.disabled=false;}
  });
}
function explanation(submitted=false) {
  abandoned=true;activeAudio?.pause();
  if(objectURL)URL.revokeObjectURL(objectURL);
  exit.hidden=true;
  show(3,submitted?'感谢你的认真反馈':'你已退出本次参与',`
    <p>${submitted?'你的问卷已成功保存。':'你已结束参与，未提交的问卷不会进入评分分析。'}</p>
    <h2>关于这项研究</h2>
    <p>本研究参考 Miller 等人 1976 年的实验，考察发言语速和句子结构如何影响观点赞同程度，以及人们对发言者的印象。参与者被随机分配到六种录音条件。</p>
    <p>前面的科普视频筹备与采访是本次研究的情境设定，蔬果部门经理是材料中的角色。录音按照原研究内容改编，关于作物个头、产量、藻类、细胞缺陷和遗传异常的说法属于实验中的说服主张，原研究没有验证这些农业主张。单凭水培这一种植方式，无法推断蔬菜会出现遗传异常或食用后有害。</p>
    <p>我们在开始时没有完整说明这些比较条件，以免影响作答。若有疑问或希望咨询数据处理，请联系邀请你参加的研究成员，并提供被试编号。请暂时不要向可能参与的同学透露研究条件。</p>`);
}
exit.addEventListener('click',async()=>{
  exit.disabled=true;
  try{await api('exit',{});explanation();}catch(error){status.textContent=error.message;exit.disabled=false;}
});
function welcome() {
  exit.hidden=true;
  show(0,'一段关于水培蔬菜的发言',`
    <p class="lead">请阅读下面的说明，再开始试听。</p>
    <p>我们正在制作一期关于水培蔬菜的科普视频。水培是一种无土栽培方式，植物生长所需的矿质养分由营养液提供。</p>
    <p>为了准备这期视频，我们邀请了一位超市蔬果部门经理，请他分享自己对水培蔬菜的了解和看法。接下来，请你听取一段他的录音，并在听完后，对这段发言及发言者作出评分。</p>
    <p>请在相对安静的环境中收听，并将音量调整到清楚、舒适的程度。录音只播放一次，请完整听完，再按照各题的说明，根据自己的真实感受和判断作答。整个过程请独立完成，期间不查阅资料，也不与他人讨论。</p>
    <form id="entry"><label for="participant" class="field-label">被试编号</label>
    <input id="participant" name="id" type="text" required pattern="[A-Za-z0-9_-]{2,32}" maxlength="32" autocomplete="off" placeholder="填写研究成员提供的编号" aria-describedby="id-hint">
    <p id="id-hint" class="hint">请输入 2–32 位字母或数字，可包含短横线、下划线。请使用分配给你的编号。</p>
    <details><summary>参与和数据说明</summary><p>参与自愿，可随时退出。系统保存被试编号、随机分组、播放时间与技术事件、问卷作答。数据用于本课程的复现研究。请勿在编号中填写姓名、学号或手机号。提交后如需咨询，请联系邀请你的研究成员。部分研究目的将在结束时说明。</p></details>
    <label class="consent"><input type="checkbox" name="consent" required><span>我已年满 18 周岁，已阅读参与说明，并自愿参加。</span></label>
    <button class="primary" type="submit">开始试听</button></form>`);
  page.querySelector('form').addEventListener('submit',async event=>{
    event.preventDefault();
    const button=event.target.querySelector('button');button.disabled=true;
    try{
      const data=await api('assign',{id:document.querySelector('#participant').value,consent:true});
      exit.hidden=false;playback(data);
    }catch(error){status.textContent=error.message;button.disabled=false;}
  });
}
async function playback(state) {
  if(state.status==='submitted'||state.status==='exited')return explanation(state.status==='submitted');
  if(state.status==='questionnaire')return questionnaire(state.id);
  show(1,'准备好后，开始收听',`
    <p class="lead">被试编号 ${escape(state.id)}</p>
    <p>请先播放测试音，确认设备正常，并调整好音量。正式录音播放期间，请保持页面打开。</p>
    <div class="audio-box"><p class="audio-title">采访录音</p>
    <button id="test" class="secondary">播放测试音</button>
    <progress value="0" max="1" aria-label="录音播放进度"></progress>
    <div class="audio-meta"><span id="audio-state">正在准备录音</span><span id="audio-time"></span></div>
    </div>
    <button id="play" class="primary" disabled>${state.status==='playing'?'继续未完成的收听':'开始正式播放'}</button>
    <p class="hint">收听结束后会自动进入问卷。</p>`);
  const play=document.querySelector('#play'),test=document.querySelector('#test'),label=document.querySelector('#audio-state');
  let loaded=false,tested=false,started=state.status==='playing',completing=false;
  let loading;
  const load=()=>{
    if(loading)return loading;
    label.textContent='正在准备录音';
    loading=apiFetch('audio').then(async response=>{
      if(!response.ok)throw new Error('录音加载失败。请点击“重新加载录音”。');
      const blob=await response.blob();objectURL=URL.createObjectURL(blob);activeAudio=new Audio(objectURL);
      await new Promise((resolve,reject)=>{activeAudio.addEventListener('loadedmetadata',resolve,{once:true});activeAudio.addEventListener('error',reject,{once:true});});
      if(abandoned)return;
      if(state.position>0)activeAudio.currentTime=Math.min(state.position,activeAudio.duration-.3);
      loaded=true;play.disabled=!tested;label.textContent='录音已就绪';
      activeAudio.addEventListener('timeupdate',()=>{
        if(!play.isConnected)return;
        document.querySelector('progress').value=activeAudio.currentTime/activeAudio.duration;
        document.querySelector('#audio-time').textContent=Math.floor(activeAudio.currentTime)+' / '+Math.ceil(activeAudio.duration)+' 秒';
      });
      const log=type=>api('event',{type,position:activeAudio.currentTime}).catch(()=>{});
      activeAudio.addEventListener('pause',()=>{if(!abandoned&&!activeAudio.ended){log('pause');play.disabled=false;play.textContent='继续收听';}});
      activeAudio.addEventListener('error',()=>{log('error');label.textContent='播放中断，请检查网络后重新进入页面继续。';});
      document.onvisibilitychange=()=>{if(!abandoned)log(document.hidden?'hidden':'visible');};
      const timer=setInterval(()=>{if(abandoned||completing)clearInterval(timer);else if(started)log('checkpoint');},8000);
      activeAudio.addEventListener('ended',async()=>{
        completing=true;
        const finish=async()=>{await api('end',{});if(!abandoned)questionnaire(state.id);};
        try{await finish();}catch(error){
          status.textContent=error.message;
          play.disabled=false;play.textContent='继续填写问卷';play.onclick=()=>{};
          const retry=play.cloneNode(true);play.replaceWith(retry);
          retry.addEventListener('click',async()=>{retry.disabled=true;try{await finish();}catch(e){status.textContent=e.message;retry.disabled=false;}});
        }
      },{once:true});
      if(started)log('reload');
    }).catch(error=>{loading=null;label.textContent='录音加载失败';play.disabled=false;play.textContent='重新加载录音';throw error;});
    loading.catch(()=>{});
    return loading;
  };
  load();
  act('test',async button=>{
    const tone=new Audio('./test.wav');await tone.play();
    tone.onended=()=>{tested=true;button.disabled=false;play.disabled=!loaded;label.textContent=loaded?'设备确认完成，可以开始':'正在准备录音';};
  });
  act('play',async button=>{
    if(!loaded){await load();button.disabled=!tested;button.textContent=started?'继续收听':'开始正式播放';return;}
    if(!tested)throw new Error('请先播放测试音。');
    test.disabled=true;
    // Start in the user activation event. Keep muted until the server records the start.
    if(!started) {
      activeAudio.muted=true;await activeAudio.play();
      try{await api('start',{});}catch(error){activeAudio.pause();test.disabled=false;throw error;}
      if(abandoned)return activeAudio.pause();
      activeAudio.currentTime=0;activeAudio.muted=false;started=true;
    } else {
      await activeAudio.play();
      api('event',{type:'resume',position:activeAudio.currentTime}).catch(()=>{});
    }
    label.textContent='正在播放，请认真收听';button.disabled=true;
  });
}
const ratings=[
['agreement','总体而言，你在多大程度上赞同刚才发言者对水培种植蔬菜所持的谨慎态度？',10,'完全不赞同','完全赞同'],
['intelligence','你认为这位发言者有多聪明？',10,'很不聪明','很聪明'],
['knowledge','你认为这位发言者对所谈话题了解多少？',10,'几乎不了解','非常了解'],
['objectivity','你认为这位发言者的看法有多客观？',10,'非常主观偏颇','非常客观公正'],
['speed','你觉得刚才发言的语速如何？',7,'非常慢','非常快'],
['complexity','你觉得刚才发言的句子结构有多复杂？',7,'非常简单','非常复杂'],
['familiarity','在参加本次研究之前，你对水培种植有多了解？',7,'完全不了解','非常了解']];
function questionnaire(id) {
  const draftKey='study-draft-'+id;
  show(2,'说说你的看法',`
    <p class="lead">请根据刚才听到的发言作答，每题选一个最符合你看法的选项。</p>
    <form id="questionnaire">${ratings.map(([key,title,n,low,high])=>`
      <fieldset><legend>${title}</legend><div class="anchors"><span>1 · ${low}</span><span>${n} · ${high}</span></div>
      <div class="scale" style="--count:${n}">${Array.from({length:n},(_,i)=>`<label><input required type="radio" name="${key}" value="${i+1}"><span>${i+1}</span></label>`).join('')}</div></fieldset>`).join('')}
      <fieldset><legend>播放过程中有没有出现影响收听的问题？</legend>
      ${[['none','没有'],['silent','一度听不到声音'],['interrupted','卡顿或中断'],['other','其他影响收听的情况']].map(([key,label])=>`<label class="issue"><input required type="radio" name="issue" value="${key}"> ${label}</label>`).join('')}</fieldset>
      <button class="primary">提交反馈</button></form>`);
  const form=page.querySelector('form');
  try{
    const saved=JSON.parse(sessionStorage.getItem(draftKey)||'{}');
    for(const input of form.querySelectorAll('input'))input.checked=String(saved[input.name])===input.value;
  }catch{}
  form.addEventListener('change',()=>{try{sessionStorage.setItem(draftKey,JSON.stringify(Object.fromEntries(new FormData(form))));}catch{}});
  form.addEventListener('submit',async event=>{
    event.preventDefault();const button=form.querySelector('button');button.disabled=true;
    const data=Object.fromEntries(new FormData(form));
    for(const [key] of ratings)data[key]=Number(data[key]);
    try{await api('submit',data);try{sessionStorage.removeItem(draftKey);}catch{}explanation(true);}
    catch(error){status.textContent=error.message;button.disabled=false;}
  });
}
try{
  const state=await api('state');
  if(state.status==='new')welcome();else await playback(state);
}catch(error){show(0,'暂时无法连接',`<p>请检查网络后刷新页面重试。</p>`);status.textContent=error.message;}
