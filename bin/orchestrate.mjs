// CLI model discovery, typed invocation and resumable workflows. Only user CLI flags read local files.
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import {annotate,checkVoice,prepareSpeech,speechModel} from "./speech.mjs";
import {singingPlan, validateSinging, preflight, uploadMaster, renderSinging} from "./singing.mjs";

const presets = {
  speech: "media:5229ec84a27ffe82", music: "media:e66df0e31755bdd2",
  "digital-human": "media:59c1766122f5589d", chat:"deepseek-v4.1-flash",
  embedding:"text-embedding-3-large", rerank:"bge-reranker-v2-m3",
};
const refs = { image:"image_urls", video:"video_refs", audio:"audio_refs" };
function need(ok, message) {
  if (!ok) throw Object.assign(new Error(message),{code:"invalid_arguments"});
}

export function timeoutSeconds(value = 3600) {
  need(value !== true && Number.isSafeInteger(+value) && +value > 0 && Number.isSafeInteger(+value * 1000),
    "--timeout 应为正整数秒数");
  return +value;
}

// Read a single receipt until it settles. Expiring a local wait must never
// look like a successful download or cause a second generation request.
export async function waitForJob({id, read, initial, timeout, event, speech=false, state, now=Date.now, sleep=delay}) {
  const start=now(), deadline=start+timeoutSeconds(timeout)*1000;
  let ms=1200, job=initial, nextNotice=start, lastStatus;
  for (;;) {
    job ??= await read(id);
    const status=job.status;
    if (["completed","failed","cancelled","canceled"].includes(status)) return job;
    const time=now();
    const info={generation_id:id,status,elapsed_seconds:Math.floor((time-start)/1000)};
    if (status!==lastStatus || time>=nextNotice || time>=deadline) {
      event({event:"generation_waiting",...info});
      nextNotice=time+60000;
      lastStatus=status;
    }
    if (time>=deadline) {
      const action=state ? "使用原状态文件执行 flow resume" : "使用原任务编号执行 generation wait";
      throw Object.assign(new Error("本地等待超时，任务尚未结束。请"+action+"，不要重复提交。"),
        {code:"generation_pending",details:{...info,...(state?{state}:{})}});
    }
    await sleep(Math.min(ms,deadline-time));
    job=await read(id);
    ms=speech && now()-start<15000 ? 1200 : Math.min(9000,ms*1.4);
  }
}

function jsonFile(file) {
  return JSON.parse(fs.readFileSync(file,"utf8").replace(/^\uFEFF/,""));
}
const object = v => v && typeof v === "object" && !Array.isArray(v);
const array = v => v == null ? [] : Array.isArray(v) ? v : [v];
const money = v => { need(v!==true && v!=="" && Number.isFinite(+v) && +v>=0,"请填写有效的单次媒体积分上限"); return +v; };
function save(file,value,first=false) {
  const tmp=file+"."+crypto.randomUUID()+".tmp";
  fs.writeFileSync(tmp,JSON.stringify(value,null,2)+"\n",{flag:"wx",mode:0o600});
  try {
    if(first) fs.linkSync(tmp,file);
    else fs.renameSync(tmp,file);
  } finally { if(fs.existsSync(tmp)) fs.unlinkSync(tmp); }
}
function infer(prompt,files) {
  if (/(演唱|唱歌|歌唱|唱这首|歌曲.{0,12}(口型|嘴型|唇形)|逐字.{0,8}(口型|嘴型|唇形)|singing|sing along)/i.test(prompt) && (files.audio?.length||/口型|嘴型|唇形|lip.?sync/i.test(prompt))) return "singing";
  if (/数字人|对口型|口播|talking (?:head|avatar)|lip[ -]?sync/i.test(prompt)) return "digital-human";
  if (/视频|短片|广告片|动画|video|movie/i.test(prompt)) return "video";
  if (/配音|朗读|语音合成|tts|speech/i.test(prompt)) return "speech";
  if (/配乐|音乐|歌曲|music|song/i.test(prompt)) return "music";
  if (/图片|画一|画个|海报|插画|生图|照片|image|poster/i.test(prompt)) return "image";
  return "chat";
}
const allowed = new Set(["image","video","music","speech","chat","digital-human","singing"]);
export function planFor(prompt,kind,files={},options={}) {
  kind ||= infer(prompt,files);
  if(kind==="singing")return singingPlan(prompt,files,options);
  need(typeof prompt==="string" && prompt.trim(),"请填写 --prompt");
  need(allowed.has(kind),"请指定 image、video、speech、music、chat、singing 或 digital-human。其他模型可用 --plan 指定。");
  const steps=[];
  const add=(id,type,more={})=>steps.push({id,type,model:options[type]||presets[type]||"auto",...more});
  const image=files.image?.[0], sound=files.audio?.[0];
  if(kind==="digital-human"){
    if(!options.script && !sound) add("script","chat",{prompt:"只写一段 40 至 80 字的中文口播台词，直接输出朗读文字，无标题、时间码和舞台说明。需求："+prompt});
    if(!image) add("portrait","image",{prompt:"为以下主题设计一位原创成年虚拟主播，正面自然半身像，口部无遮挡，干净背景，无文字："+prompt,aspect_ratio:"9:16"});
    if(!sound) add("voice","speech",{prompt:options.script||"{{script.text}}",params:options.voice?{voice:options.voice}:{}});
    add("present","digital-human",{prompt:"自然口播，直视镜头，口型同步，画面无文字、字幕和水印。",
      image_urls:[image||"{{portrait.job}}"],audio_refs:[sound||"{{voice.job}}"],resolution:options.resolution||"720p"});
  }else if(kind==="video" && !image && !files.video?.length && /先.*(?:画|图)|分镜图|首帧|图生视频|storyboard/i.test(prompt)){
    add("frame","image",{prompt:"设计本片第一帧，无文字。"+prompt});
    add("video","video",{prompt,mode:"first",image_urls:["{{frame.job}}"]});
  }else{
    add("result",kind,{prompt});
    for(const [k,field] of Object.entries(refs)) if(files[k]?.length) steps[0][field]=files[k];
  }
  const last=steps.at(-1);
  if(options.model) last.model=options.model;
  for (const k of ["duration","aspect_ratio","resolution","quality","strategy","max_points"])
    if(options[k]!=null && !(k==="max_points" && kind==="chat")) last[k]=options[k];
  if(kind==="speech"&&options.voice) last.params={voice:options.voice};
  return {version:1,steps};
}

const refPattern=/\{\{([a-z][a-z0-9_-]{0,39})\.(job|text|id)\}\}/gi;
export function validatePlan(plan) {
  need(plan?.version===1 && Array.isArray(plan.steps) && plan.steps.length>0 && plan.steps.length<=32,"计划需包含 version: 1 和 1–32 个步骤。");
  const seen=new Map();
  for(const step of plan.steps) {
    need(object(step) && typeof step.id==="string" && /^[a-z][a-z0-9_-]{0,39}$/i.test(step.id) && !seen.has(step.id),"步骤 id 无效或重复");
    need(typeof step.model==="string" && step.model.trim(),"请指定每一步的 model 或 auto");
    need(step.model!=="auto" || allowed.has(step.type),"auto 需要有效的 type");
    need(!step.params || object(step.params),"params 应为对象");
    for (const k of Object.keys(step)) need(["id","model","type","prompt","params","mode","variant","duration","resolution","aspect_ratio","strategy","quality","max_points","image_urls","audio_refs","video_refs","source_job","options","messages","refine_model"].includes(k),"不支持的步骤字段 "+k);
    need(step.refine_model==null||step.type==="singing","只有演唱流程支持口型校正模型");
    if(step.type==="singing") validateSinging(step,step===plan.steps.at(-1));
    const raw=JSON.stringify(step);
    for (const [_,id,key] of raw.matchAll(refPattern)) {
      need(seen.has(id),"步骤只能引用前置结果："+id);
      if(seen.get(id)==="chat") need(key==="text","对话结果请使用 .text");
    }
    need(!raw.replace(refPattern,"").includes("{{"),"无效的步骤引用");
    seen.set(step.id,step.type);
  }
  return plan;
}
export function expand(value,done) {
  if(Array.isArray(value)) return value.map(v=>expand(v,done));
  if(object(value)) return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,expand(v,done)]));
  if(typeof value!=="string") return value;
  return value.replace(refPattern,(_,id,key)=>{
    const field=done[id]?.[key];
    need(typeof field==="string" && field.length,"步骤 "+id+" 没有可用的 "+key);
    return field;
  });
}
export function filterModels(models, flags) {
  const q=String(flags.q||"").trim().toLowerCase();
  return models.filter(m=>{
    const tags=[m.task_type,...array(m.task_types),...array(m.modes)];
    if(flags.task && !tags.includes(flags.task)) return false;
    return !q || [m.id,m.alias,m.name,m.category,m.description,...array(m.tags),...array(m.aliases),...tags]
      .some(v=>typeof v==="string" && v.toLowerCase().includes(q));
  });
}
export async function orchestrate({cmd,sub,flags:f,lists,pos,ctx,http,upload,out,event,download}) {
  const root=ctx.site+"/agent-studio/api/cli/tools/";
  const api=async (route,body)=>JSON.parse((await http(body?"POST":"GET",root+route,ctx.token,body)).text);
  const catalog=async()=>api("models"+(f.type?"?type="+encodeURIComponent(f.type):""));
  const get=async id=>api("models/"+encodeURIComponent(id)+(sub==="get"&&f.type?"?type="+encodeURIComponent(f.type):""));
  const meta=new Map();
  async function detail(id,variant) {
    id=speechModel(id);
    if(!meta.has(id)) meta.set(id,await get(id));
    const m=meta.get(id);
    if(!variant) return m;
    const hits=(m.variants||[]).filter(v=>[v.id,v.label,v.type].includes(variant));
    need(hits.length===1,"请用 model get 查看 variants 并指定唯一的 --variant");
    return detail(hits[0].id);
  }
  async function chat(body) {
    const params=body.params||{};
    const messages=body.messages||params.messages||[{role:"user",content:body.prompt}];
    need(Array.isArray(messages)&&messages.length && (body.prompt||body.messages||params.messages),"缺少对话内容");
    const result=await api("chat",{...params,messages,model:body.model,strategy:body.strategy,stream:false});
    const answer=result.choices?.[0]?.message;
    need(answer && (answer.content || answer.tool_calls),"对话未返回内容");
    return result;
  }
  async function select(body) {
    if (body.model && body.model!=="auto") return body;
    if(presets[body.type]) return {...body,model:presets[body.type]};
    need(["image","video"].includes(body.type),"请用 --type 指定任务类型，或提供 --model");
    need(!body.video_refs?.length && !body.audio_refs?.length,"使用视频或音频参考时请明确指定模型及其模式");
    const pick=await api("models/pick",{...body,kind:body.type});
    need(pick.model_id,"没有可用模型");
    event({event:"model_selected",...pick});
    return {...body,model:pick.model_id,mode:body.mode||pick.mode};
  }
  const timeout=timeoutSeconds(f.timeout);
  async function runStep(step,record={},persist=()=>{},sync=true) {
    let result;
    const b=record.selected||await select(step);
    if(cmd==="flow" && !record.started) prepareSpeech(b,{});
    const m=await detail(b.model,b.variant);
    const params={...b.params};
    const type=m.type;
    if (b.image_urls?.length && type==="chat") need(m.vision,"请选择支持图片输入的对话模型");
    if (b.max_points!=null) money(b.max_points);
    if (b.type && !["speech","music","digital-human"].includes(b.type)) need(type===b.type,"模型类型与任务不符："+m.name);
    if(["speech","music"].includes(b.type)) need(type==="audio","请选择音频模型");
    if(b.type==="digital-human") need(m.task_type==="digital-human","请选择数字人对口型模型");
    if(type==="chat" || type==="embedding" || type==="rerank") {
      need(!record.started,"同步调用结果未确认，已暂停，避免重复计费。请先检查账号调用记录。");
      need(b.max_points==null,"max_points 仅用于媒体生成");
      record.started=true;persist();
      if(type==="chat") {
        let messages=b.messages||params.messages;
        if(!messages && b.image_urls?.length) messages=[{role:"user",content:[{type:"text",text:b.prompt},...b.image_urls.map(url=>({type:"image_url",image_url:{url}}))]}];
        result=await chat({...b,messages,model:m.id});
      }else {
        const embedding=type==="embedding";
        const input=embedding?{input:params.input||[b.prompt]}:{query:b.prompt,documents:params.documents};
        result=await api("vector/"+(embedding?"embed":"rerank"),{...input,...params,model:m.id});
      }
      return {model:m.id,type,text:result.choices?.[0]?.message?.content,result};
    }
    if(record.started && !record.id) {
      const recovered=await api("generations/requests/"+encodeURIComponent(record.request_id));
      record.id=recovered.id;persist();
    }
    if(!record.id) {
      checkVoice(m,params);
      const request_id=record.request_id||f.request||b.request_id||crypto.randomUUID();
      record.request_id=request_id;
      const {id,quality,variant,model_id,type:taskType,...rest}=b;
      const body={...rest,model:m.id,modality:type,params,request_id};
      if (b.type==="speech" && m.id===presets.speech) params.voice ||= "Aoede";
      if(!m.schema_form && !body.mode && body.image_urls?.length && !m.modes?.includes("refs"))
        body.mode=type==="image"?"edit":body.image_urls.length===2?"frames":"first";
      record.selected=b;
      record.started=true;
      persist();
      event({event:"generation_submitting",model:m.id,request_id});
      result=await api("generations",body);
      need(result.id,"未获取到任务编号，请按 request_id 查询");
      record.id=result.id;persist();
      event({event:"generation_accepted",request_id,generation_id:result.id});
    }
    if(!result || sync) result=await waitForJob({
      id:record.id,initial:result,timeout,speech:m.task_type==="text-to-speech",
      state:cmd==="flow"?filename:undefined,read:id=>api("jobs/"+encodeURIComponent(id)),
      event:notice=>{
        if (cmd==="flow") {
          record.last_status=notice.status;
          record.checked_at=new Date().toISOString();
          persist();
        }
        event(notice);
      }
    });
    if(["failed","cancelled","canceled"].includes(result.status)) {
      record.last_status=result.status;
      record.checked_at=new Date().toISOString();
      persist();
      throw new Error(result.error||"生成失败："+record.id);
    }
    return {type,model:m.id,id:record.id,job:"job:"+record.id,result};
  }

  async function downloadJob(row,text) {
    if(!f.out) return;
    need(row.id && row.result.status==="completed","只有已完成的媒体任务可以下载");
    const data=await http("GET",root+"jobs/"+encodeURIComponent(row.id)+"/file",ctx.token);
    row.result.saved_to=download(data.bytes,String(f.out),f.force===true).path;
    if(row.type==="audio") annotate(row.result,f,text,download);
  }
  if(cmd==="flow" && f.srt) throw new Error("流程生成后请用 speech subtitles 单独导出字幕");
  if (cmd==="flow" && sub==="status") {
    need(typeof f.state==="string","请指定 --state");
    const state=jsonFile(f.state);
    validatePlan(state.plan);
    const last=state.plan.steps.at(-1);
    if(last.type==="singing"){
      preflight(last,files,f.out,state.sources);
      delete state.done[last.id];
    }
    const steps=state.plan.steps.map(s=>{
      const r=state.records[s.id], finished=state.done[s.id];
      return {step:s.id,model:finished?.model||r?.selected?.model||s.model,id:r?.id,request_id:r?.request_id,
        ...(r?.parts?{segments:r.parts.filter(p=>p?.done).length,total:r.cuts.length-1}:{}),
        ...(r?.checked_at && !finished?{checked_at:r.checked_at}:{}),
        status:finished?"completed":r?.parts?"processing":r?.last_status||(r?.id?"accepted":r?.started?"unconfirmed":"pending")};
    });
    return out({completed:steps.every(s=>s.status==="completed"),steps});
  }
  if(sub==="list"){
    const data=await catalog();
    data.models=filterModels(data.models,f);
    data.count=data.models.length;
    if(f.summary) return out({count:data.count,types:data.models.reduce((a,m)=>{a[m.type]=(a[m.type]||0)+1;return a;},{})});
    return out(data);
  }
  if(sub==="get"){
    const id=f.model||pos[0];need(typeof id==="string" && id,"请指定模型");
    return out(await detail(id,f.variant));
  }
  if(f.out && f.state && path.resolve(f.out)===path.resolve(f.state)) throw new Error("状态文件与输出文件不能相同");
  if(f.out && fs.existsSync(f.out) && f.force!==true) throw new Error("输出文件已存在，请更换路径或使用 --force");
  const raw=f.input?jsonFile(f.input):{};
  need(object(raw),"--input 需要 JSON 对象");
  const prompt=f.prompt||pos.join(" ").trim()||raw.prompt;
  const opts={};
  for(const k of ["model","mode","quality","strategy","resolution","variant","script","voice","aspect-ratio","chat-model","image-model","speech-model","video-model"]){
    if(f[k]!=null) opts[k.replace("-model","").replace("-","_")]=f[k];
  }
  if(f["refine-model"]!=null)opts.refine_model=f["refine-model"];
  if(f.duration!=null) {
    need(Number.isInteger(+f.duration) && +f.duration>0,"无效的时长");
    opts.duration=+f.duration;
  }
  if(f["max-points"]!=null) opts.max_points=money(f["max-points"]);
  const files=Object.fromEntries(Object.keys(refs).map(k=>[k,lists[k]||[]]));
  const uploads=new Map();
  async function local(v){
    if(typeof v!=="string" || !v || /^(?:https?:|data:|job:)/i.test(v)) return v;
    if(!uploads.has(v)) uploads.set(v,await upload(ctx,"input",v));
    const url=uploads.get(v);
    need(url!==v,"素材文件不存在："+v);
    return url;
  }
  if(cmd!=="flow"){
    const params=f["params-file"]?jsonFile(f["params-file"]):f["params-json"]?JSON.parse(f["params-json"]):raw.params||{};
    need(object(params),"params 必须是 JSON 对象");
    const body={...raw,...opts,params,prompt,model:f.model||raw.model||raw.model_id||"auto",type:f.type||raw.type||raw.modality};
    for(const [k,list] of Object.entries(files)){
      if(list.length) body[refs[k]]=await Promise.all(list.map(local));
    }
    if(sub==="pick"){
      if(body.model!=="auto" || presets[body.type]) return out(await detail(body.model==="auto"?presets[body.type]:body.model));
      return out(await api("models/pick",{...body,kind:body.type}));
    }
    if(lists.file?.length){
      need(body.model!=="auto","--file 需要指定模型");
      const spec=await detail(body.model,body.variant);
      for(const item of lists.file) {
        const i=item.indexOf("="), field=item.slice(0,i);
        need(i>0 && Object.hasOwn(spec.media_fields||{},field),"请按 model get 的 media_fields 使用 --file 字段=路径");
        need(item.length>i+1,"请提供素材路径");
        const val=await local(item.slice(i+1));
        if(spec.schema.properties[field].type==="array") (params[field]??=[]).push(val);
        else {need(params[field]==null,"单文件字段不能重复："+field);params[field]=val;}
      }
    }
    if(body.type==="speech" && (!body.model||body.model==="auto") && f.voice) params.voice=f.voice;
    prepareSpeech(body,f);
    if(f["dry-run"]){
      const selected=await select(body);
      const spec=await detail(selected.model,selected.variant);
      checkVoice(spec,selected.params);
      return out({model:spec.id,type:spec.type,request:selected,required:spec.schema?.required||[],submitted:false});
    }
    const row=await runStep(body,{},()=>{},!!(f.wait||f.out));
    await downloadJob(row,params.text);
    return out(row.result);
  }

  const filename=f.state ? path.resolve(f.state) : path.resolve("wingmuse-"+crypto.randomUUID()+".json");
  const resume=sub==="resume";
  const parallel=Number(f.parallel||1);
  need(Number.isInteger(parallel)&&parallel>=1&&parallel<=4,"--parallel 支持 1 至 4");
  need(sub==="plan" || !f["dry-run"],"预览请使用 flow plan");
  need(["run","plan","resume"].includes(sub),"请使用 flow plan、flow run 或 flow resume");
  if(sub!=="plan") need(f.yes===true,"执行流程需要 --yes，先用 flow plan 查看步骤。");
  if(resume) need(f.state,"请指定 --state");
  if(!resume && sub==="run") need(!fs.existsSync(filename),"状态文件已存在，请使用 flow resume 或换一个文件名。");
  let state;
  if(resume){
    state=jsonFile(filename);
    need(state.site===ctx.site && state.agent===ctx.agent && state.scope===crypto.createHash("sha256").update(ctx.token).digest("hex"),"请使用原智能体和账号恢复任务");
    validatePlan(state.plan);
    const last=state.plan.steps.at(-1);
    if(last.type==="singing"){
      preflight(last,files,f.out,state.sources);
      delete state.done[last.id];
    }
  }else{
    let plan;
    if(f.plan) {
      plan=validatePlan(jsonFile(f.plan));
    }else{
      let kind=f.type, brief=prompt;
      if(!kind && infer(prompt,files)==="singing")kind="singing";
      if(f.ai && kind!=="singing"){
        need(prompt,"请提供需求描述");
        const r=await chat({model:opts.chat||presets.chat,prompt:"将需求拆解为可执行的创作简报，只输出 JSON {type,brief,script}。type 只能是 image,video,music,speech,chat,digital-human,singing。按歌曲人声逐字同步演唱选 singing。brief 保留用户的内容、画幅和约束；口播或配音时给出自然朗读的 script，数字人限制在 80 字内。不要返回命令、路径、链接或模板。需求："+prompt});
        const text=r.choices[0].message.content.trim().replace(/^.{0,3}json\s*/i,"").replace(/^\x60{3}\s*|\s*\x60{3}$/g,"");
        const parsed=JSON.parse(text);
        need(allowed.has(parsed.type) && typeof parsed.brief==="string","规划结果格式有误");
        kind ||= parsed.type;brief=parsed.brief;
        if(typeof parsed.script==="string") opts.script ||= parsed.script;
        if(kind==="speech") brief=opts.script||brief;
      }
      const bindings={};
      for(const [k,list] of Object.entries(files)) bindings[k]=list.map((v,i)=>kind==="singing" && /^job:[a-f0-9]{32}$/i.test(v)?v:"input:"+k+":"+i);
      plan=planFor(brief,kind,bindings,opts);
      for(const step of plan.steps) if(step.type==="speech") prepareSpeech(step,f);
      validatePlan(plan);
    }
    if(sub==="plan"){
      if(f.output) save(f.output,plan,true);
      return out(plan);
    }
    const last=plan.steps.at(-1), singing=last.type==="singing";
    let sources;
    if(singing){
      sources=preflight(last,files,f.out);
      const spec=await detail(last.model,last.variant);
      need(!last.video_refs || !last.image_urls,"演唱只使用一种画面输入");
      if(last.refine_model){
        const refinement=await detail(last.refine_model);
        const media=Object.values(refinement.media_fields||{});
        need(refinement.task_type==="digital-human" && media.includes("audio") && media.includes("video"),"校正模型需要同时支持原唱和视频。");
      }
      const kinds=Object.values(spec.media_fields||{});
      need(spec.task_type==="digital-human" && kinds.includes("audio") && kinds.includes(last.video_refs?.length?"video":"image"),"模型不支持本次演唱画面和人声，请检查 model get。");
    }
    const bound={};
    const inputs=JSON.stringify(singing ? [...plan.steps.slice(0,-1),last.image_urls] : plan.steps);
    for(const [k,list] of Object.entries(files)) for(const [i,v] of list.entries()){
      const name="input:"+k+":"+i;
      if(inputs.includes(JSON.stringify(name))) bound[name]=singing && k==="audio" && name===last.audio_refs[0]?await uploadMaster(v,local):await local(v);
    }
    const bind=v=>{
      if(Array.isArray(v)) return v.map(bind);
      if(object(v)) return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,bind(x)]));
      if(typeof v==="string" && /^input:(image|video|audio):\d+$/.test(v)){
        need(bound[v],"缺少素材 "+v+"，请在执行时再次传入对应素材参数");
        return bound[v];
      }
      return v;
    };
    const boundPlan=singing ? {...plan,steps:[...plan.steps.slice(0,-1).map(bind),{...last,...(last.image_urls?{image_urls:bind(last.image_urls)}:{})}]} : bind(plan);
    state={site:ctx.site,agent:ctx.agent,scope:crypto.createHash("sha256").update(ctx.token).digest("hex"),plan:boundPlan,records:{},done:{},sources};
    if(opts.max_points!=null) state.max_points=opts.max_points;
    save(filename,state,true);
  }
  event({event:"flow_started",state:filename,steps:state.plan.steps.length});
  const persist=()=>save(filename,state);
  const execute=async step=>{
    if(Object.hasOwn(state.done,step.id)) return;
    const record=state.records[step.id]??={request_id:crypto.randomUUID()};
    const body=expand(step,state.done);
    if(state.max_points!=null && !["chat","embedding","rerank"].includes(body.type))
      body.max_points=Math.min(state.max_points,body.max_points??Infinity);
    event({event:"step_started",step:step.id,request_id:record.request_id});
    const row=body.type==="singing"?await renderSinging({step:body,files,record,persist,
      fetchJob:async id=>(await http("GET",root+"jobs/"+encodeURIComponent(id)+"/file",ctx.token)).bytes,
      local,runStep,download,out:f.out,force:f.force===true,event,parallel}):await runStep(body,record,persist);
    state.done[step.id]=row;
    persist();
    event({event:"step_completed",step:step.id,model:row.model,id:row.id});
  };
  // All dependencies point backwards. Never dispatch downstream work before all its inputs are durable.
  while(true) {
    const pending=state.plan.steps.filter(s=>!Object.hasOwn(state.done,s.id));
    if(!pending.length) break;
    const ready=pending.filter(s=>Array.from(JSON.stringify(s).matchAll(refPattern)).every(([,id])=>Object.hasOwn(state.done,id)));
    need(ready.length,"流程缺少前置结果");
    const batch=await Promise.allSettled(ready.slice(0,parallel).map(execute));
    const failure=batch.find(r=>r.status==="rejected");
    if(failure) throw failure.reason;
  }
  const last=state.done[state.plan.steps.at(-1).id];
  if(last.type!=="singing")await downloadJob(last);
  out({status:"completed",state:filename,steps:state.plan.steps.map(s=>({step:s.id,model:state.done[s.id].model,id:state.done[s.id].id})),result:last.result});
}
