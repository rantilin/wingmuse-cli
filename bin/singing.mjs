// Singing videos use the original music clock. Only CLI-supplied local paths and owned job files can be opened.
import {spawnSync} from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";

const portraitModel="media:59c1766122f5589d";
const videoModel="media:5a1a7c8574f3f77b";
const isolateModel="media:b32240d082b08586";
const requireValue=(ok,why)=>{if(!ok)throw new Error(why)};
const round=n=>Math.round(n*1000)/1000;
const guidance="正面自然演唱，按人声逐字同步唇形，跟随起音、韵母、拖音、停顿和呼吸。间奏自然闭嘴，嘴唇清晰无遮挡。无文字、字幕和水印。";
export function singingPlan(prompt,files,opts) {
  const [audio,stem]=files.audio||[], image=files.image?.[0],video=files.video?.[0];
  requireValue(audio && files.audio.length<=2,"演唱需要 --audio 原曲，可再传一次 --audio 对齐的纯人声。");
  requireValue((files.image?.length||0)+(files.video?.length||0)===1,"请提供一张 --image 演唱形象或一段 --video 单人正脸视频。");
  requireValue(!video || !opts.refine_model,"已有视频时请用 --model 指定校正模型。");
  requireValue(!opts.duration,"演唱按歌曲实际时长编排，截取片段请先裁音频。");
  const model=opts.model && opts.model!=="auto"?opts.model:opts.video && opts.video!=="auto"?opts.video:video?videoModel:portraitModel;
  requireValue(!(model===portraitModel&&video || model===videoModel&&image),"口型模型与输入画面不匹配。");
  const steps=[];
  const cap=opts.max_points==null?{}:{max_points:opts.max_points};
  if(!stem)steps.push({id:"vocals",model:isolateModel,type:"audio",audio_refs:[audio],...cap});
  steps.push({id:"sing",type:"singing",model,prompt:guidance+(prompt||""),audio_refs:[audio,stem||"{{vocals.job}}"],
    ...(video?{video_refs:[video]}:{image_urls:[image],resolution:opts.resolution||"720p",refine_model:opts.refine_model||videoModel}),...cap});
  return {version:1,steps};
}
export function validateSinging(step,last) {
  const n=key=>Array.isArray(step[key])?step[key].length:0;
  requireValue(last && step.model!=="auto" && n("audio_refs")===2 && n("image_urls")+n("video_refs")===1,"演唱必须是最后一步，指定口型模型、原曲和人声，并提供一个形象或视频。");
  if(step.refine_model!=null)requireValue(n("image_urls")===1 && typeof step.refine_model==="string" && step.refine_model.length>0,"口型校正只用于人物图生成后的表演。");
  for(const kind of ["audio","video"])for(const ref of step[kind+"_refs"]||[]){
    requireValue(typeof ref==="string" && (new RegExp("^input:"+kind+":\\d+$").test(ref)||/^job:[a-f0-9]{32}$/i.test(ref)||/^\{\{[a-z][a-z0-9_-]*\.job\}\}$/i.test(ref)),"演唱只读取命令行指定的音视频或本人已完成的作品。");
  }
}
export function tool(name,args,limit=4*1024*1024){
  const r=spawnSync(name,args,{windowsHide:true,timeout:300000,maxBuffer:limit});
  if(r.error?.code==="ENOENT")throw new Error("音频处理需要在 PATH 安装 ffmpeg 和 ffprobe。");
  if(r.error || r.status!==0)throw new Error(name+" 处理失败 "+(r.error?.message||r.stderr?.toString().slice(-400)));
  return r.stdout;
}
export const safe=["-protocol_whitelist","file,pipe","-format_whitelist","mov,mp4,m4a,3gp,3g2,mj2,mp3,wav,flac,aac,ogg,matroska,webm"];
const ff=(...args)=>tool("ffmpeg",["-nostdin","-loglevel","error","-y",...args],16*1024*1024);
export function seconds(file,stream){
  const info=JSON.parse(tool("ffprobe",["-v","error",...safe,"-select_streams",stream+":0","-show_entries","stream=duration:format=duration","-of","json",file]));
  const d=Number(info.streams?.[0]?.duration||info.format?.duration);
  requireValue(info.streams?.length && d>0 && Number.isFinite(d),"未找到可用的音频或视频轨道。");
  return d;
}
// 20 ms RMS windows. Prefer the quietest phrase boundary near each nominal split.
export function boundaries(pcm,duration) {
  requireValue(duration>=2 && duration<=600,"演唱输入应为 2 至 600 秒。");
  const count=Math.ceil(duration/30), edges=[0];
  for(let k=1;k<count;k++){
    const target=duration*k/count;
    let best=target,score=Infinity;
    for(let t=target-2.5;t<target+2.5;t+=.02){
      const center=Math.round(t*8000);
      if(center<480||center+480>=pcm.length)continue;
      let sum=0;
      for(let j=center-480;j<center+480;j+=2)sum+=pcm[j]*pcm[j];
      const s=Math.sqrt(sum/480)+Math.abs(t-target)*8;
      if(s<score){best=t;score=s;}
    }
    edges.push(round(best));
  }
  return [...edges,duration];
}
function localFile(ref,files) {
  const [,kind,n]=/^input:(audio|video):(\d+)$/.exec(ref)||[];
  if(!kind)return;
  const file=files[kind]?.[+n];
  requireValue(typeof file==="string" && fs.existsSync(file) && fs.statSync(file).isFile(),"请在执行或恢复时传入原始 --"+kind+" 本地文件，保持顺序。");
  return path.resolve(file);
}
export function preflight(step,files,out,previous){
  requireValue(typeof out==="string" && /\.mp4$/i.test(out),"演唱需要 --out 指定本地 MP4 文件。");
  tool("ffmpeg",["-version"]);tool("ffprobe",["-version"]);
  const hashes={},durations=[];
  for(const ref of [...step.audio_refs,...(step.video_refs||[])]){
    const file=localFile(ref,files);
    if(!file)continue;
    requireValue(path.resolve(out)!==file,"输出不能覆盖素材。");
    hashes[ref]=crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    if(previous)requireValue(previous[ref]===hashes[ref],"恢复时输入文件发生变化，请使用原文件。");
    if(ref.startsWith("input:audio"))durations.push(seconds(file,"a"));
    else {const length=seconds(file,"v");if(durations.length)requireValue(length+.08>=durations[0],"正脸视频比歌曲短，请先对齐时长。")}
  }
  if(durations.length)boundaries([],durations[0]);
  if(durations.length===2)requireValue(Math.abs(durations[1]-durations[0])<.25,"人声与原曲时长不一致，请使用同一起点、等长的音轨。");
  return hashes;
}

// Keep the original master local for final muxing. The separation endpoint accepts 15 MiB at most.
export async function uploadMaster(file,local){
  if(!fs.existsSync(file) || fs.statSync(file).size<=15*1024*1024 && /\.(mp3|wav|m4a)$/i.test(file))return local(file);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"wingmuse-master-"));
  try{
    const compressed=path.join(dir,"reference.mp3");
    ff(...safe,"-i",path.resolve(file),"-vn","-t","600","-map_metadata","-1","-c:a","libmp3lame","-b:a","160k",compressed);
    return await local(compressed);
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
export async function renderSinging({step,files,record,persist,fetchJob,local,runStep,download,out,force,event,parallel}){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"wingmuse-vocal-"));
  const tmp=n=>path.join(dir,n);
  async function source(ref,name){
    if(ref.startsWith("input:"))return localFile(ref,files);
    requireValue(/^job:[0-9a-f]{32}$/i.test(ref),"需要本人作品 ID。");
    const p=tmp(name);fs.writeFileSync(p,await fetchJob(ref.slice(4)));return p;
  }
  try{
    const [mix,stem]=step.audio_refs;
    const master=await source(mix,"master"), voice=await source(stem,"voice");
    const d=seconds(master,"a");
    requireValue(Math.abs(seconds(voice,"a")-d)<.25,"分离人声与原曲长度不匹配。");
    const video=step.video_refs?.length?await source(step.video_refs[0],"video"):null;
    if(video)requireValue(seconds(video,"v")+.08>=d,"视频时长不足，无法同步完整演唱。");
    requireValue(d>=2 && d<=600,"演唱输入应为 2 至 600 秒。");
    const raw=ff(...safe,"-i",voice,"-vn","-ac","1","-ar","8000","-t",String(d),"-f","s16le","pipe:1");
    record.cuts??=boundaries(new Int16Array(raw.buffer,raw.byteOffset,raw.length/2),d);
    const edges=record.cuts;
    record.parts??=[];persist();
    event({event:"singing_timeline",seconds:d,segments:edges.length-1,cuts:edges});
    const paths=[];
    async function part(i){
      const start=edges[i],end=edges[i+1],a=Math.max(0,round(start-.4)),b=Math.min(d,round(end+.4));
      const len=round(b-a);
      const sub=record.parts[i]??={request_id:crypto.randomUUID()};
      let result=sub.done;
      if(!result){
        let body=sub.selected;
        if(!body){
          const audio=tmp(i+".wav");
          ff(...safe,"-i",voice,"-vn","-af","atrim=start="+a+":end="+b+",asetpts=N/SR/TB","-ar","44100","-ac","1",audio);
          body={...step,type:"digital-human",audio_refs:[await local(audio)]};
          delete body.refine_model;
          if(video){
            const clip=tmp(i+"-source.mp4");
            ff(...safe,"-ss",String(a),"-i",video,"-an","-t",String(len),"-vf","scale='min(iw,1280)':'min(ih,1280)':force_original_aspect_ratio=decrease:force_divisible_by=2","-pix_fmt","yuv420p","-c:v","libx264","-crf","17","-maxrate","2650k","-bufsize","2800k",clip);
            body.video_refs=[await local(clip)];
          }
        }
        event({event:"singing_segment",index:i+1,start,end});
        if(!sub.performance){
          const performance=await runStep(body,sub,persist);
          sub.performance={id:performance.id,model:performance.model};persist();
        }
        result=sub.performance;
        if(step.refine_model){
          const correction=sub.correction??={request_id:crypto.randomUUID()};
          let target=correction.selected;
          if(!target){
            const generated=tmp(i+"-performance.mp4"),guide=tmp(i+"-guide.mp4");
            fs.writeFileSync(generated,await fetchJob(sub.performance.id));
            requireValue(seconds(generated,"v")+.3>=end-a,"演唱模型返回的片段过短，已停止二次计费。");
            ff(...safe,"-i",generated,"-an","-t",String(len),"-vf","tpad=stop_mode=clone:stop_duration=0.32","-c:v","libx264","-pix_fmt","yuv420p","-maxrate","2650k","-bufsize","2800k","-crf","17",guide);
            target={type:"digital-human",model:step.refine_model,audio_refs:body.audio_refs,video_refs:[await local(guide)],max_points:step.max_points};
          }
          event({event:"singing_refinement",model:step.refine_model,index:i+1,start,end});
          result=await runStep(target,correction,persist);
        }
        sub.done={id:result.id,model:result.model};persist();
      }
      const take=tmp(i+"-take.mp4");
      fs.writeFileSync(take,await fetchJob(result.id));
      const actual=seconds(take,"v");
      requireValue(actual+.24>=end-a,"口型片段比原唱短，停止合成，请核对模型时长限制。");
      const pathOut=tmp(i+"-cut.mp4");
      const frames=Math.round(end*25)-Math.round(start*25);
      ff(...safe,"-ss",String(round(start-a)),"-i",take,"-an","-vf","fps=25,tpad=stop_mode=clone:stop_duration=0.3,setsar=1","-frames:v",String(frames),"-pix_fmt","yuv420p","-c:v","libx264","-preset","veryfast","-crf","17",pathOut);
      paths[i]=pathOut;
    }
    for(let i=0;i<edges.length-1;i+=parallel){
      const batch=await Promise.allSettled(edges.slice(i,Math.min(i+parallel,edges.length-1)).map((_,j)=>part(i+j)));
      const failed=batch.find(p=>p.status==="rejected");if(failed)throw failed.reason;
    }
    const list=tmp("parts.txt"),output=tmp("song.mp4");
    fs.writeFileSync(list,paths.map((_,i)=>"file "+i+"-cut.mp4").join("\n"));
    ff("-safe","1","-f","concat","-i",list,...safe,"-i",master,"-map","0:v","-map","1:a:0","-map_metadata","-1","-c:v","copy","-c:a","aac","-ar","48000","-b:a","256k","-t",String(d),"-movflags","+faststart",output);
    requireValue(Math.abs(seconds(output,"v")-d)<.09 && Math.abs(seconds(output,"a")-d)<.09,"成片音画时长校验失败。");
    const saved=download(fs.readFileSync(output),out,force);
    return {model:step.model,type:"singing",result:{status:"completed",saved_to:saved.path,seconds:d,cuts:edges,segments:record.parts.map(p=>p.done.id)}};
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
