import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {align,prepareSpeech,checkVoice,annotate} from "../bin/speech.mjs";
import {orchestrate} from "../bin/orchestrate.mjs";

const id="media:8fe4f80537e18890";
const voice="multi_female_jietingkefu_wanjun_v3_uranus_bigtts";
const model={id,type:"audio",task_type:"text-to-speech",schema_form:true,schema:{properties:{
  voice:{enum:[voice]},language:{enum:["zh-CN-x-sichuan"]},speed:{type:"number",minimum:.5,maximum:2},sample_rate:{enum:[24000]}
}}};
const cli=fileURLToPath(new URL("../bin/wingmuse.mjs",import.meta.url));
const tools=["ffmpeg","ffprobe"].every(x=>spawnSync(x,["-version"]).status===0);
test("map dialect, character and numeric parameters without speaking the instructions",()=>{
  const b={model:"doubao-tts-3.0",prompt:"你好呀",params:{voice,language_code:"四川话",speed:"1.04",sample_rate:"24000",
    response_format:"mp3",dialect_boost:true,instructions:"语气温柔"}};
  prepareSpeech(b,{});
  assert.equal(b.model,id);
  assert.equal(b.params.text,"你好呀");
  assert.equal(b.params.language,"zh-CN-x-sichuan");
  assert.equal(b.params.output_format,"mp3");
  assert.equal(b.params.sample_rate,24000);
  assert.equal(b.params.speed,1.04);
  assert.match(b.params.voice_instruction,/四川话.*\n语气温柔/);
  const normalized=structuredClone(b);
  prepareSpeech(b,{});
  assert.deepEqual(b,normalized);
  checkVoice(model,b.params);
  assert.throws(()=>prepareSpeech({model:id,prompt:"台词",params:{language:"zh",language_code:"四川话"}},{}),/冲突/);
  assert.throws(()=>prepareSpeech({model:id,prompt:"台词"},{speed:"bad"}),/数字/);
  assert.throws(()=>prepareSpeech({model:id,prompt:"台词"},{"dialect-boost":true}),/四川话/);
  assert.throws(()=>prepareSpeech({model:id,prompt:"台词",params:{enable_subtitle:true}},{}),/--srt/);
});
test("model run validates speech before submission and keeps dry-run free",async()=>{
  const posts=[];
  const run=async flags=>{
    let result;
    await orchestrate({cmd:"model",sub:"run",ctx:{site:"https://example.invalid"},pos:[],lists:{},
      flags:{model:"doubao-tts-3.0",text:"您是人工客服吗？",language:"四川话",instructions:"像打电话",voice,...flags},
      out:x=>result=x,event:()=>{},http:async(method,url,token,body)=>{
        if(method==="POST") {posts.push(body);return {text:JSON.stringify({id:"j",status:"completed"})}}
        assert.ok(decodeURIComponent(url).endsWith("/models/"+id));
        return {text:JSON.stringify(model)};
      }});
    return result;
  };
  const preview=await run({"dry-run":true,speed:"1.04"});
  assert.equal(preview.request.params.speed,1.04);
  assert.equal(preview.request.params.voice_instruction,"像打电话");
  assert.equal(preview.submitted,false);
  await assert.rejects(run({voice:"unavailable"}),/voice/);
  await assert.rejects(run({speed:"3"}),/范围/);
  assert.equal(posts.length,0);
  await run({});
  assert.equal(posts.length,1);
  assert.equal(posts[0].params.text,"您是人工客服吗？");
  assert.equal(posts[0].params.voice,voice);
});
test("snap lines to the quiet interval and preserve the last utterance",()=>{
  const pcm=Buffer.alloc(4*16000);
  for(let i=0;i<pcm.length;i+=2) if(i<24000 || i>=38400) pcm.writeInt16LE(2000,i);
  const cues=align("请你帮我问一下！\n早就该转了嘛！",pcm,4);
  assert.equal(cues.length,2);
  assert.ok(cues[1].start>=1500 && cues[1].start<=2400);
  assert.equal(cues[1].end,4000);
  assert.equal(cues[1].text,"早就该转了嘛！");
  const text="娃儿的身高是 121.5 厘米。\n我现在开车，我不坐第一排，哪个给我踩刹车嘛！";
  for(const d of [.25,.89,1.62,3,10]){
    const lines=align(text,Buffer.alloc(16000*d),d);
    assert.equal(lines.map(l=>l.text).join(""),text.replaceAll("\n",""));
    assert.ok(lines.every((l,i)=>l.end-l.start>=Math.min(d*1000,550) && (!i||l.start>=lines[i-1].end)));
    assert.equal(lines.at(-1).end,d*1000);
  }
});
test("offline export without credentials, duration probe, overwrite protection and partial failure",{skip:!tools},t=>{
  const dir=mkdtempSync(join(tmpdir(),"wm-speech-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const wav=join(dir,"客服.wav"),txt=join(dir,"台词.txt"),out=join(dir,"字幕.srt");
  writeFileSync(txt,"你好呀！\n可以转人工吗？");
  assert.equal(spawnSync("ffmpeg",["-v","error","-f","lavfi","-i","sine=frequency=440:duration=2.5",wav]).status,0);
  const run=(...args)=>spawnSync(process.execPath,[cli,"speech","subtitles","--audio",wav,"--text-file",txt,"--out",out,...args],
    {encoding:"utf8",env:{...process.env,HOME:dir}});
  const r=run();
  assert.equal(r.status,0,r.stderr);
  assert.equal(JSON.parse(r.stdout).duration_seconds,2.5);
  assert.match(readFileSync(out,"utf8"),/00:00:02,500\n可以转人工吗？/);
  assert.notEqual(run().status,0);
  assert.equal(run("--force").status,0);
  const job={kind:"audio",saved_to:wav,duration:0};
  annotate(job,{},null,()=>{});
  assert.equal(job.duration,2.5);
  assert.throws(()=>annotate(job,{srt:out},"看这里",()=>{throw new Error("disk")}),/无需重新生成/);
});
