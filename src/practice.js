import {ListeningPractice, missingAudio} from '../vendor/web/src/practice-session.js';

export function setup(p,queue,index,options,selection) {
  if (options && options.mode!=='off') {
    p.practice=new ListeningPractice(options,selection);
    p.practiceSource=queue;
    const plan=p.practice.plan(queue,index);
    queue=plan.items;index=plan.index;
  }
  p.queue=queue;
  p.index=Math.max(0,Math.min(queue.length-1,index));
}
export function reset(p) {
  p.practice?.interrupt();
  if (p.practiceSource) {
    p.index=p.queue[p.index]?.originalIndex ?? p.index;
    p.queue=p.practiceSource;
  }
  p.practice=null;p.practiceSource=null;p.pendingStart=false;p.advancing=false;
}
export function move(p,index) {
  if (!p.queue.length || !Number.isInteger(index)) return;
  index=Math.max(0,Math.min(p.queue.length-1,index));
  if (p.state==='loading' && index===p.index) return;
  if ((p.practice?.cacheOnly || p.practice?.visited.has(index)) && p.available && !p.available(index)) {
    p.onerror(missingAudio);return;
  }
  p.practice?.move();
  p.pendingEnd=false;p.advancing=false;
  p.index=index;
  if (p.state==='paused') {
    p.epoch++;
    if (p.release) p.release();
    else {p.utterance=null;p.synth.cancel();}
    p.pendingStart=true;p.onchange(p);
  } else void p.speak();
}
export function toggleGap(p) {
  if(p.pendingStart) {p.pendingStart=false;void p.speak();return true;}
  if (!p.advancing && !p.practice?.waiting) return false;
  p.state=p.state==='paused'?'playing':'paused';
  p.practice?.pause(p.state==='paused');
  p.onchange(p);
  return true;
}
export function advance(p) {
  if (p.sleep?.ended()) return;
  // Retire the finished media before waiting, even for a zero-length gap.
  const token=++p.epoch;
  p.advancing=true;
  p.pendingEnd=false;
  const next=index=>{
    if (token!==p.epoch) return;
    p.advancing=false;
    p.index=index;
    if (index>=p.queue.length) {
      p.release?.();p.utterance=null;reset(p);
      p.state='ended';p.onchange(p);
    } else if (p.state==='paused') {p.pendingStart=true;p.onchange(p);}
    else void p.speak();
  };
  if (!p.practice) { next(p.index+1);return; }
  const ms=p.audio?.duration*1000/p.rate();
  void p.practice.after(p.index,p.queue,i=>token===p.epoch && (!p.available || p.available(i)),()=>{if(token===p.epoch)p.onchange(p);},ms)
    .then(next).catch(error=>{if(token===p.epoch){p.stop();p.onerror(error.message);}});
}
