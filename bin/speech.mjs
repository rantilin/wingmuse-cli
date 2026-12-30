import fs from "node:fs";
import path from "node:path";
import {safe,seconds,tool} from "./singing.mjs";

const seedId="media:8fe4f80537e18890";
const requireValue=(ok,msg)=>{if(!ok) throw new Error(msg)};
export function speechModel(id) {
  return /^(?:doubao-tts-3[.-]0|seed-speech-tts-3\.0|seed speech tts 3\.0|豆包 ?语音合成 ?3\.0)$/i.test(id)?seedId:id;
}

function script(f) {
  requireValue(!(f.text!=null && f["text-file"]!=null),"--text 与 --text-file 只能选一个");
  if(f["text-file"]!=null) {
    requireValue(typeof f["text-file"]==="string","请指定台词文件");
    return fs.readFileSync(f["text-file"],"utf8").replace(/^\uFEFF/,"").trim();
  }
  return f.text;
}
function validScript(s) {
  requireValue(typeof s==="string" && s.trim() && s.length<=10000 && !s.includes("\0"),"请输入 1 至 10000 字的台词");
  return s;
}
export function prepareSpeech(body,f) {
  body.model=speechModel(body.model);
  if(body.model!==seedId) {
    requireValue(!f.srt && !f["dialect-boost"] && !f["text-file"] && !f["language-code"] && !f["voice-instruction"],
      "这些语音选项需要指定 --model doubao-tts-3.0");
    return;
  }
  const p=body.params??={};
  requireValue(typeof p==="object" && !Array.isArray(p),"params 必须是 JSON 对象");
  for(const field of ["text","voice","language","speed","volume","pitch","sample_rate","output_format","voice_instruction","language_code","instructions","response_format","dialect_boost","enable_subtitle"]) {
    if(body[field]!=null) {p[field]??=body[field];delete body[field]}
    const flag=field.replaceAll("_","-");
    if(f[flag]!=null) {
      requireValue(typeof f[flag]==="string" && f[flag].trim() || ["dialect_boost","enable_subtitle"].includes(field),"请指定 --"+flag+" 的值");
      p[field]=f[flag];
    }
  }
  for(const [alias,key] of Object.entries({language_code:"language",instructions:"voice_instruction",response_format:"output_format"})) {
    if(p[alias]==null) continue;
    requireValue(p[key]==null || p[key]===p[alias],"参数冲突 "+alias+" / "+key);
    p[key]=p[alias];delete p[alias];
  }
  if(["四川话","四川方言","成都话"].includes(p.language)) p.language="zh-CN-x-sichuan";
  for(const key of ["speed","sample_rate","pitch","volume"]) {
    if(p[key]==null) continue;
    if(typeof p[key]==="string" && p[key].trim()) p[key]=Number(p[key]);
    requireValue(Number.isFinite(p[key]),key+" 必须为数字");
  }
  if(p.dialect_boost!=null) {
    requireValue(typeof p.dialect_boost==="boolean","dialect_boost 需要布尔值");
    if(p.dialect_boost) {
      requireValue(p.language==="zh-CN-x-sichuan","方言强化目前仅支持四川话");
      p.voice_instruction=["用地道的四川话，保持自然的本地语调。",p.voice_instruction].filter(Boolean).join("\n");
    }
    delete p.dialect_boost;
  }
  if(p.enable_subtitle!=null) {
    requireValue(p.enable_subtitle===false || p.enable_subtitle===true && f.srt,"请用 --out 音频路径 --srt 字幕路径 导出字幕");
    delete p.enable_subtitle;
  }
  const text=script(f)??p.text??p.prompt??body.prompt;
  if(f["text-file"]!=null && p.text!=null) requireValue(p.text===text,"文件台词与 text 冲突");
  validScript(text);
  requireValue([p.prompt,body.prompt].every(t=>!t||t===text),"台词与 prompt 冲突，请只指定一份原文");
  p.text=text;delete p.prompt;delete body.prompt;
  if(f.srt!=null) preflight(f.out,f.srt,text,f);
  else if(f.out!=null) checkOutput(f.out,f);
}
export function checkVoice(spec,p) {
  if(spec.id!==seedId) return;
  validScript(p.text);
  for(const [key,prop] of Object.entries(spec.schema?.properties||{})) {
    const v=p[key];
    if(v==null) continue;
    if(prop.enum) requireValue(prop.enum.includes(v),key+" 不在该模型的可用选项中，请用 model get 查看");
    if(prop.type==="integer") requireValue(Number.isInteger(v),key+" 需要整数");
    requireValue(!(v<prop.minimum || v>prop.maximum),key+" 超出模型范围");
  }
}

function checkOutput(file,f) {
  requireValue(typeof file==="string" && file.trim(),"请指定输出文件");
  requireValue(!fs.existsSync(file) || f.force===true && fs.lstatSync(file).isFile(),"文件已存在，请换路径或使用 --force "+file);
}
function preflight(audio,srt,text,f,offline=false) {
  validScript(text);
  requireValue(typeof audio==="string" && audio && typeof srt==="string" && /\.srt$/i.test(srt),"请指定音频路径和 .srt 字幕路径");
  const paths=[audio,srt,f["text-file"],f.input,f["params-file"]].filter(Boolean).map(v=>path.resolve(v));
  requireValue(new Set(paths).size===paths.length,"音频、字幕和输入文件必须使用不同路径");
  checkOutput(srt,f);
  if(!offline) checkOutput(audio,f);
  tool("ffmpeg",["-version"]);tool("ffprobe",["-version"]);
}

const weight=s=>Math.max(1,[...s.replace(/[\s\p{P}]/gu,"")].length);
function phrases(text) {
  const lines=[];
  for(const line of text.trim().split(/\r?\n/)) {
    let part="";
    for(const token of line.trim().split(/(?<=[，、,。？！!?；;：…])/u)) {
      if(!token) continue;
      if(part && weight(part)+weight(token)>17) {lines.push(part);part=""}
      part+=token;
      while([...part].length>24) {
        const chars=[...part], end=Math.min(18,Math.floor(chars.length/2));
        lines.push(chars.slice(0,end).join(""));part=chars.slice(end).join("");
      }
      if(/[。？！!?；;]$/u.test(token) && weight(part)>=4) {lines.push(part);part=""}
    }
    if(part) lines.push(part);
  }
  return lines;
}

// Use active speech time instead of elapsed time, so long pauses do not consume words.
// Choose cuts near quiet intervals, reserving screen time for all remaining lines.
export function align(text,pcm,duration) {
  const end=Math.round(duration*1000);
  requireValue(end>0 && end<=3600000 && pcm.length>=2,"音频时长须在 1 小时以内");
  let lines=phrases(validScript(text));
  const stride=Math.ceil(lines.length/Math.max(1,Math.floor(end/550)));
  if(stride>1) lines=lines.flatMap((_,i)=>i%stride?[]:[lines.slice(i,i+stride).join("")]);
  const rms=[];
  for(let i=0;i<pcm.length;i+=320) {
    let sum=0;
    for(let j=i;j<Math.min(i+320,pcm.length-1);j+=2) sum+=pcm.readInt16LE(j)**2;
    rms.push(Math.sqrt(sum/160));
  }
  const gate=Math.max(12,rms.reduce((m,x)=>Math.max(m,x),0)*.035);
  const clock=[0],gaps=[];
  let quiet=0;
  for(const level of rms) {
    const i=clock.length-1;
    if(level<gate) quiet++;
    else {
      if(quiet>=3) gaps.push({at:i*20-60,length:quiet*20,initial:i===quiet});
      quiet=0;
    }
    clock.push(clock[i]+(level>=gate?20:1));
  }

  // Find a sequence of cuts jointly. A single slow phrase should not push
  // all later lines into the next pause. Include a fallback for continuous speech.
  const weights=lines.map(weight), total=weights.reduce((a,b)=>a+b,0);
  const min=Math.min(550,Math.floor(end/lines.length));
  const first=gaps[0]?.initial?Math.min(gaps[0].at,end-min*lines.length):0;
  let states=[{at:first,active:0,cost:0}],used=0,frame=0,gap=0,fallback=first;
  for(let i=0;i<lines.length;i++) {
    used+=weights[i];
    const target=clock.at(-1)*used/total, expected=clock.at(-1)*weights[i]/total;
    while(frame<rms.length && clock[frame]<target) frame++;
    const left=first+min*(i+1),right=end-(lines.length-i-1)*min;
    // Keep a feasible path even across a rapid run of very short phrases without pauses.
    const nominal=Math.max(fallback+min,Math.min(right,frame*20));
    fallback=nominal;
    const candidates=[{at:nominal,length:0}];
    while(gap<gaps.length && (gaps[gap].at<left || gaps[gap].at<nominal-3000)) gap++;
    for(let j=gap;j<gaps.length && gaps[j].at<=Math.min(right,nominal+3000);j++)
      candidates.push(gaps[j]);
    const next=[];
    for(const {at,length} of i===lines.length-1?[{at:end,length:0}]:candidates) {
      const active=at===end?clock.at(-1):clock[Math.min(rms.length,Math.floor(at/20))];
      const penalty=((active-target)/3000)**2+5/(1+length/90);
      let best;
      for(const prev of states) {
        if(at-prev.at<min) continue;
        const drift=(active-prev.active-expected)/(200+.2*expected);
        const cost=prev.cost+penalty+drift*drift;
        if(!best || cost<best.cost) best={at,active,cost,prev};
      }
      if(best) next.push(best);
    }
    states=next;
  }
  let node=states[0];
  return lines.map((_,i)=>{
    const cue={start:node.prev.at,end:node.at,text:lines[lines.length-1-i]};
    node=node.prev;return cue;
  }).reverse();
}
const stamp=ms=>new Date(ms).toISOString().slice(11,23).replace(".",",");
export function subtitles(file,text,out,save,force=false) {
  const audio=path.resolve(file), duration=seconds(audio,"a");
  requireValue(duration<=3600,"字幕仅支持 1 小时以内的音频");
  const pcm=tool("ffmpeg",["-nostdin","-v","error",...safe,"-i",audio,"-map","0:a:0","-ar","8000","-ac","1","-f","s16le","pipe:1"],60*1024*1024);
  const cues=align(text,pcm,duration);
  const content=cues.map(({start,end,text},i)=>[i+1,stamp(start)+" --> "+stamp(end),text].join("\n")).join("\n\n")+"\n";
  return {duration_seconds:duration,subtitle_path:save(Buffer.from(content),out,force).path,subtitle_count:cues.length,alignment:"estimated_waveform"};
}
export function offline(f,save) {
  const text=script(f);
  preflight(f.audio,f.out,text,f,true);
  return subtitles(f.audio,text,f.out,save,f.force===true);
}
export function annotate(job,f,text,save) {
  if(f.srt) {
    try {Object.assign(job,subtitles(job.saved_to,text,f.srt,save,f.force===true))}
    catch(err) {throw new Error("音频已保存至 "+job.saved_to+"，请用 speech subtitles 补字幕，无需重新生成。"+err.message)}
  }
  else if(job.kind==="audio" || job.modality==="audio" || speechModel(job.model)===seedId) {
    try {job.duration_seconds=seconds(job.saved_to,"a")} catch {return} // ffprobe is optional on plain downloads.
  }
  if(job.duration_seconds>0) job.duration=job.duration_seconds;
}
export function recoverScript(f) {
  if(!f.srt) return;
  const text=script(f);
  preflight(f.out,f.srt,text,f);
  return text;
}
