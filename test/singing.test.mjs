import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync,execFileSync} from "node:child_process";
import {planFor,validatePlan,orchestrate} from "../bin/orchestrate.mjs";
import {boundaries} from "../bin/singing.mjs";

test("singing routes original vocals, never synthesizes narration",()=>{
  const p=validatePlan(planFor("逐字演唱口型同步",null,{image:["input:image:0"],audio:["input:audio:0"]}));
  assert.deepEqual(p.steps.map(s=>s.type),["audio","singing"]);
  assert.equal(p.steps.at(-1).model,"media:59c1766122f5589d");
  assert.equal(p.steps.at(-1).refine_model,"media:5a1a7c8574f3f77b");
  assert.equal(p.steps.at(-1).audio_refs[1],"{{vocals.job}}");
  const files={video:["input:video:0"],audio:["input:audio:0","input:audio:1"]};
  const video=validatePlan(planFor("唱歌","singing",files));
  assert.equal(video.steps.length,1);
  assert.equal(video.steps[0].refine_model,undefined);
  assert.equal(video.steps[0].model,"media:5a1a7c8574f3f77b");
  assert.equal(planFor("演唱","singing",files,{model:"my-model"}).steps[0].model,"my-model");
  assert.throws(()=>planFor("演唱对口型","singing",{}),/原曲/);
  assert.throws(()=>planFor("演唱","singing",{...files,image:["i"]}),/单人/);
  assert.throws(()=>planFor("演唱","singing",files,{model:"media:59c1766122f5589d"}),/不匹配/);
  assert.throws(()=>validatePlan({...video,steps:[{...video.steps[0],audio_refs:["file:///local.mp3","input:audio:1"]}]}),/命令行/);
  assert.equal(planFor("数字人口播",null,{image:["i"],audio:["a"]}).steps[0].type,"digital-human");
});
test("phrase boundaries avoid sustained notes and keep the full timeline",()=>{
  const samples=new Int16Array(8000*48).fill(5000);
  samples.fill(0,8000*25,8000*26);
  const cuts=boundaries(samples,48);
  assert.ok(cuts[1]>25&&cuts[1]<26);
  for(const duration of [2,17.32,30.1,45,124.4,600]){
    const edges=boundaries([],duration);
    assert.equal(edges.at(-1),duration);
    assert.ok(edges.every((t,i)=>!i||(t-edges[i-1]+.8<=45&&t-edges[i-1]>=2)));
  }
  assert.throws(()=>boundaries([],601));
});
const canRender=["ffmpeg","ffprobe"].every(tool=>spawnSync(tool,["-version"]).status===0);
test("real local render preserves a long master and resumes without re-submitting segments",{skip:!canRender},async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"sing-test-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const at=s=>path.join(dir,s);
  const ff=(...args)=>execFileSync("ffmpeg",["-loglevel","error","-y",...args]);
  ff("-f","lavfi","-i","sine=f=440:d=31.24",at("music.wav"));
  ff("-f","lavfi","-i","color=c=orange:s=64x96:r=25:d=16.4","-c:v","libx264",at("sample.mp4"));
  const video=fs.readFileSync(at("sample.mp4")),audio=fs.readFileSync(at("music.wav"));
  const jobs=[];
  const cfg={cmd:"flow",pos:[],lists:{image:["face.png"],audio:[at("music.wav")]},
    flags:{type:"singing",state:at("state.json"),yes:true,out:at("video.mp4")},
    ctx:{site:"https://example.invalid",agent:"tester",token:"not-a-token"},
    upload:async(_,k,v)=>"uploaded:"+path.basename(v),
    event:()=>{},out:()=>{},download:(data,p)=>{fs.writeFileSync(p,data);return {path:p}},
    http:async(method,url,token,body)=>{
      const route=decodeURIComponent(url.split("tools/")[1]);
      const reply=v=>({text:JSON.stringify(v)});
      if(route.startsWith("models/")){
        const id=route.slice(7);
        return reply({id,type:id==="media:b32240d082b08586"?"audio":"video",task_type:"digital-human",schema_form:true,media_fields:{audio:"audio",image:"image",video:"video"}});
      }
      if(route==="generations"){jobs.push(body);return reply({id:String(jobs.length).padStart(32,"0"),status:"completed"})}
      if(route.endsWith("/file"))return {bytes:route.endsWith("01/file")?audio:video};
      throw Error(route);
    }};
  await orchestrate({...cfg,sub:"run"});
  assert.equal(jobs.length,5);
  assert.equal(jobs[1].audio_refs[0],"uploaded:0.wav");
  assert.equal(jobs[2].audio_refs[0],"uploaded:0.wav");
  assert.equal(jobs[2].model,"media:5a1a7c8574f3f77b");
  assert.equal(jobs[2].video_refs[0],"uploaded:0-guide.mp4");
  assert.equal(jobs[3].audio_refs[0],"uploaded:1.wav");
  assert.equal(jobs[4].audio_refs[0],"uploaded:1.wav");
  fs.unlinkSync(at("video.mp4"));
  await orchestrate({...cfg,sub:"resume"});
  assert.equal(jobs.length,5);
  const streams=JSON.parse(execFileSync("ffprobe",["-loglevel","error","-show_streams","-of","json",at("video.mp4")])).streams;
  assert.deepEqual(streams.map(s=>s.codec_type),["video","audio"]);
  assert.ok(streams.every(s=>Math.abs(Number(s.duration)-31.24)<.06));
  fs.appendFileSync(at("music.wav"),"changed");
  await assert.rejects(orchestrate({...cfg,sub:"resume",flags:{...cfg.flags,force:true}}),/发生变化/);
});
