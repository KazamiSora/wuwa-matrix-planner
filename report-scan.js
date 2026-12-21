import {canvasImage, matchPortrait, portraitTemplates} from './roster-recognition.js';

// 12×18 silhouettes of the report's tabular digits, in order 0–9.
// Each group of three hex characters encodes one row of a digit.
const expandDigit = hex => Array.from(hex, c => parseInt(c,16).toString(2).padStart(4,'0')).join('');
const digitMasks = [
  '1f03fc7feffef9ff9ff9ff9ff9ff9ff9ff9ff9ff9ff9f7fe7fc3f8',
  '0fffffffffff07f07f07f07f07f07f07f07f07f07f07f07f07f07f',
  '0f83fe3ff7dff8ff8f01f01f03c03c0f80f83e03c07c0fffffffff',
  '0f83fe7fe79ff8ff8f01f01e07c07c01f01ff8ff8f78f7ff3fe3fc',
  '07c0fc0fc0fc1fc3bc3bc73c73c73cf3cfffffffff03c03c03c03c',
  'ffeffeffef00f00e00ff8ffeffef1f00f00f00ff0ff0fffeffe3f8',
  '1f03fc7fef9ef9ef80f80fbcffeffef9ff9ff9ff9ff9e7fe7fc1f8',
  '010ffffff03e03e03e03c07c0780780f80f01f01e01e03e03c07c0',
  '0f83fc3fe79f78f78f7de3fe3fc3fc7df78ff8ff8f78f7ff3fe1fc',
  '0f83fe3fe79ff8ff8ff8ff8f7ff7ff3ff0cf00f78f79f7ff3fe1fc',
].map(expandDigit);

// The circular-portrait report uses a wider, lighter typeface.
const roundCardDigits = [
  '0f03fc70c70e60ee0ee0ee06e07e07e07e0ee0e60e70e70e3fc1f0',
  '00707f1ffffff1f81f01f01f01f01f01f01f01f01f01f01f01f01f',
  '0f07fce1e00f00f00f01f01e01c0380700e00c03003007ffffffff',
  '1f07bc61e41e00e01e01e01c07801e01e00f00700f00ee1ef3e1f0',
  '00401c03c07c07c0dc09c19c31c31c61c41cfffffffff01c01c01c',
  '1083fe3fe6006006006207fc71e40e00f00700700f00ec1ef3c3f0',
  '03c0e01c03803007007007fef9ef0ff07f0770770770770e3de0f8',
  '802ffffff00600600c00c0180380300300700f00e00e01c01c01c0',
  '0f039c70c70670678c78c3f01f037e63ec0fc0fc07c0760e71c1f0',
  '0f03fc70e70ee0ee0fe0ff0f70f71f7f70c600e00e00c0380383c0',
].map(expandDigit);

function spans(from, to, active) {
  const result = [];
  let start = null;
  for (let i = from; i <= to; i++) {
    if (i < to && active(i)) start ??= i;
    else if (start !== null) {
      result.push([start,i]);
      start = null;
    }
  }
  return result;
}

function decodeDigit(ink, left, right, top, bottom, masks) {
  const w = right-left, h = bottom-top;
  if (w/h < .21 || w/h > (masks===roundCardDigits ? .87 : .74)) return null;
  const errors = masks.map((mask,digit) => {
    let error = 0;
    for (let y=0; y<18; y++) for (let x=0; x<12; x++) {
      const px = left+Math.floor((x+.5)*w/12);
      const py = top+Math.floor((y+.5)*h/18);
      if (ink(px,py) !== (mask[y*12+x] === '1')) error++;
    }
    return {digit,error};
  }).sort((a,b)=>a.error-b.error);
  if (errors[0].error > 52 || errors[1].error-errors[0].error < 4) return null;
  return errors[0].digit;
}

function numberAt(image, left, right, top, bottom, kind, masks=digitMasks) {
  if (top < 0 || bottom > image.height) return null;
  const votes = new Map();
  // Thin strokes in resized circular cards often disappear above 180.
  const thresholds=masks===roundCardDigits ? [125,135,145,150,155,160,165,175,185,195] : [135,155,175,195,210];
  for (const threshold of thresholds) {
    const ink = (x,y) => {
      const i = (y*image.width+x)*4;
      const d = image.data;
      return (kind === 'total' ? Math.max(d[i],d[i+1],d[i+2]) : Math.min(d[i],d[i+1],d[i+2])) > threshold;
    };
    const parts = spans(left,right,x=>{
      let count = 0;
      for(let y=top; y<bottom; y++) if (ink(x,y) && ++count>=2) return true;
      return false;
    });
    let text = '';
    for (const [index,[a,b]] of parts.entries()) {
      let first=bottom, last=top;
      for(let x=a; x<b; x++) for(let y=top; y<bottom; y++) if(ink(x,y)){
        first=Math.min(first,y);
        last=Math.max(last,y+1);
      }
      const h=last-first;
      if (kind==='score' && index===0 && h>=9 && h<=19 && b-a>=8 && b-a<=18) continue;
      const digit = h>=22 && h<=40 ? decodeDigit(ink,a,b,first,last,masks) : null;
      if (digit===null) { text=''; break; }
      text+=digit;
    }
    if (!text || text.length>8 || (kind==='index' && text.length>2)) continue;
    votes.set(text,(votes.get(text)??0)+1);
  }
  for (const [text,count] of votes) if(count>=2 && count===Math.max(...votes.values()) &&
      [...votes.values()].filter(v=>v===count).length===1) return Number(text);
  return null;
}

// Normalize horizontally, then anchor each row to its white number. The
// length of the player header and the number of teams can vary.
function teamLines(image,left,right) {
  return spans(0,image.height,y=>{
    let white=0;
    for (let x=left; x<right; x++) {
      const i=(y*image.width+x)*4;
      if (Math.min(image.data[i],image.data[i+1],image.data[i+2])>160) white++;
    }
    return white>=4;
  }).filter(([a,b])=>b-a>=23 && b-a<=35 && a>=35 && b+29<image.height);
}

function readMembers(img,characters,templates,scale,positions,y,side) {
  return positions.map(x=>{
    const crop=canvasImage(img,x*scale,(y-side/2)*scale,side*scale,side*scale,32,32);
    const {variants,confident}=matchPortrait(templates,[crop.data],34,5);
    const rover=confident && characters.find(c=>c.id===variants[0].id)?.name.startsWith('漂泊者');
    return {id:confident && !rover ? variants[0].id : '',rover,crop};
  });
}

// The two sections use the same team layout and restart numbering at 01.
// The cyan icon above a row marks the beginning of 稳态协议.
function hasProtocolHeading(image,y) {
  let cyan=0;
  for(let py=Math.max(0,y-135);py<y-85;py++) for(let x=45;x<96;x++){
    const i=(py*image.width+x)*4;
    const [r,g,b]=image.data.subarray(i,i+3);
    if (b>110 && b-r>35 && g-r>30) cyan++;
  }
  return cyan>100;
}

function readRoundCards(img,characters,templates) {
  const scale=img.width/950;
  const image=canvasImage(img,0,0,img.width,img.height,950,Math.round(img.height/scale));
  const rows=[];
  let protocol=false;
  for (const [a,b] of teamLines(image,38,101)) {
    const y=Math.round((a+b)/2)+1;
    // The plus sign sits to the left of a fixed-width column of digits.
    let plus=0;
    for (let py=y-9;py<y+15;py++) for (let x=767;x<787;x++) {
      const i=(py*image.width+x)*4;
      if(Math.min(image.data[i],image.data[i+1],image.data[i+2])>155) plus++;
    }
    if (plus<52) continue;
    const index=numberAt(image,38,101,y-22,y+20,'index',roundCardDigits);
    if (hasProtocolHeading(image,y) || (rows.length && index===1 && y-rows.at(-1).y>170)) {
      protocol=true;
      break;
    }
    const members=readMembers(img,characters,templates,scale,[133,221,309],y,80);
    if (!members.some(m=>m.id || m.rover) && !index) continue;
    const score=numberAt(image,789,934,y-19,y+21,'score',roundCardDigits);
    const scoreCrop=canvasImage(img,764*scale,(y-18)*scale,166*scale,39*scale,166,39);
    rows.push({index,score,members,y,scoreCrop});
    if (rows.length>40) throw Error('战报超过 40 支队伍。');
  }
  if (!rows.length) {
    if(protocol) throw Error('仅找到稳态协议，请提供包含奇点扩张队伍的战报。');
    return null;
  }
  const top=rows[0].y-135;
  // Seven-digit totals can be cut off by the report's right edge.
  let clipped=false;
  for(let y=Math.max(0,top);y<top+48;y++){
    if (image.data[(y*image.width+923)*4]>150) clipped=true;
  }
  const total=clipped ? null : numberAt(image,718,929,top,top+48,'total',roundCardDigits);
  return {rows,total,protocol,clipped};
}

export async function recognizeReport(blob, characters) {
  const img=await createImageBitmap(blob);
  try {
    const height=Math.round(img.height*1000/img.width);
    if (img.width<400 || img.width*img.height>36e6 || height>8000) throw Error('请使用清晰、完整的矩阵战报原图。');
    const templates=await portraitTemplates(characters);
    const roundCards=readRoundCards(img,characters,templates);
    if(roundCards) return roundCards;
    const image=canvasImage(img,0,0,img.width,img.height,1000,height);
    const rows=[];
    for (const [a,b] of teamLines(image,77,132)) {
      const y=Math.round((a+b)/2)-2;
      const index=numberAt(image,76,133,y-19,y+21,'index');
      const score=numberAt(image,786,941,y+3,y+41,'score');
      const members=readMembers(img,characters,templates,img.width/1000,[182,300,418],y,88);
      if (!members.some(m=>m.id || m.rover) || (!index && !score && members.some(m=>!m.id))) continue;
      const scale=img.width/1000;
      const scoreCrop=canvasImage(img,786*scale,(y+3)*scale,155*scale,38*scale,155,38);
      rows.push({index,score,members,y,scoreCrop});
      if (rows.length>40) throw Error('战报超过 40 支队伍。');
    }
    if (!rows.length) throw Error('未识别到队伍，请保留战报两侧的队号和加分。');
    const first=rows[0].y;
    const total=numberAt(image,730,940,first-206,first-158,'total');
    return {rows,total};
  } finally {
    img.close();
  }
}

function thumbnail(crop) {
  const canvas=document.createElement('canvas');
  canvas.width=crop.width;
  canvas.height=crop.height;
  canvas.getContext('2d').putImageData(crop,0,0);
  return canvas;
}

export function setupReportScan({characters,choices,seasons,openPlan,checkTeams,apply}) {
  const get=id=>document.getElementById(id);
  const dialog=get('report-scan'), confirm=get('report-confirm');
  const list=get('report-rows'), period=get('report-season'), file=get('report-file');
  const status=get('report-status'), error=get('report-errors'), review=get('report-review');
  const accept=get('report-accept'), locate=get('report-locate');
  const initial=status.textContent;
  const format=n=>n.toLocaleString('zh-CN');
  let generation=0, plan, rows=[], total=null;
  for (const season of seasons) period.add(new Option(season.name,season.id));

  function clear() {
    generation++;
    rows=[];
    total=null;
    list.replaceChildren();
    get('report-summary').textContent='';
    error.textContent='';
    status.textContent=initial;
    accept.checked=false;
    get('report-mismatch').hidden=locate.hidden=true;
    review.disabled=true;
  }

  function validate() {
    review.disabled=true;
    if (!rows.length) return;
    const teams=[];
    let firstProblem, sum=0;
    for (const [i,row] of rows.entries()) {
      const ids=row.slots.map(s=>s.value);
      const value=Number(row.input.value);
      const missing=row.slots.find(s=>!s.value);
      const validScore=row.input.validity.valid;
      if (validScore) sum+=value;
      const problem=missing ?? (!validScore ? row.input : null);
      row.line.classList.toggle('needs-check',Boolean(problem));
      if (problem && !firstProblem) {
        const why=missing ? (missing.selectedOptions[0].textContent || '请选择角色') : '请核对分数';
        firstProblem={input:problem,message:'第 '+(i+1)+' 队，'+why};
      }
      teams.push({characterIds:ids,score:value});
    }
    const mismatch=total!==null && total!==sum;
    get('report-summary').textContent=teams.length+' 队 · 合计 '+format(sum)+' 分'+
      (total===null ? ' · 请与原图累计积分核对' : mismatch ? ' · 战报累计 '+format(total)+' 分' : ' · 与战报累计一致');
    get('report-mismatch').hidden=!mismatch;
    locate.hidden=!firstProblem;
    locate.onclick=()=>firstProblem?.input.focus();
    const problem=firstProblem?.message || checkTeams(teams,period.value) ||
      (mismatch && !accept.checked ? '合计与战报不符，请检查是否漏队或识别有误。' : '');
    error.textContent=problem;
    if (problem) return;
    review.disabled=false;
    return teams;
  }

  function render(result) {
    total=result.total;
    rows=result.rows.map(({members,score,scoreCrop},i)=>{
      const line=document.createElement('div');
      line.className='report-row';
      const number=document.createElement('strong');
      number.textContent=String(i+1).padStart(2,'0');
      line.append(number);
      const slots=members.map(({id,rover,crop},j)=>{
        const slot=document.createElement('label');
        const select=document.createElement('select');
        select.ariaLabel='第'+(i+1)+'队角色'+(j+1);
        select.add(new Option(rover?'请选择漂泊者属性':'请选择角色',''));
        for (const c of choices) {
          if (!rover || c.name.startsWith('漂泊者')) select.add(new Option(c.name,c.id));
        }
        select.value=id;
        select.required=true;
        slot.append(thumbnail(crop),select);
        line.append(slot);
        return select;
      });
      const input=document.createElement('input');
      input.ariaLabel='第'+(i+1)+'队分数';
      input.inputMode='numeric';
      input.maxLength=8;
      input.required=true;
      input.pattern='[1-9][0-9]{0,7}';
      input.placeholder='填写分数';
      input.value=score??'';
      const points=document.createElement('label');
      points.className='report-points';
      points.append(thumbnail(scoreCrop),input);
      line.append(points);
      list.append(line);
      return {slots,input,line};
    });
    const skipped=result.rows.some((r,i)=>r.index!==i+1 || (i && Math.abs(r.y-result.rows[i-1].y-120)>8));
    status.textContent=skipped ? '请核对战报队号是否连续，当前按图片从上到下排列。' :
      '按出场顺序排列。可对照原图修改角色和分数。';
    if (result.protocol) status.textContent+='已跳过稳态协议，仅导入奇点扩张。';
    if (result.clipped) status.textContent+='图中总分末位被截断，请核对各队加分。';
    list.scrollTop=0;
    validate();
  }

  async function read(blob) {
    if (!blob || confirm.open) return;
    clear();
    const ticket=generation;
    status.textContent='正在识别战报…';
    try {
      const result=await recognizeReport(blob,characters);
      if (ticket===generation && dialog.open) render(result);
    } catch (err) {
      if (ticket===generation) { clear(); error.textContent=err.message; }
    }
  }
  get('open-report-scan').onclick=()=>{
    clear();
    plan=openPlan();
    period.value=plan.season;
    get('report-warning').textContent='导入将覆盖当前方案「'+plan.name+'」的 '+plan.count+' 支队伍及分数，请先核对。';
    dialog.showModal();
  };
  get('pick-report').onclick=()=>file.click();
  file.onchange=()=>{read(file.files[0]);file.value='';};
  dialog.addEventListener('paste',event=>{
    const image=[...event.clipboardData.files].find(f=>f.type.startsWith('image/'));
    if (image) { event.preventDefault(); read(image); }
  });
  list.oninput=()=>{accept.checked=false;validate();};
  period.onchange=validate;
  accept.onchange=validate;
  get('close-report').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{clear();plan=null;});
  review.onclick=()=>{
    if (!validate()) return;
    get('report-confirm-description').textContent='将用战报中的 '+rows.length+' 支队伍覆盖「'+plan.name+'」原有的 '+plan.count+' 支队伍及分数。'+
      '血线和体力期次为'+period.selectedOptions[0].text+'。'+get('report-summary').textContent+'。'+
      (period.value!==plan.season && plan.hasMarker ? '切换期次将清除原目标标记。' : '')+'其他方案保留。';
    confirm.showModal();
  };
  get('report-back').onclick=()=>confirm.close();
  get('report-overwrite').onclick=()=>{
    confirm.close();
    const teams=validate();
    if (!teams) return;
    try {
      apply(plan,teams,period.value);
      dialog.close();
    } catch (err) { error.textContent=err.message; }
  };
}
