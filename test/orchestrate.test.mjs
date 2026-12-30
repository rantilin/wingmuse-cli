import assert from "node:assert/strict";
import test from "node:test";
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {planFor,validatePlan,expand,filterModels,orchestrate} from "../bin/orchestrate.mjs";

const defaultCtx={agent:"codex-desktop",site:"https://example.invalid",token:"fake-token-for-test"};
function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),"wingmuse-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const requests=[],events=[];
  let sent=0,dropped=false;
  const run=async (cmd,sub,flags,lists={},ctx=defaultCtx)=>{
    let response;
    await orchestrate({cmd,sub,flags,lists,ctx,pos:[],upload:async (_,field,v)=>"job:"+v,
      event:e=>events.push(e),out:v=>response=v,http:async(method,url,key,body)=>{
        const endpoint=decodeURIComponent(url.split("/tools/")[1]);
        requests.push({method,endpoint,body});
        const reply=v=>({text:JSON.stringify(v)});
        if(endpoint==="chat") return reply({choices:[{message:{content:"轻轻说一句，春天来了。"}}]});
        if(endpoint==="models/pick") return reply({model_id:"image1",mode:"text"});
        if(endpoint.startsWith("models/")){
          const id=endpoint.split("/")[1];
          const type=({"deepseek-v4.1-flash":"chat",image1:"image","media:5229ec84a27ffe82":"audio",embed:"embedding",rank:"rerank"})[id]||"video";
          return reply({id,type,task_type:"digital-human",schema_form:true,variants:[{id:"pose",type:"motion"}],
            media_fields:{frames:"image"},schema:{properties:{frames:{type:"array"}}}});
        }
        if(endpoint.startsWith("vector/")) return reply({data:[1]});
        if(endpoint==="generations") {
          sent++;
          if(flags.fail && sent===2 && !dropped) { dropped=true;throw Error("interrupted"); }
          return reply({id:"id"+sent,status:"completed"});
        }
        if(endpoint.startsWith("generations/requests/")) return reply({id:"id2"});
        if(endpoint==="jobs/id2") return reply({id:"id2",status:"completed"});
        throw Error(endpoint);
      }});
    return response;
  };
  return {dir,requests,events,run};
}
test("intent routing, explicit choices and skipped supplied assets",()=>{
  const p=validatePlan(planFor("咖啡口播"));
  assert.deepEqual(p.steps.map(s=>s.id),["script","portrait","voice","present"]);
  assert.equal(p.steps.at(-1).model,"media:59c1766122f5589d");
  assert.equal(planFor("数字人",null,{image:["i"],audio:["a"]},{model:"mine"}).steps.length,1);
  assert.equal(planFor("数字人",null,{image:["i"],audio:["a"]},{model:"mine"}).steps[0].model,"mine");
  assert.equal(planFor("参考首帧做视频").steps.length,2);
  assert.equal(filterModels([{name:"Sky",task_types:["cut"]}],{task:"cut",q:"sky"}).length,1);
});
test("reject forward references, duplicates and file actions from plans",()=>{
  const step={id:"first",type:"image",model:"auto"};
  for(const steps of [[step,step],[{...step,prompt:"{{later.job}}"}],[{...step,file:"./secret"}],[{...step,prompt:"{{oops}}"}]])
    assert.throws(()=>validatePlan({version:1,steps}));
  assert.deepEqual(expand({input:["{{abc.job}}"]},{abc:{job:"job:abc"}}),{input:["job:abc"]});
});
test("resume by receipt after lost response, no repeated spend, preserve selected model and credentials",async t=>{
  const {dir,run,requests}=fixture(t);
  const state=join(dir,"state.json");
  const cfg={type:"digital-human",prompt:"测试",state,yes:true,fail:true,"max-points":"3"};
  await assert.rejects(run("flow","run",cfg),/interrupted/);
  assert.ok(!readFileSync(state,"utf8").includes(defaultCtx.token));
  await assert.rejects(run("flow","resume",{state,yes:true},{},{...defaultCtx,agent:"x"}),/原智能体/);
  const report=await run("flow","resume",{state,yes:true});
  const gens=requests.filter(x=>x.endpoint==="generations");
  assert.equal(gens.length,3);
  assert.equal(gens[1].body.prompt,"轻轻说一句，春天来了。");
  assert.equal(gens[1].body.params.voice,"Aoede");
  assert.equal(gens[2].body.image_urls[0],"job:id1");
  assert.equal(gens[2].body.audio_refs[0],"job:id2");
  assert.equal(gens[2].body.max_points,3);
  assert.equal(report.status,"completed");
  const calls=requests.length;
  await run("flow","resume",{state,yes:true});
  assert.equal(requests.length,calls);
});
test("plan preview does not upload files, run requires approval",async t=>{
  const {run,requests}=fixture(t);
  const p=await run("flow","plan",{prompt:"数字人"},{image:["portrait.jpg"]});
  assert.equal(requests.length,0);
  assert.equal(p.steps.at(-1).image_urls[0],"input:image:0");
  await assert.rejects(run("flow","run",{prompt:"test"}),/--yes/);
  assert.equal(requests.length,0);
});
test("honor input, variant, multiple file values, exact schema, embedding and rerank",async t=>{
  const {run,dir,requests}=fixture(t);
  const file=join(dir,"input.json");
  writeFileSync(file,JSON.stringify({model_id:"v2",request_id:"stable-id",prompt:"read"}));
  await run("model","run",{input:file,variant:"motion"},{file:["frames=a","frames=b"]});
  const gen=requests.at(-1).body;
  assert.equal(gen.model,"pose");
  assert.equal(gen.request_id,"stable-id");
  assert.deepEqual(gen.params.frames,["job:a","job:b"]);
  await run("model","run",{model:"embed",prompt:"hi"});
  assert.equal(requests.at(-1).endpoint,"vector/embed");
  await run("model","run",{model:"rank",prompt:"hi","params-json":'{"documents":["hi"]}'});
  assert.equal(requests.at(-1).endpoint,"vector/rerank");
});


test("parallel execution releases dependents after both inputs, status hides prompt and account",async t=>{
  const {run,dir,requests}=fixture(t);
  const state=join(dir,"flow.json");
  const cfg={prompt:"校园口播",parallel:2,state,yes:true};
  await run("flow","run",cfg);
  const submitted=requests.filter(r=>r.endpoint==="generations");
  assert.equal(submitted.length,3);
  assert.equal(submitted.at(-1).body.audio_refs[0],"job:id2");
  const report=await run("flow","status",{state});
  assert.equal(report.completed,true);
  assert.equal(report.steps.length,4);
  assert.doesNotMatch(JSON.stringify(report),/fake-token|校园口播/);
});

test("long render keeps the same receipt, heartbeats contain no prompts or estimated progress",async()=>{
  const {waitForJob}=await import("../bin/orchestrate.mjs");
  const events=[];
  let ms=0,reads=0;
  const job=await waitForJob({
    id:"city",now:()=>ms,sleep:async n=>{ms+=n;},event:e=>events.push(e),
    read:async id=>{
      assert.equal(id,"city");
      reads++;
      return {id,status:ms<1500000?"processing":"completed",progress:95,prompt:"private"};
    }
  });
  assert.equal(job.status,"completed");
  assert.ok(reads<200);
  assert.ok(events.length>=20 && events.length<=26);
  assert.ok(events.every(e=>e.generation_id==="city" && e.event==="generation_waiting" && !("progress" in e)));
  assert.doesNotMatch(JSON.stringify(events),/private/);
});

test("a wait timeout carries a resumable receipt, cancellation is terminal",async()=>{
  const {waitForJob}=await import("../bin/orchestrate.mjs");
  let ms=0;
  const args={id:"city",timeout:"2",state:"flow.json",now:()=>ms,sleep:async n=>{ms+=n;},
    event:()=>{},read:async id=>({id,status:"processing"})};
  await assert.rejects(waitForJob(args),e=>{
    assert.equal(e.code,"generation_pending");
    assert.deepEqual(e.details,{generation_id:"city",status:"processing",elapsed_seconds:2,state:"flow.json"});
    return true;
  });
  for(const status of ["completed","failed","canceled","cancelled"])
    assert.equal((await waitForJob({...args,initial:{status}})).status,status);
  assert.equal(ms,2000);
});

test("invalid timeout is rejected before paid work",async t=>{
  const {run,requests}=fixture(t);
  for(const timeout of ["0","-1","no",true,"1.5"])
    await assert.rejects(run("model","run",{model:"v2",prompt:"go",wait:true,timeout}),/timeout/);
  assert.equal(requests.length,0);
});

test("flow timeout persists processing status and resume polls without submitting again",async t=>{
  const {dir}=fixture(t);
  const state=join(dir,"render.json");
  let submits=0,complete=false,output;
  const run=sub=>orchestrate({
    cmd:"flow",sub,flags:{type:"video",model:"video",prompt:"private",timeout:1,state,yes:true},
    lists:{},ctx:defaultCtx,pos:[],out:v=>output=v,event:()=>{},
    http:async(method,url)=>{
      if (url.endsWith("/models/video")) return {text:JSON.stringify({type:"video",id:"video"})};
      if (method==="POST") {
        assert.ok(url.endsWith("/generations"));
        submits++;
        return {text:JSON.stringify({id:"city",status:"queued"})};
      }
      assert.ok(url.endsWith("/jobs/city"));
      return {text:JSON.stringify({id:"city",status:complete?"completed":"processing"})};
    }
  });
  await assert.rejects(run("run"),e=>e.code==="generation_pending" && e.details.state===state);
  await run("status");
  assert.equal(output.steps[0].status,"processing");
  assert.ok(output.steps[0].checked_at);
  complete=true;
  await run("resume");
  assert.equal(output.status,"completed");
  assert.equal(submits,1);
});

test("project list passes canvas filters and pagination to the server",t=>{
  const {dir}=fixture(t);
  const mock=join(dir,"projects.cjs");
  mkdirSync(join(dir,".wingmuse"));
  writeFileSync(join(dir,".wingmuse","session.json"), JSON.stringify({session_token:"test-only",site:"https://example.invalid"}));
  writeFileSync(mock,`
    global.fetch=async (url,options)=>{
      if(options.method!=="GET" || !url.endsWith("/tools/projects?kind=canvas&limit=1&offset=2")) process.exit(99);
      return Response.json({total:3,projects:[{id:"cloud-canvas",kind:"canvas",node_count:9}]});
    };
  `);
  const cli=fileURLToPath(new URL("../bin/wingmuse.mjs",import.meta.url));
  const result=spawnSync(process.execPath,["--require",mock,cli,"project","list","--agent","codex-desktop",
    "--kind","canvas","--limit","1","--offset","2"],{
    env:{...process.env,HOME:dir,USERPROFILE:dir},encoding:"utf8",timeout:10000
  });
  assert.equal(result.status,0,result.stderr);
  assert.equal(JSON.parse(result.stdout).projects[0].node_count,9);
});

test("generation wait never exits successfully without saving a pending download",t=>{
  const {dir}=fixture(t);
  const out=join(dir,"out.mp4"), mock=join(dir,"server.cjs");
  mkdirSync(join(dir,".wingmuse"));
  writeFileSync(join(dir,".wingmuse","session.json"), JSON.stringify({session_token:"test-only",site:"https://example.invalid"}));
  writeFileSync(mock,`
    global.fetch=async (url,options)=>{
      if(options.method!=="GET" || !url.endsWith("/jobs/city")) process.exit(99);
      return Response.json({id:"city",status:"processing",progress:95});
    };
  `);
  const cli=fileURLToPath(new URL("../bin/wingmuse.mjs",import.meta.url));
  const result=spawnSync(process.execPath,["--require",mock,cli,"generation","wait","--agent","codex-desktop",
    "--generation","city","--out",out,"--timeout","1"],{
    env:{...process.env,HOME:dir,USERPROFILE:dir},encoding:"utf8",timeout:10000
  });
  assert.equal(result.status,3,result.stderr);
  const receipt=JSON.parse(result.stdout);
  assert.equal(receipt.code,"generation_pending");
  assert.equal(receipt.generation_id,"city");
  assert.equal(receipt.status,"processing");
  assert.equal(existsSync(out),false);
});
