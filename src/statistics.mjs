export const conditions = ['S-slow','S-medium','S-fast','C-slow','C-medium','C-fast'];
export const outcomes = ['agreement','intelligence','knowledge','objectivity'];
export const names = {agreement:'总体赞同',intelligence:'智力印象',knowledge:'知识印象',objectivity:'客观性印象'};
export const scales = {agreement:10,intelligence:10,knowledge:10,objectivity:10,speed:7,complexity:7,familiarity:7};

function transpose(a) { return a[0].map((_,j)=>a.map(row=>row[j])); }
function multiply(a,b) { return a.map(row=>b[0].map((_,j)=>row.reduce((sum,x,k)=>sum+x*b[k][j],0))); }
function inverse(a) {
  const n=a.length;
  const m=a.map((r,i)=>[...r,...Array.from({length:n},(_,j)=>Number(i===j))]);
  for(let k=0;k<n;k++) {
    let pivot=k;
    for(let i=k+1;i<n;i++) if(Math.abs(m[i][k])>Math.abs(m[pivot][k])) pivot=i;
    if(Math.abs(m[pivot][k])<1e-10) throw new Error('singular');
    [m[k],m[pivot]]=[m[pivot],m[k]];
    const value=m[k][k];
    m[k]=m[k].map(x=>x/value);
    for(let i=0;i<n;i++) if(i!==k) {
      const f=m[i][k];
      m[i]=m[i].map((x,j)=>x-f*m[k][j]);
    }
  }
  return m.map(r=>r.slice(n));
}
function determinant(a) {
  const m=a.map(r=>[...r]);
  let value=1;
  for(let k=0;k<m.length;k++) {
    let p=k;
    for(let i=k+1;i<m.length;i++) if(Math.abs(m[i][k])>Math.abs(m[p][k])) p=i;
    if(Math.abs(m[p][k])<1e-10) return 0;
    if(p!==k) { [m[p],m[k]]=[m[k],m[p]]; value=-value; }
    value*=m[k][k];
    for(let i=k+1;i<m.length;i++) {
      const f=m[i][k]/m[k][k];
      for(let j=k+1;j<m.length;j++) m[i][j]-=f*m[k][j];
    }
  }
  return value;
}
function logGamma(z) {
  const p=[676.5203681218851,-1259.1392167224028,771.3234287776531,-176.6150291621406,12.507343278686905,-.13857109526572012,9.984369578019572e-6,1.505632735149312e-7];
  if(z<.5) return Math.log(Math.PI)-Math.log(Math.sin(Math.PI*z))-logGamma(1-z);
  z--;
  let x=.9999999999998099;
  p.forEach((v,i)=>x+=v/(z+i+1));
  const t=z+7.5;
  return .5*Math.log(2*Math.PI)+(z+.5)*Math.log(t)-t+Math.log(x);
}
function betaFraction(a,b,x) {
  const tiny=1e-300;
  let c=1, d=1-(a+b)*x/(a+1);
  d=1/(Math.abs(d)<tiny?tiny:d);
  let h=d;
  for(let m=1;m<=200;m++) {
    for(const aa of [m*(b-m)*x/((a+2*m-1)*(a+2*m)), -(a+m)*(a+b+m)*x/((a+2*m)*(a+2*m+1))]) {
      d=1+aa*d; if(Math.abs(d)<tiny) d=tiny;
      c=1+aa/c; if(Math.abs(c)<tiny) c=tiny;
      d=1/d;
      const delta=d*c; h*=delta;
      if(Math.abs(delta-1)<1e-12 && aa<0) return h;
    }
  }
  return h;
}
export function beta(x,a,b) {
  if(x<=0) return 0;
  if(x>=1) return 1;
  const term=Math.exp(logGamma(a+b)-logGamma(a)-logGamma(b)+a*Math.log(x)+b*Math.log1p(-x));
  return x<(a+1)/(a+b+2)?term*betaFraction(a,b,x)/a:1-term*betaFraction(b,a,1-x)/b;
}
export function fSurvival(f,d1,d2) { return f<=0?1:beta(d2/(d2+d1*f),d2/2,d1/2); }
function tCritical(df) {
  let lo=0,hi=100;
  for(let i=0;i<70;i++) {
    const mid=(lo+hi)/2;
    if(fSurvival(mid*mid,1,df)>.05) lo=mid; else hi=mid;
  }
  return (lo+hi)/2;
}
function design(condition) {
  const [c,s]=condition.split('-');
  const l={slow:-1,medium:0,fast:1}[s], q={slow:1,medium:-2,fast:1}[s], comp=c==='S'?-1:1;
  return [1,l,q,comp,l*comp,q*comp];
}
function fit(x,y,columns) {
  const reduced=x.map(row=>columns.map(i=>row[i]));
  const xt=transpose(reduced);
  const coefficients=multiply(multiply(inverse(multiply(xt,reduced)),xt),y);
  const predicted=multiply(reduced,coefficients);
  const residual=y.map((r,i)=>r.map((v,j)=>v-predicted[i][j]));
  return multiply(transpose(residual),residual);
}
function descriptives(rows,key) {
  return conditions.map(condition=>{
    const values=rows.filter(r=>r.condition===condition).map(r=>r.answers[key]);
    const n=values.length;
    const mean=n?values.reduce((a,b)=>a+b,0)/n:null;
    const sd=n>1?Math.sqrt(values.reduce((s,v)=>s+(v-mean)**2,0)/(n-1)):null;
    const half=n>1?tCritical(n-1)*sd/Math.sqrt(n):null;
    return {condition,n,mean,sd,lower:half===null?null:mean-half,upper:half===null?null:mean+half};
  });
}
export function analyze(allRows,excludeIssues=false) {
  const submitted=allRows.filter(r=>r.submitted_at&&r.answers);
  const rows=submitted.filter(r=>!excludeIssues||r.answers.issue==='none');
  const result={assigned:allRows.length,submitted:submitted.length,included:rows.length,
    excluded:submitted.length-rows.length,excludeIssues,
    counts:conditions.map(condition=>({condition,assigned:allRows.filter(r=>r.condition===condition).length,submitted:submitted.filter(r=>r.condition===condition).length})),
    outcomes:outcomes.map(key=>({key,name:names[key],cells:descriptives(rows,key),tests:[]})),
    manova:null,message:''};
  if(conditions.some(c=>!rows.some(r=>r.condition===c))||rows.length<=6) {
    result.message='六个条件均有完成答卷且总样本量大于 6 后，系统计算推断统计。目前可查看样本数和描述统计。';
    return result;
  }
  const x=rows.map(r=>design(r.condition)), y=rows.map(r=>outcomes.map(k=>r.answers[k]));
  const full=[0,1,2,3,4,5], error=fit(x,y,full), dfError=rows.length-6;
  const effects=[['语速',[1,2]],['句法复杂度',[3]],['语速 × 句法复杂度',[4,5]],['语速线性趋势',[1]],['语速二次趋势',[2]]];
  for(const [label,drop] of effects) {
    const reduced=fit(x,y,full.filter(i=>!drop.includes(i)));
    result.outcomes.forEach((item,j)=>{
      const ss=Math.max(0,reduced[j][j]-error[j][j]), sse=Math.max(0,error[j][j]);
      const f=sse>1e-10?(ss/drop.length)/(sse/dfError):null;
      item.tests.push({effect:label,df1:drop.length,df2:dfError,ss,f,p:f===null?null:fSurvival(f,drop.length,dfError),partialEtaSquared:ss+sse>1e-10?ss/(ss+sse):null});
    });
  }
  // Complexity has one hypothesis df, giving an exact Wilks-to-F transform.
  const reduced=fit(x,y,[0,1,2,4,5]);
  const detE=determinant(error), detTotal=determinant(reduced);
  if(dfError>=4&&detE>1e-10&&detTotal>1e-10) {
    const lambda=Math.max(0,Math.min(1,detE/detTotal));
    const df2=dfError-3, f=(1-lambda)/lambda*df2/4;
    result.manova={effect:'句法复杂度',lambda,f,df1:4,df2,p:fSurvival(f,4,df2)};
  }
  result.message='采用效应编码的完整 3 × 2 模型与 Type III 平方和。图中误差线为各条件均值的 95% t 置信区间。各检验 p 值未经多重比较校正。';
  return result;
}
