import catalog from '@laginae/note-reader-core/speech-catalog';
import directory from '../vendor/mobile/catalog-client.js';
import * as practice from './practice.js';
import { audioGain } from '../vendor/web/src/browser-playback.js';
export const ENDPOINT = 'https://openrouter.ai/api/v1/audio/speech';
export const MIMO_ENDPOINT = 'https://api.xiaomimimo.com/v1/chat/completions';
export const MIMO_VOICES = ['白桦','苏打','冰糖','茉莉','Mia','Chloe','Milo','Dean'];
export const MAX_SCOPE = 20000;
function validate(text, settings) {
  if (!['openrouter','mimo'].includes(settings.engine)) throw Error('请选择支持的在线语音引擎。');
  if (settings.consent !== true || typeof settings.key !== 'string' || !settings.key.trim() || /[\r\n]/.test(settings.key))
    throw Error('请填写会话密钥，并确认在线处理授权。');
  const limit=settings.engine==='mimo'?200:500;
  if (typeof text!=='string' || !text.trim() || text.length>limit)
    throw Error('单段文字须为 1 至 '+limit+' 字符，请缩小朗读范围。');
  if(settings.engine==='mimo') {
    if(!MIMO_VOICES.includes(settings.voice))throw Error('请选择受支持的 MiMo 音色。');
    return;
  }
  if (settings.strictSpeechRoutes!==undefined && typeof settings.strictSpeechRoutes!=='boolean')
    throw Error('请检查严格路由设置。');
  if (typeof settings.model!=='string' || !/^[\w.:-]+\/[\w.:-]+$/.test(settings.model) || typeof settings.voice!=='string' || !settings.voice.trim() || settings.voice.length > 160)
    throw Error('请检查 OpenRouter 模型 ID 和音色 ID。');
}
export function requestBody(text, settings) {
  validate(text,settings);
  if(settings.engine==='mimo') {
    return {model:'mimo-v2.5-tts',messages:[{role:'user',content:'Read the supplied text exactly once, in order, at normal speed. Never restart a sentence after a formula. Stop at the end. Do not summarize or add words.'},{role:'assistant',content:text}],audio:{format:'wav',voice:settings.voice},stream:false};
  }
  return {model:settings.model,input:text,voice:settings.voice.trim(),response_format:'mp3',provider:catalog.routerPolicy(settings.model,settings.strictSpeechRoutes)};
}
function checkAbort(signal) {
  if(signal?.aborted) throw new DOMException('已停止合成。','AbortError');
}
function cancelStream(stream) {
  try { stream?.cancel()?.catch(()=>{}); } catch {}
}
export async function requestAudio(text, settings, signal, fetcher = fetch) {
  checkAbort(signal);
  const body = requestBody(text,settings);
  const mimo=settings.engine==='mimo',name=mimo?'MiMo':'OpenRouter';
  let response;
  try {
    response = await fetcher(mimo?MIMO_ENDPOINT:ENDPOINT,{method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal,
      headers:{...(mimo?{'api-key':settings.key.trim()}:{Authorization:`Bearer ${settings.key.trim()}`}), 'Content-Type':'application/json'},body:JSON.stringify(body)});
  } catch {
    checkAbort(signal);
    throw Error(`无法连接 ${name}：请检查网络、浏览器跨域限制或网站安全策略。未重试、未切换服务。`);
  }
  if(signal?.aborted) {cancelStream(response.body);checkAbort(signal);}
  if(!response.ok) {
    cancelStream(response.body);
    // Do not display provider bodies: they can echo private input or credentials.
    const messages={400:'服务方拒绝此段，请检查模型、音色或文本格式；不代表额度不足。',401:'密钥未通过验证。',402:'服务方报告额度或支付问题。',403:mimo?'访问被拒绝，请检查权限。':'访问被拒绝，请检查权限和 ZDR 路由。',404:'模型或接口不可用。',429:'请求过于频繁，请稍后再试。'};
    throw Error(`${name} HTTP ${response.status}。${messages[response.status]||'服务暂不可用。'}未自动重试${mimo?'。':'，ZDR 要求保持不变。'}`);
  }
  const type=response.headers.get('content-type')||'';
  if(!(mimo ? /^application\/json(;|$)/i.test(type) : /^audio\/(mpeg|mp3|wav|x-wav|wave|ogg|mp4)(;|$)/i.test(type))) {
    cancelStream(response.body);throw Error('服务没有返回受支持的音频响应。');
  }
  const limit=(mimo?24:16)*1024*1024;
  if(Number(response.headers.get('content-length'))>limit) {cancelStream(response.body);throw Error('音频超过 16 MiB 限制。');}
  if(!response.body?.getReader) throw Error('浏览器不支持有界音频下载。');
  const reader=response.body.getReader(),parts=[];
  const cancel=()=>cancelStream(reader);
  signal?.addEventListener('abort',cancel,{once:true});
  let size=0;
  try {
    for(;;){
      const {value,done}=await reader.read().catch(()=>{
        checkAbort(signal);throw Error('音频下载中断，未自动重试。');
      });
      checkAbort(signal);
      if(done) break;
      size+=value.byteLength;
      if(size>limit){cancel();throw Error('音频超过 16 MiB 限制。');}
      parts.push(value);
    }
  } finally {signal?.removeEventListener('abort',cancel);reader.releaseLock();}
  if(!size) throw Error('服务返回了空音频。');
  const blob=new Blob(parts,{type});
  if(!mimo)return blob;
  const source=await blob.text();
  checkAbort(signal);
  return decodeMimo(source);
}
export function decodeMimo(source) {
  let response;
  try{response=JSON.parse(source);}catch{throw Error('MiMo 音频响应格式无效。');}
  const choice=response.choices?.[0],data=choice?.message?.audio?.data;
  if(response.error || choice?.finish_reason!=='stop')throw Error('MiMo 未确认本段完整生成，已停止，不会自动跳过或重试。请缩短选区后重试。');
  if(typeof data!=='string'||!data.length||data.length%4||data.length>23*1024*1024||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw Error('MiMo 返回了无效或过大的音频。');
  const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
  const view=new DataView(bytes.buffer),ascii=(a,b)=>String.fromCharCode(...bytes.subarray(a,b));
  if(bytes.length<44||bytes.length>16*1024*1024||ascii(0,4)!=='RIFF'||ascii(8,12)!=='WAVE'||view.getUint32(4,true)+8!==bytes.length)throw Error('MiMo WAV 音频不完整，已停止。');
  let position=12,format=false,audio=false;
  while(position+8<=bytes.length){
    const id=ascii(position,position+4),size=view.getUint32(position+4,true),end=position+8+size;
    if(end>bytes.length)throw Error('MiMo WAV 音频不完整，已停止。');
    if(id==='fmt ')format=size>=16;
    if(id==='data')audio=size>0;
    position=end+(size%2);
  }
  if(!format||!audio||position!==bytes.length)throw Error('MiMo WAV 音频结构无效。');
  return new Blob([bytes],{type:'audio/wav'});
}
function sameSession(a,b) {
  return a?.consent===true && b.consent===true && a.engine===b.engine && a.key===b.key &&
    a.model===b.model && a.voice===b.voice && a.strictSpeechRoutes===b.strictSpeechRoutes;
}
function audioKey(text,s) {
  // Include the effective endpoint filter, never the credential.
  return JSON.stringify([s.engine,s.strictSpeechRoutes===true,requestBody(text,s)]);
}
export class ApiPlayer {
  #session;
  #playId=0;
  constructor({settings,rate,onchange,onerror,fetcher=fetch,AudioClass=Audio,urls=URL,timeout=60000,renewStrict=directory.renewStrictCatalog}) {
    Object.assign(this,{settings,rate,onchange,onerror,fetcher,AudioClass,urls,timeout,renewStrict});
    this.queue=[];this.index=0;this.state='idle';this.epoch=0;this.cache=new Map();
  }
  release() {
    this.controller?.abort();this.controller=null;
    clearTimeout(this.timer);
    if(this.audio){this.audio.pause();this.audio.removeAttribute('src');this.audio.load();this.audio=null;}
    if(this.url)this.urls.revokeObjectURL(this.url);
    this.url=null;
  }
  stop(clear=false) {
    this.epoch++;practice.reset(this);this.pendingEnd=false;this.release();
    if(clear){this.queue=[];this.index=0;this.cache.clear();this.#session=null;}
    this.state='idle';this.onchange(this);
  }
  clearCache() {this.stop(true);}
  current(token) {
    if(token!==this.epoch)return false;
    if(sameSession(this.#session,this.settings()))return true;
    this.clearCache();
    this.onerror('语音配置或授权已更改，已停止播放。');
    return false;
  }
  available(index) {
    const s=this.settings();
    if(!sameSession(this.#session,s) || !this.queue[index])return false;
    try {return this.cache.has(audioKey(this.queue[index].text,s));}catch{return false;}
  }
  start(queue,index=0,options,selection=false) {
    const s={...this.settings()};
    this.stop(!sameSession(this.#session,s));
    this.queue=[];this.index=0;
    const total=queue.reduce((n,item)=>n+item.text.length,0);
    try {
      if(total>MAX_SCOPE) throw Error(`本次朗读范围超过 ${MAX_SCOPE.toLocaleString('en-US')} 字符，请选择较小范围以控制费用。`);
      for(const item of queue)validate(item.text,s);
      practice.setup(this,queue,index,options,selection);
    } catch(error){this.onchange(this);this.onerror(error.message);return;}
    this.#session=s;
    if(queue.length)void this.speak();
  }
  async speak() {
    const token=++this.epoch;this.pendingEnd=false;this.release();
    const item=this.queue[this.index];if(!item)return this.stop();
    if(!this.current(token))return;
    const s=this.#session;
    this.state='loading';this.onchange(this);
    // Let a same-turn stop or source replacement cancel before any dispatch.
    await Promise.resolve();
    if(!this.current(token))return;
    try {
      this.timer=setTimeout(()=>{
        if(token!==this.epoch)return;
        this.stop();this.onerror('合成超时，未自动重试。已发出的请求仍可能计费。');
      },this.timeout);
      if(s.engine==='openrouter' && s.strictSpeechRoutes===true && !catalog.currentCatalog()) {
        await this.renewStrict();
        if(!this.current(token))return;
      }
      const key=audioKey(item.text,s);
      let blob=this.cache.get(key);
      if(!blob){
        if(this.practice?.cacheOnly || this.practice?.visited.has(this.index)) throw Error('缓存已清理，已停止跟读，未重新合成。');
        const controller=this.controller=new AbortController();
        blob=await requestAudio(item.text,s,controller.signal,this.fetcher);
        if(!this.current(token) || controller.signal.aborted)return;
        if(key!==audioKey(item.text,s))throw Error('语音路由已更改，已停止播放。');
        this.controller=null;
        this.cache.set(key,blob);
        while(this.cache.size>8 || [...this.cache.values()].reduce((n,b)=>n+b.size,0)>16*1024*1024)this.cache.delete(this.cache.keys().next().value);
      } else {this.cache.delete(key);this.cache.set(key,blob);}
      clearTimeout(this.timer);
      const gain = this.leveling?.() ? await audioGain(blob) : 1;
      if(!this.current(token) || this.sleep?.sync())return;
      this.levelGain = gain;
      this.url=this.urls.createObjectURL(blob);
      const audio=this.audio=new this.AudioClass(this.url);
      if (gain !== 1) audio.volume = gain;
      audio.playbackRate=this.rate();
      this.practice?.began(this.index);
      let ended=false;
      audio.onended=()=>{
        if(ended||!this.current(token))return;ended=true;
        if(this.state==='paused'){this.pendingEnd=true;return;}
        this.advance();
      };
      audio.onerror=()=>{if(ended||token!==this.epoch)return;this.cache.delete(key);this.stop();this.onerror('音频无法播放，请更换音色或重试当前段。');};
      await this.playAudio(token);
    } catch(error) {
      if(!this.current(token))return;
      this.stop();this.onerror(error.message);
    }
  }
  async playAudio(token) {
    const id=++this.#playId;
    try {
      await this.audio.play();
      if(id!==this.#playId || !this.current(token))return;
      this.state='playing';this.onchange(this);
    } catch(error) {
      if(id!==this.#playId || !this.current(token))return;
      this.stop();this.onerror(error?.name==='NotAllowedError'?'浏览器暂时阻止播放，请点击播放重试；已合成音频会从会话缓存复用。':'浏览器无法播放音频，请点击播放重试。');
    }
  }
  toggle() {
    if(!['playing','paused'].includes(this.state) || !this.current(this.epoch))return;
    if (practice.toggleGap(this)) return;
    this.practice?.pause(this.state==='playing');
    if(this.state==='playing'){this.#playId++;this.state='paused';this.audio.pause();this.onchange(this);}
    else if(this.state==='paused'){
      this.state='playing';
      if(this.pendingEnd){this.advance();return;}
      void this.playAudio(this.epoch);
      this.onchange(this);
    }
  }
  advance(){practice.advance(this);}
  seek(index){practice.move(this,index);}
  updateRate() {if(this.audio)this.audio.playbackRate=this.rate();}
}
