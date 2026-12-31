import { createElement, Play, Pause, Square, SkipBack, SkipForward, X, FileText, TextSelect, ListStart, ExternalLink } from 'lucide';
import cat from '../vendor/mobile/cat-button.js';
import { SpeechPlayer } from './speech.js';
import chunker from '../vendor/mobile/sentence-chunker.js';
import speechText from '../vendor/mobile/speech-text.js';
import core from '@laginae/note-reader-core';
import { bindReadingPreview } from '../vendor/web/src/reading-preview.js';
import { passageSeek } from '../vendor/web/src/passage-seek.js';

// This panel belongs to the host DOM: it must never collect keys or import files.
export function createCompatReader(root, { read, highlight, clear, close }) {
  const panel=document.createElement('section');panel.className='compat';panel.setAttribute('aria-label','兼容朗读面板');
  const style=document.createElement('style');
  style.textContent=`.compat{position:fixed;right:12px;bottom:12px;width:min(440px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;box-sizing:border-box;background:#fff;color:#232d2b;border:1px solid #b8c9c6;border-radius:8px;box-shadow:0 6px 32px #0003;font:14px/1.5 system-ui,sans-serif;letter-spacing:0;padding:12px}.compat *{box-sizing:border-box}.compat header{display:flex;gap:8px;align-items:center}.compat h2{font-size:16px;margin:0;flex:1}.compat button{display:inline-flex;align-items:center;justify-content:center;gap:6px;width:auto;min-height:36px;height:auto;padding:6px;border:1px solid #cbd7d2;border-radius:5px;background:white;color:inherit;box-shadow:none;font:inherit}.compat button:disabled{opacity:.45;cursor:default}.compat button:hover{background:#eef5f3}.compat .icon{width:36px;height:36px;flex:0 0 36px;padding:7px}.compat svg{width:18px;height:18px}.compat .compat-sources{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:10px 0}.compat .compat-sources button:last-child{grid-column:1/-1}.compat .compat-transport{display:flex;gap:8px;align-items:center}.compat .compat-state{flex:1;font-size:12px;min-width:0}.compat .compat-preview{max-height:180px;overflow:auto;overflow-wrap:anywhere;white-space:pre-wrap;line-height:1.8;border-block:1px solid #dde3e1;padding:10px 0;margin:10px 0}.compat .compat-note{font-size:12px;color:#5e6965;margin:8px 0}.compat .compat-error{font-size:13px;background:#fff3e6;color:#8a3b17;padding:8px;overflow-wrap:anywhere}.compat label{display:block;margin-top:8px;font-size:13px}.compat select{width:100%;min-height:36px;font:inherit;background:white;color:inherit;border:1px solid #cbd7d2;border-radius:4px;padding:5px}.compat input[type=range]{width:100%;accent-color:#147d73;margin:10px 0}.compat a{color:#147d73;display:inline-flex;align-items:center;gap:6px}.compat [hidden]{display:none!important}@media(max-width:350px){.compat{padding:8px}.compat .compat-transport{gap:5px}}`;
  style.textContent += '\n.compat button svg, .compat button svg * {pointer-events:none}\n'+__CAT_STYLE__;
  root.append(style,panel);
  function element(tag,parent,text){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;parent.append(el);return el;}
  function button(parent,label,icon,action,iconOnly=false){
    const el=element('button',parent);el.type='button';el.title=label;el.ariaLabel=label;
    el.append(createElement(icon));if(iconOnly)el.className='icon';else el.append(document.createTextNode(label));
    el.onclick=event=>{if(event.isTrusted)action();};return el;
  }
  const header=element('header',panel);element('h2',header,'CozyCat · 本机语音');
  button(header,'关闭并停止',X,()=>{resetPanel();panel.hidden=true;close();},true);
  element('p',panel,'兼容模式：隔离面板未能启动。在线音色和 PDF 请在独立阅读页使用。').className='compat-note';
  const sources=element('div',panel);sources.className='compat-sources';
  button(sources,'网页正文',FileText,()=>load('article'));
  button(sources,'网页选区',TextSelect,()=>load('selected'));
  button(sources,'从选区继续',ListStart,()=>load('from'));
  const transport=element('div',panel);transport.className='compat-transport';
  const previous=button(transport,'上一段',SkipBack,()=>player.seek(player.index-1),true);
  const play=button(transport,'播放',Play,()=>{
    error.hidden=true;
    if(player.state==='playing'||player.state==='paused')player.toggle();
    else if(queue.length) {
      if (modeSelect.value==='selection' && sourceMode!=='selected') { notify('请先载入网页选区。');return; }
      player.start(queue,0,{mode:modeSelect.value,gap:gap.value},sourceMode==='selected');
      modeSelect.value='off';
    }
  },true);
  button(transport,'停止',Square,()=>player.stop(),true);
  const next=button(transport,'下一段',SkipForward,()=>player.seek(player.index+1),true);
  const status=element('span',transport,'已就绪');status.className='compat-state';status.setAttribute('role','status');
  const progress=element('input',panel);progress.type='range';progress.min='0';progress.max='1';progress.value='0';progress.ariaLabel='分段进度';
  const updatePassageSlider=passageSeek(progress,()=>player.queue,value=>player.seek(value),true);
  const error=element('p',panel);error.className='compat-error';error.hidden=true;error.setAttribute('role','status');
  const preview=element('div',panel);preview.className='compat-preview';
  const practice=element('details',panel);
  element('summary',practice,'跟读与按钮样式');
  const styleSelect=element('select',element('label',practice,'悬浮播放按钮样式'));
  styleSelect.ariaLabel='悬浮播放按钮样式';
  for(const [id,label] of [['standard','标准图标（默认）'],['cat-static','小橘猫 · 静态'],['cat-animated','小橘猫 · 动态'],['cat-full','全身小橘猫']])
    styleSelect.append(new Option(label,id));
  styleSelect.onchange=()=>render(player);
  const modeSelect=element('select',element('label',practice,'重复方式'));
  for(const [value,title] of [['off','关闭'],['loop','循环本句'],['2','每句 2 遍'],['3','每句 3 遍'],['5','每句 5 遍'],['selection','循环网页选区']])
    modeSelect.append(new Option(title,value));
  const gap=element('select',element('label',practice,'间隔'));
  for(const value of ['0','1','2','3','match'])gap.append(new Option(value==='match'?'与朗读时长相同':value+' 秒',value));
  gap.value='1';
  const skip=button(practice,'跳过间隔',SkipForward,()=>player.practice?.skipGap());
  const exit=button(practice,'退出跟读',X,()=>{player.practice?.configure({mode:'off'});render(player);});
  const voiceLabel=element('label',panel,'本机音色');const voice=element('select',voiceLabel);voice.ariaLabel='本机音色';
  const rateLabel=element('label',panel,'倍速');const rate=element('select',rateLabel);rate.ariaLabel='倍速';rate.title='新倍速从下一段生效';
  const prose=element('select',element('label',panel,'正文括号读法'));prose.ariaLabel='正文括号读法';
  for(const [v,label] of [['natural','自然停顿'],['keep','保留原始标点'],['omit','跳过括号及内容']])prose.add(new Option(label,v));
  const tableLabel=element('label',panel,'表格朗读策略'),tableMode=element('select',tableLabel);
  for(const [value,title]of [['smart','智能：跳过长数字表格'],['all','完整朗读表格'],['skip','跳过已识别表格']])tableMode.append(new Option(title,value));
  const repeatLabel=element('label',panel),repeatHeaders=element('input',repeatLabel);repeatHeaders.type='checkbox';repeatHeaders.checked=true;
  repeatLabel.append(document.createTextNode('每行重复表头'));
  const choice=(title,options)=>{const el=element('select',element('label',panel,title));el.ariaLabel=title;for(const [value,label]of options)el.append(new Option(label,value));return el;};
  const fn=choice('简单函数读法',[['of','保留 of'],['compact','省略 of']]),interval=choice('区间读法',[['precise','保留端点条件'],['range','只读起点到终点']]);
  const examples=element('details',panel);element('summary',examples,'实际读法预览（本地文字）');
  const optionsFor=text=>({proseBrackets:prose.value,academicMathMode:'smart',academicMathStyle:'concise',academicSkipNotice:true,academicTableMode:tableMode.value,academicTableRepeatHeaders:repeatHeaders.checked,academicFunctionStyle:fn.value,academicIntervalStyle:interval.value,mathReadingLanguage:/[\u3400-\u9fff]/.test(text)?'chinese':'english'});
  const refreshPreview=bindReadingPreview(examples,()=>null,()=>'zh-CN',text=>speechText.sanitizeAcademicTextForSpeech(text,optionsFor(text)));
  for(const n of [.75,1,1.25,1.5,1.75,2])rate.append(new Option(n+'x',String(n),false,n===1));
  const link=element('a',panel,'独立阅读页');link.href='https://laginae.github.io/cozy-read-aloud-web/';link.target='_blank';link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';link.append(createElement(ExternalLink));
  let queue=[],player,sourceBlocks=[],sourceMode='';
  for(const control of [tableMode,repeatHeaders,fn,interval,prose])control.onchange=event=>{if(event.isTrusted){refreshPreview();load(null);}};
  const voices=()=>speechSynthesis.getVoices().filter(v=>v.localService===true);
  const updateVoices=()=>{
    const before=voice.value;voice.replaceChildren(new Option('自动匹配语言',''));
    for(const v of voices())voice.append(new Option(v.name+' · '+v.lang,v.voiceURI));
    if([...voice.options].some(v=>v.value===before))voice.value=before;
  };
  const notify=text=>{error.textContent=text;error.hidden=false;};
  const render=p=>{
    const active=p.state==='playing'||p.state==='paused';
    play.ariaLabel=play.title=p.state==='playing'?'暂停':p.state==='paused'?'继续':'播放';
    const target=cat.floatingIconTarget(play,active?styleSelect.value:'standard',
      p.state==='paused'?'paused':p.practice?.waiting?'resting':'playing');
    target.replaceChildren(createElement(p.state==='playing'?Pause:Play));play.disabled=!queue.length;
    status.textContent=({idle:'已就绪',playing:'朗读中',paused:'已暂停',ended:'已读完'})[p.state]+(queue.length?` · ${Math.min(p.index+1,queue.length)}/${queue.length}`:'');
    const units=p.queue.length?p.queue:queue;
    const loop=active && p.practice?.mode!=='off' && p.practice;
    if (loop) status.textContent=loop.mode==='selection'?'第 '+loop.selectionPass+' 遍':loop.pass+'/'+(loop.mode==='loop'?'∞':loop.mode);
    modeSelect.disabled=gap.disabled=active;
    skip.disabled=!loop?.waiting||p.state==='paused';exit.disabled=!loop;
    previous.disabled=!units.length||p.index<=0;next.disabled=!units.length||p.index>=units.length-1;
    updatePassageSlider(p.index,units.length);
    preview.textContent=units[p.index]?.text||units[0]?.text||'';
    if(active)highlight(units[p.index]?.source,true);else clear();
  };
  player=new SpeechPlayer({synth:speechSynthesis,Utterance:SpeechSynthesisUtterance,rate:()=>Number(rate.value),
    voice:text=>{const list=voices(),lang=/[\u3400-\u9fff]/.test(text)?'zh':'en';return list.find(v=>v.voiceURI===voice.value)||list.find(v=>v.lang.toLowerCase().startsWith(lang))||list[0];},
    onchange:render,onerror:text=>notify(voices().length?text:'浏览器没有提供本机音色。请安装系统语音，或在独立阅读页选择在线音色。')});
  voice.onchange=event=>{if(event.isTrusted)player.stop();};
  function resetPanel(){
    queue=[];sourceBlocks=[];sourceMode='';error.hidden=true;
    player.stop(true);
  }
  function load(mode){
    queue=[];player.stop(true);error.hidden=true;
    try{
      if(mode){sourceMode=mode;sourceBlocks=[];sourceBlocks=read(mode);}
      queue=sourceBlocks.flatMap((block,source)=>{
        const options=optionsFor(block.text);
        const raw=block.table?[block.table.caption,core.formatTableForSpeech(block.table.headers,block.table.rows,options)].filter(Boolean).join('\n'):block.text;
        const text=speechText.sanitizeExtractedTextForSpeech(raw,options);
        return chunker.splitTextForSpeechChunks(text,[240]).map(text=>({text,source}));
      });
      if(!queue.length)throw Error('没有可朗读的文字，请重新选择范围。');
      player.queue=queue;
    }catch(e){notify(e.message||'无法读取网页文字。');}
    render(player);
  }
  speechSynthesis.addEventListener('voiceschanged',updateVoices);updateVoices();render(player);
  return {
    open(mode){panel.hidden=false;if(mode||!queue.length)load(mode||'article');else player.stop();},
    dispose(){resetPanel();speechSynthesis.removeEventListener('voiceschanged',updateVoices);panel.remove();style.remove();},
  };
}
