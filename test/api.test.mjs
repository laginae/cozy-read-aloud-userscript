import test from 'node:test';
import assert from 'node:assert/strict';
import catalog from '@laginae/note-reader-core/speech-catalog';
import { bindConsent } from '../src/consent.js';
import { ApiPlayer, requestBody, requestAudio, decodeMimo, ENDPOINT, MIMO_ENDPOINT, MIMO_VOICES } from '../src/api-player.js';
const settings={engine:'openrouter',key:'public-test-placeholder',model:'elevenlabs/eleven-multilingual-v2',voice:'sarah',consent:true};
function wave(){const b=Buffer.alloc(46);b.write('RIFF');b.writeUInt32LE(38,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(2,40);return b;}
const audio=()=>new Response(wave(),{headers:{'content-type':'audio/wav'}});
const signal=()=>new AbortController().signal;
test('OpenRouter requires consent and always requests ZDR',()=>{
  assert.throws(()=>requestBody('Public text.',{...settings,consent:false}));
  const body=requestBody('Public text.',settings);assert.deepEqual(body.provider,{zdr:true,data_collection:'deny'});assert.equal(body.response_format,'mp3');assert.ok(!JSON.stringify(body).includes(settings.key));
});
test('fixed endpoints, omitted cookies, no referrer or redirect',async()=>{
  await requestAudio('Public text.',settings,signal(),async(url,options)=>{
    assert.equal(url,ENDPOINT);assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer '+settings.key);return audio();
  });
});
test('MiMo uses a separate key header, assistant text, and eight documented voices',async()=>{
  for(const voice of MIMO_VOICES){const body=requestBody('Public text.',{...settings,engine:'mimo',voice});assert.equal(body.model,'mimo-v2.5-tts');assert.equal(body.messages.at(-1).role,'assistant');assert.equal(body.messages.at(-1).content,'Public text.');assert.equal(body.audio.voice,voice);assert.equal(body.provider,undefined);}
  await requestAudio('Public text.',{...settings,engine:'mimo',voice:'白桦'},signal(),async(url,options)=>{
    assert.equal(url,MIMO_ENDPOINT);assert.equal(options.headers['api-key'],settings.key);assert.equal(options.headers.Authorization,undefined);
    return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{audio:{data:wave().toString('base64')}}}]}),{headers:{'content-type':'application/json'}});
  });
});
test('MiMo rejects truncation, abnormal finish, and malformed audio',()=>{
  const wrap=(data,reason='stop')=>JSON.stringify({choices:[{finish_reason:reason,message:{audio:{data}}}]});
  assert.equal(decodeMimo(wrap(wave().toString('base64'))).type,'audio/wav');
  assert.throws(()=>decodeMimo(wrap(wave().toString('base64'),'length')));
  assert.throws(()=>decodeMimo(wrap('invalid')));
  const truncated=wave();truncated.writeUInt32LE(100,4);assert.throws(()=>decodeMimo(wrap(truncated.toString('base64'))));
});
test('HTTP failures never echo response text, never retry, and distinguish 400 from 402',async()=>{
  for(const status of [400,401,402,403,429,500]) {
    let requests=0;
    await assert.rejects(requestAudio('Public text.',settings,signal(),async()=>{requests++;return new Response('PRIVATE_RESPONSE_SENTINEL '+settings.key,{status});}),error=>{
      assert.ok(!error.message.includes('PRIVATE_RESPONSE_SENTINEL'));assert.ok(!error.message.includes(settings.key));
      if(status===400)assert.match(error.message,/不代表额度不足/);if(status===402)assert.match(error.message,/额度或支付/);return true;
    });assert.equal(requests,1);
  }
});
test('response validation is bounded and rejects HTML and oversized audio',async()=>{
  await assert.rejects(requestAudio('Public text.',settings,signal(),async()=>new Response('html',{headers:{'content-type':'text/html'}})));
  await assert.rejects(requestAudio('Public text.',settings,signal(),async()=>new Response('x',{headers:{'content-type':'audio/wav','content-length':String(20*1024*1024)}})));
  await assert.rejects(requestAudio('Public text.',settings,signal(),async()=>new Response(new Uint8Array(17*1024*1024),{headers:{'content-type':'audio/wav'}})));
});
function setup(fetcher=async()=>audio(),timeout=60000){
  const audios=[],errors=[],revoked=[];
  class AudioMock{constructor(url){this.src=url;audios.push(this);}play(){return Promise.resolve();}pause(){}removeAttribute(){}load(){}}
  const p=new ApiPlayer({settings:()=>settings,rate:()=>1.5,onchange(){},onerror:e=>errors.push(e),fetcher,AudioClass:AudioMock,urls:{createObjectURL:()=>`blob:${audios.length}`,revokeObjectURL:u=>revoked.push(u)},timeout});
  return {p,audios,errors,revoked};
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
const q=['First public sentence.','Second public sentence.','Third public sentence.'].map(text=>({text}));
test('shadowing reuses both online voices and refuses a missing selection cache',async()=>{
  for (const engine of ['openrouter','mimo']) {
    const sent=[];
    const {p,audios,errors}=setup(async(url,init)=>{
      const body=JSON.parse(init.body);sent.push(body.input ?? body.messages.at(-1).content);
      return engine==='openrouter'?audio():new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{audio:{data:wave().toString('base64')}}}]}),{headers:{'content-type':'application/json'}});
    });
    p.settings=()=>({...settings,engine,voice:engine==='mimo'?MIMO_VOICES[0]:settings.voice});
    const items=[{text:'We use x. Then try again.'}];
    p.start(items,0,{mode:3,gap:0});await tick();
    for(let i=0;i<6;i++){p.audio.onended();await tick();}
    assert.equal(audios.length,6);assert.deepEqual(sent,['We use x.','Then try again.']);
    assert.equal(p.state,'ended');assert.equal(p.practice,null);
    p.start(items,0,{mode:'selection',gap:2},true);await tick();
    p.audio.onended();p.toggle();assert.equal(p.practice.skipGap(),false);
    p.cache.clear();p.toggle();p.practice.skipGap();await tick();
    assert.equal(sent.length,3);assert.equal(p.state,'idle');assert.match(errors.at(-1),/without resending/);
  }
});
test('API pause, resume, jump and stale callbacks do not replay old segments',async()=>{
  let count=0;const {p,audios,revoked}=setup(async()=>{count++;return audio();});
  p.start(q);await tick();const first=audios[0];p.toggle();p.toggle();await tick();assert.equal(count,1);p.seek(1);await tick();first.onended();assert.equal(p.index,1);assert.equal(count,2);
  p.seek(0);await tick();assert.equal(count,2);p.stop();assert.ok(revoked.length>=3);assert.equal(p.audio,null);
});
test('API end while paused stays paused until resume',async()=>{
  const {p,audios}=setup();p.start(q);await tick();p.toggle();audios[0].onended();assert.equal(p.state,'paused');assert.equal(p.index,0);p.toggle();await tick();assert.equal(p.index,1);p.stop();
});
test('stop aborts a pending request and late response cannot start playback',async()=>{
  let finish,requestSignal;const {p,audios}=setup(async(url,options)=>{requestSignal=options.signal;return new Promise(resolve=>finish=resolve);});
  p.start(q);await tick();p.stop();assert.equal(requestSignal.aborted,true);finish(audio());await tick();assert.equal(audios.length,0);assert.equal(p.cache.size,0);
});
test('timeout stops without retry and clearing cache releases blobs',async()=>{
  let count=0;const {p,errors}=setup(async(url,{signal})=>{count++;return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('Aborted'))));},5);
  p.start(q);await tick();assert.equal(p.state,'idle');assert.equal(count,1);assert.match(errors[0],/超时/);p.clearCache();assert.equal(p.cache.size,0);
});
test('API scope cap prevents accidental large requests',async()=>{
  let count=0;const {p,errors}=setup(async()=>{count++;return audio();});p.start([{text:'a'.repeat(20001)}]);await tick();assert.equal(count,0);assert.match(errors[0],/20,000/);
});

test('clearing credentials or rejecting a new scope removes the previous queue',async()=>{
  let count=0;const {p}=setup(async()=>{count++;return audio();});
  p.start(q);await tick();p.clearCache();p.seek(1);await tick();
  assert.equal(p.queue.length,0);assert.equal(count,1);
  p.start(q);await tick();p.start([{text:'a'.repeat(20001)}]);p.seek(1);await tick();
  assert.equal(p.queue.length,0);assert.equal(count,2);p.stop();
});

test('only explicit boolean consent and known engines may send text',async()=>{
  let requests=0;
  for(const override of [{consent:'true'},{consent:1},{engine:'unknown'},{strictSpeechRoutes:'true'},
    {key:'sample\nexample'},{engine:'mimo',voice:MIMO_VOICES[0]}]){
    await assert.rejects(requestAudio('x'.repeat(201),{...settings,...override},signal(),async()=>{requests++;return audio();}));
  }
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(requestAudio('Example',settings,controller.signal,async()=>{requests++;return audio();}),{name:'AbortError'});
  assert.equal(requests,0);
});

test('revocation clears practice, queue and cache; restored and synthetic checks cannot grant access',async()=>{
  let change,click,requests=0;
  const input={checked:true,addEventListener(type,fn){if(type==='change')change=fn;else if(type==='click')click=fn;}};
  const {p,audios,revoked}=setup(async()=>{requests++;return audio();});
  const permission=bindConsent(input,granted=>{if(!granted)p.clearCache();});
  p.settings=()=>({...settings,consent:permission.allowed()});
  assert.equal(input.checked,false);
  let prevented=false;
  click({isTrusted:false,preventDefault(){prevented=true;}});
  assert.equal(prevented,true);
  input.checked=true;change({isTrusted:false});p.start(q);
  assert.equal(requests,0);
  input.checked=true;change({isTrusted:true});p.start(q,0,{mode:2,gap:0});await tick();
  const old=audios[0];old.onended();
  input.checked=false;change({isTrusted:true});
  input.checked=true;change({isTrusted:true});p.seek(1);old.onended();await tick();
  assert.equal(p.state,'idle');assert.equal(p.practice,null);assert.equal(p.cache.size,0);
  assert.equal(p.queue.length,0);assert.deepEqual(revoked,['blob:0']);assert.equal(requests,1);
  p.start(q);await tick();assert.equal(requests,2);p.clearCache();
});

test('stop from a loading callback prevents dispatch, and a cancelled stream cannot produce audio',async()=>{
  let requests=0,cancelled=0;
  const {p,errors,audios}=setup(async()=>{
    requests++;
    const stream=new ReadableStream({cancel(){cancelled++;}});
    return new Response(stream,{headers:{'content-type':'audio/wav'}});
  });
  p.onchange=()=>{if(p.state==='loading')p.stop();};
  p.start(q);await tick();assert.equal(requests,0);
  p.onchange=()=>{};p.start(q);p.stop();await tick();assert.equal(requests,0);
  p.start(q);await tick();p.stop();await tick();
  assert.equal(requests,1);assert.equal(cancelled,1);assert.equal(audios.length,0);
  assert.equal(p.cache.size,0);assert.deepEqual(errors,[]);
});

test('a changed session cannot accept an old response or reuse audio from another credential',async()=>{
  let finish,requests=0;
  const current={...settings};
  const {p,audios}=setup(async()=>++requests===1?new Promise(resolve=>finish=resolve):audio());
  p.settings=()=>current;
  p.start(q);await Promise.resolve();current.consent=false;finish(audio());await tick();
  assert.equal(p.state,'idle');assert.equal(p.queue.length,0);assert.equal(p.cache.size,0);assert.equal(audios.length,0);
  current.consent=true;p.start(q);await tick();p.stop();p.start(q);await tick();
  assert.equal(requests,2);
  current.key='different-public-placeholder';
  assert.equal(p.available(0),false);
  p.start(q);await tick();assert.equal(requests,3);
  assert.ok(!JSON.stringify([...p.cache.keys()]).includes('placeholder'));
  p.clearCache();
});

test('timeout retires a non-cooperative request even if it resolves after a new start',async()=>{
  let finish,requests=0;
  const {p,errors,audios}=setup(async()=>++requests===1?new Promise(resolve=>finish=resolve):audio(),5);
  p.start(q);await tick();assert.equal(p.state,'idle');assert.match(errors[0],/超时/);
  p.start(q,1);await tick();finish(audio());await tick();
  assert.equal(p.state,'playing');assert.equal(p.index,1);assert.equal(requests,2);
  assert.equal(p.cache.size,1);assert.equal(audios.length,1);assert.equal(errors.length,1);p.stop();
});

test('late resume rejection cannot undo a second pause or restart an ended item',async()=>{
  const {p,audios,errors}=setup();
  p.start(q);await tick();p.toggle();
  let reject;
  audios[0].play=()=>new Promise((_,fail)=>reject=fail);
  p.toggle();p.toggle();reject(Error('example'));await tick();
  assert.equal(p.state,'paused');assert.deepEqual(errors,[]);
  p.toggle();audios[0].onended();reject(Error('example'));await tick();
  assert.equal(p.state,'playing');assert.equal(p.index,1);assert.deepEqual(errors,[]);p.stop();
});

test('strict routing rechecks the session after renewal and never reuses unrestricted or rerouted audio',async()=>{
  const bodies=[],current={...settings,strictSpeechRoutes:true};
  const {p,audios,errors}=setup(async(_,init)=>{bodies.push(JSON.parse(init.body));return audio();});
  p.settings=()=>current;
  const refresh=tag=>catalog.refreshCatalog(async url=>url.includes('/models')?
    {data:[{id:settings.model}]}:{data:[
      {model_id:settings.model,status:0,safety_retention:true,tag:'excluded'},
      {model_id:settings.model,status:0,safety_retention:false,tag},
    ]});
  let resolve;
  p.renewStrict=()=>new Promise(done=>resolve=done);
  p.start(q);await Promise.resolve();p.stop();resolve();await tick();
  assert.equal(p.state,'idle');assert.equal(bodies.length,0);assert.deepEqual(errors,[]);
  p.start(q);await Promise.resolve();current.consent=false;resolve();await tick();
  assert.equal(p.state,'idle');assert.equal(bodies.length,0);assert.match(errors.pop(),/授权/);
  current.consent=true;
  p.renewStrict=async()=>{};
  p.start(q);await tick();assert.equal(bodies.length,0);assert.match(errors.pop(),/严格路由/);
  current.strictSpeechRoutes=false;p.start(q);await tick();p.stop();
  current.strictSpeechRoutes=true;p.renewStrict=()=>refresh('sample-a');
  p.start(q);await tick();p.stop();
  await refresh('sample-b');p.start(q);await tick();
  assert.deepEqual(bodies.map(body=>body.provider.only),[undefined,['sample-a'],['sample-b']]);
  assert.equal(audios.length,3);assert.deepEqual(errors,[]);p.clearCache();
});

test('an expired strict catalog renews anonymously; failed renewal cannot fall back or retry',async t=>{
  const models={data:[{id:settings.model}]};
  const endpoints={data:[{model_id:settings.model,status:0,safety_retention:false,tag:'sample-route'}]};
  const rows=url=>url.includes('/models')?models:endpoints;
  let now=Date.now(),fail=false;
  t.mock.method(Date,'now',()=>now);
  await catalog.refreshCatalog(async url=>rows(url));
  const publicReads=[],requests=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    publicReads.push({url,init});
    if(fail)throw Error('Fictional catalog outage');
    return Response.json(rows(url));
  });
  const {p,errors}=setup(async(_,init)=>{requests.push(JSON.parse(init.body));return audio();});
  p.settings=()=>({...settings,strictSpeechRoutes:true});
  now+=3600001;
  p.start(q);await tick();
  assert.deepEqual(requests[0].provider.only,['sample-route']);
  assert.equal(publicReads.length,2);
  now+=3600001;fail=true;
  p.audio.onended();await tick();
  assert.equal(p.state,'idle');assert.equal(requests.length,1);
  assert.equal(publicReads.length,4);assert.match(errors.at(-1),/严格路由/);
  for(const {url,init} of publicReads){
    assert.ok(['https://openrouter.ai/api/v1/models?output_modalities=speech','https://openrouter.ai/api/v1/endpoints/zdr'].includes(url));
    assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');
    assert.equal(init.referrerPolicy,'no-referrer');assert.equal(init.headers,undefined);
    assert.equal(init.body,undefined);
  }
  p.clearCache();
});
