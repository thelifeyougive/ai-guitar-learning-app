/* Crystal Guitar Lab
   Vanilla JS. No build step. Designed for a Capacitor www/ folder.
   Audio: Web Audio API + autocorrelation. AI: user-supplied Gemini key. */
'use strict';

/* ---------- small helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let toastTimer;
function toast(msg){ const t=$('#toast'); t.textContent=msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.remove('show'),3400); }
function hashCode(str){ let h=5381; for(let i=0;i<str.length;i++) h=((h<<5)+h+str.charCodeAt(i))>>>0; return h.toString(36); }

/* ---------- music theory ---------- */
const NOTE_NAMES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const STANDARD=[40,45,50,55,59,64]; // low E -> high e, as MIDI notes
const TUNINGS={
  standard:{label:'Standard',strings:STANDARD},
  dropd:{label:'Drop D',strings:[38,45,50,55,59,64]},
  half:{label:'Half-step down',strings:[39,44,49,54,58,63]},
  openg:{label:'Open G',strings:[38,43,50,55,59,62]}
};
const midiToFreq=m=>440*Math.pow(2,(m-69)/12);
const freqToMidi=f=>69+12*Math.log2(f/440);
const midiName=m=>NOTE_NAMES[((Math.round(m)%12)+12)%12]+(Math.floor(Math.round(m)/12)-1);
const pitchClass=m=>((Math.round(m)%12)+12)%12;
function parseNote(token){
  const m=String(token).trim().match(/^([A-Ga-g])(#|b)?(-?\d)$/); if(!m) return null;
  let pc={C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1].toUpperCase()];
  if(m[2]==='#') pc++; if(m[2]==='b') pc--;
  return (parseInt(m[3],10)+1)*12+pc;
}
const CHORDS={
  Em:{frets:[0,2,2,0,0,0],fingers:[0,2,3,0,0,0],root:40},
  Am:{frets:[-1,0,2,2,1,0],fingers:[0,0,2,3,1,0],root:45},
  C:{frets:[-1,3,2,0,1,0],fingers:[0,3,2,0,1,0],root:48},
  G:{frets:[3,2,0,0,0,3],fingers:[2,1,0,0,0,3],root:43},
  D:{frets:[-1,-1,0,2,3,2],fingers:[0,0,0,1,3,2],root:50},
  E:{frets:[0,2,2,1,0,0],fingers:[0,2,3,1,0,0],root:40},
  A:{frets:[-1,0,2,2,2,0],fingers:[0,0,1,2,3,0],root:45},
  Dm:{frets:[-1,-1,0,2,3,1],fingers:[0,0,0,2,3,1],root:50},
  F:{frets:[1,3,3,2,1,1],fingers:[1,3,4,2,1,1],root:41},
  Bm:{frets:[-1,2,4,4,3,2],fingers:[0,1,3,4,2,1],root:47},
  'E5':{frets:[0,2,2,-1,-1,-1],fingers:[0,2,3,0,0,0],root:40},
  'A5':{frets:[-1,0,2,2,-1,-1],fingers:[0,0,2,3,0,0],root:45}
};
const SCALES=[
  {name:'E minor pentatonic',notes:'E  G  A  B  D  E',tab:'e|---0--3---|\nB|---0--3---|\nG|---0--2---|\nD|---0--2---|\nA|---0--2---|\nE|---0--3---|'},
  {name:'A minor pentatonic (box 1)',notes:'A  C  D  E  G  A',tab:'e|---5--8---|\nB|---5--8---|\nG|---5--7---|\nD|---5--7---|\nA|---5--7---|\nE|---5--8---|'},
  {name:'G major scale',notes:'G  A  B  C  D  E  F#  G',tab:'Play it slowly, one note per click of the metronome.'},
  {name:'C major scale',notes:'C  D  E  F  G  A  B  C',tab:'No sharps or flats — every white piano key.'}
];

/* ---------- persistent state ---------- */
const STATE_KEY='crystalGuitarLab.v1';
const defaultState={xp:0,completed:[],streak:0,lastPracticeDay:'',practiceSeconds:0,savedRiffs:[],switchBest:0,checklist:{}};
let state={...defaultState};
try{ state={...defaultState,...JSON.parse(localStorage.getItem(STATE_KEY)||'{}')}; }catch(e){ state={...defaultState}; }
function saveState(){ localStorage.setItem(STATE_KEY,JSON.stringify(state)); renderProgress(); }
function touchStreak(){
  const today=new Date().toDateString();
  if(state.lastPracticeDay===today) return;
  const yesterday=new Date(Date.now()-864e5).toDateString();
  state.streak=state.lastPracticeDay===yesterday?state.streak+1:1;
  state.lastPracticeDay=today;
}
function addXp(amount,why){
  state.xp+=amount; touchStreak(); saveState();
  if(why) toast(`+${amount} XP — ${why}`);
}
const levelInfo=()=>{ const level=Math.floor(state.xp/200)+1; return {level,into:state.xp%200,pct:(state.xp%200)/2}; };

/* ---------- appearance settings (v1.0.1) ---------- */
const APPEARANCE_KEY='cgl-appearance-v1';
const APP_VERSION='1.0.1';
const defaultAppearance={accent:'#35e6ff',glass:6,blur:22,glow:55,radius:24,animSpeed:100,micSensitivity:180,bgAnim:true,reduceMotion:false};
let appearance={...defaultAppearance};
function loadAppearance(){
  try{ appearance={...defaultAppearance,...JSON.parse(localStorage.getItem(APPEARANCE_KEY)||'{}')}; }
  catch(e){ appearance={...defaultAppearance}; }
  // Clamp anything stale/hand-edited so a bad value can't break the UI.
  if(!/^#[0-9a-f]{6}$/i.test(appearance.accent)) appearance.accent=defaultAppearance.accent;
  appearance.glass=clamp(+appearance.glass||defaultAppearance.glass,2,18);
  appearance.blur=clamp(+appearance.blur||0,0,40);
  appearance.glow=clamp(+appearance.glow||0,0,100);
  appearance.radius=clamp(+appearance.radius||defaultAppearance.radius,8,36);
  appearance.animSpeed=clamp(+appearance.animSpeed||defaultAppearance.animSpeed,25,200);
  appearance.micSensitivity=clamp(+appearance.micSensitivity||defaultAppearance.micSensitivity,50,400);
  appearance.bgAnim=appearance.bgAnim!==false;
  appearance.reduceMotion=!!appearance.reduceMotion;
  return appearance;
}
function saveAppearance(){ try{ localStorage.setItem(APPEARANCE_KEY,JSON.stringify(appearance)); }catch(e){} }
function applyAppearance(){
  const r=document.documentElement.style;
  r.setProperty('--accent',appearance.accent);
  r.setProperty('--cyan',appearance.accent); // existing rules reference --cyan
  r.setProperty('--glass-opacity',(appearance.glass/100).toFixed(3));
  r.setProperty('--glass-blur',appearance.blur+'px');
  r.setProperty('--glow',(appearance.glow/100).toFixed(2));
  r.setProperty('--radius',appearance.radius+'px');
  r.setProperty('--anim-speed',(appearance.animSpeed/100).toFixed(2));
  document.body.classList.toggle('no-bg-anim',!appearance.bgAnim);
  document.body.classList.toggle('reduce-motion',appearance.reduceMotion);
  if(typeof mic!=='undefined'&&mic.gain) mic.gain.gain.value=appearance.micSensitivity/100;
  syncAppearanceControls();
}
function syncAppearanceControls(){
  const set=(id,val)=>{ const el=$(id); if(el) el.value=val; };
  const label=(id,text)=>{ const el=$(id); if(el) el.textContent=text; };
  set('#accentCustom',appearance.accent);
  set('#setGlass',appearance.glass); label('#glassVal',appearance.glass+'%');
  set('#setBlur',appearance.blur); label('#blurVal',appearance.blur+'px');
  set('#setGlow',appearance.glow); label('#glowVal',appearance.glow+'%');
  set('#setRadius',appearance.radius); label('#radiusVal',appearance.radius+'px');
  set('#setAnimSpeed',appearance.animSpeed); label('#animVal',appearance.animSpeed+'%');
  set('#setMicSensitivity',appearance.micSensitivity); label('#micSensVal',appearance.micSensitivity+'%');
  const bg=$('#setBgAnim'); if(bg) bg.checked=appearance.bgAnim;
  const rm=$('#setReduceMotion'); if(rm) rm.checked=appearance.reduceMotion;
  $$('#accentSwatches .swatch').forEach(b=>b.classList.toggle('active',b.dataset.accent.toLowerCase()===appearance.accent.toLowerCase()));
}
function initAppearance(){
  loadAppearance(); applyAppearance();
  const update=(patch)=>{ appearance={...appearance,...patch}; saveAppearance(); applyAppearance(); };
  $$('#accentSwatches .swatch').forEach(b=>b.addEventListener('click',()=>update({accent:b.dataset.accent})));
  $('#accentCustom')?.addEventListener('input',e=>update({accent:e.target.value}));
  const slider=(id,key)=>$(id)?.addEventListener('input',e=>update({[key]:+e.target.value}));
  slider('#setGlass','glass'); slider('#setBlur','blur'); slider('#setGlow','glow');
  slider('#setRadius','radius'); slider('#setAnimSpeed','animSpeed'); slider('#setMicSensitivity','micSensitivity');
  $('#setBgAnim')?.addEventListener('change',e=>update({bgAnim:e.target.checked}));
  $('#setReduceMotion')?.addEventListener('change',e=>update({reduceMotion:e.target.checked}));
  $('#resetAppearance')?.addEventListener('click',()=>{
    appearance={...defaultAppearance}; saveAppearance(); applyAppearance();
    toast('Appearance reset to Crystal defaults.');
  });
}
window.CGLAppearance={version:APP_VERSION,defaults:defaultAppearance,load:loadAppearance,apply:applyAppearance,get:()=>({...appearance})};

/* ---------- synthesized plucked string (Karplus–Strong) ---------- */
let audioCtx=null; const pluckCache=new Map();
function ensureAudio(){
  if(!audioCtx) audioCtx=new (window.AudioContext||window.webkitAudioContext)();
  if(audioCtx.state==='suspended') audioCtx.resume();
  return audioCtx;
}
function pluck(midi,when=0,volume=.55){
  const ctx=ensureAudio(), freq=midiToFreq(midi), key=Math.round(midi*10);
  if(!pluckCache.has(key)){
    const sr=ctx.sampleRate, dur=2.4, buffer=ctx.createBuffer(1,sr*dur,sr), out=buffer.getChannelData(0);
    const period=Math.max(2,Math.round(sr/freq)), ring=new Float32Array(period);
    for(let i=0;i<period;i++) ring[i]=Math.random()*2-1;
    let idx=0;
    for(let i=0;i<out.length;i++){
      const cur=ring[idx], next=ring[(idx+1)%period];
      const damped=.996*.5*(cur+next); // low-pass feedback = string decay
      ring[idx]=damped; out[i]=cur*(1-i/out.length*.25); idx=(idx+1)%period;
    }
    pluckCache.set(key,buffer);
  }
  const src=ctx.createBufferSource(), gain=ctx.createGain(), filter=ctx.createBiquadFilter();
  src.buffer=pluckCache.get(key); filter.type='lowpass'; filter.frequency.value=5200;
  const t=ctx.currentTime+when;
  gain.gain.setValueAtTime(volume,t); gain.gain.exponentialRampToValueAtTime(.001,t+2.3);
  src.connect(filter).connect(gain).connect(ctx.destination); src.start(t);
}
function strumChord(name){
  const chord=CHORDS[name]; if(!chord) return;
  chord.frets.forEach((fret,i)=>{ if(fret>=0) pluck(STANDARD[i]+fret,i*.055,.42); });
}

/* ---------- microphone pitch engine ---------- */
const mic={stream:null,source:null,gain:null,analyser:null,track:null,raf:0,on:false,starting:false,lastPitchAt:0,lastLevelAt:0,prevRms:0,lastOnsetAt:0,peakRms:0,peakAt:0};
const pitchHandlers=new Set(), onsetHandlers=new Set();
function autoCorrelate(buffer,sampleRate){
  let rms=0; for(const v of buffer) rms+=v*v; rms=Math.sqrt(rms/buffer.length);
  if(rms<.005) return {freq:-1,clarity:0,rms}; // quiet strings count; clarity gate below rejects noise
  const trimmed=buffer.slice();
  let r1=0,r2=trimmed.length-1; const threshold=.2;
  for(let i=0;i<trimmed.length/2;i++) if(Math.abs(trimmed[i])<threshold){r1=i;break;}
  for(let i=1;i<trimmed.length/2;i++) if(Math.abs(trimmed[trimmed.length-i])<threshold){r2=trimmed.length-i;break;}
  const buf=trimmed.slice(r1,r2); if(buf.length<64) return {freq:-1,clarity:0,rms};
  const correlations=new Float32Array(buf.length);
  for(let lag=0;lag<buf.length;lag++){
    let sum=0; for(let i=0;i<buf.length-lag;i++) sum+=buf[i]*buf[i+lag];
    correlations[lag]=sum;
  }
  let d=0; while(d<buf.length-1&&correlations[d]>correlations[d+1]) d++;
  let maxVal=-1,maxPos=-1;
  for(let i=d;i<buf.length;i++) if(correlations[i]>maxVal){maxVal=correlations[i];maxPos=i;}
  if(maxPos<=0) return {freq:-1,clarity:0,rms};
  let shift=0;
  if(maxPos>0&&maxPos<buf.length-1){
    const a=correlations[maxPos-1],b=correlations[maxPos],c=correlations[maxPos+1];
    shift=.5*(a-c)/(a-2*b+c||1);
  }
  const freq=sampleRate/(maxPos+shift);
  const clarity=clamp(maxVal/(correlations[0]||1),0,1);
  if(freq<55||freq>1400) return {freq:-1,clarity,rms};
  return {freq,clarity,rms};
}
function setMicStatus(text,levelText){
  const s=$('#micStatus'); if(s) s.textContent=text;
  if(levelText!==undefined){ const l=$('#micLevelText'); if(l) l.textContent=levelText; }
}
function micErrorMessage(err){
  switch(err?.name){
    case 'NotAllowedError':
    case 'SecurityError':
      return '🎙 Microphone permission is blocked. Allow it in Android Settings > Apps > Crystal Guitar Lab > Permissions > Microphone, then tap Start microphone again.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return '🎙 No microphone was found on this device.';
    case 'NotReadableError':
    case 'AbortError':
      return '🎙 The microphone is busy in another app. Close other apps using the mic (calls, recorder, camera), then try again.';
    default:
      return '🎙 Microphone could not start'+(err?.name?' ('+err.name+')':'')+'. Check the mic permission in Android Settings > Apps > Crystal Guitar Lab > Permissions, then try again.';
  }
}
async function resumeAudio(){
  if(audioCtx&&audioCtx.state!=='running'){ try{ await audioCtx.resume(); }catch(e){} }
}
async function startMic(){
  if(mic.on){ await resumeAudio(); return true; }
  if(mic.starting) return false;
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
    const msg='🎙 Microphone needs a secure context and getUserMedia support, which this WebView is not providing.';
    toast(msg); setMicStatus('Mic unavailable',msg); return false;
  }
  mic.starting=true;
  setMicStatus('🎙 Starting mic…','Waiting for microphone permission…');
  try{
    const ctx=ensureAudio();
    try{
      // Raw audio is best for pitch detection…
      mic.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
    }catch(firstErr){
      // …but some Android WebViews reject those constraints. Plain audio
      // still works for tuning, so fall back before giving up.
      if(firstErr?.name==='NotAllowedError'||firstErr?.name==='SecurityError') throw firstErr;
      mic.stream=await navigator.mediaDevices.getUserMedia({audio:true});
    }
    // Capacitor WebViews often leave the AudioContext suspended even
    // after permission is granted — resume AFTER getUserMedia resolves,
    // otherwise the analyser only ever sees silence.
    await resumeAudio();
    mic.source=ctx.createMediaStreamSource(mic.stream);
    mic.gain=ctx.createGain();
    mic.gain.gain.value=(appearance?.micSensitivity||180)/100; // boost quiet guitars
    mic.analyser=ctx.createAnalyser(); mic.analyser.fftSize=2048; mic.analyser.smoothingTimeConstant=.15;
    mic.source.connect(mic.gain); mic.gain.connect(mic.analyser);
    mic.track=mic.stream.getAudioTracks()[0]||null;
    if(mic.track){
      mic.track.addEventListener('ended',()=>{
        if(!mic.on) return;
        stopMic('🎙 Mic disconnected — tap Start microphone to reconnect.');
        toast('Microphone disconnected. Tap Start microphone to try again.');
      });
      mic.track.addEventListener('mute',()=>{ if(mic.on) setMicStatus('🎙 Mic muted','Mic is muted by the system — check other apps / Android mic privacy settings.'); });
      mic.track.addEventListener('unmute',()=>{ if(mic.on) setMicStatus('🎙 Mic listening','Listening — pluck a string.'); });
    }
    mic.on=true; mic.prevRms=0; mic.peakRms=0;
    setMicStatus('🎙 Mic listening','Listening — pluck a string and watch the level bar.');
    $('#toggleMic').textContent='Stop microphone';
    micLoop(); toast('Microphone on — play a string.');
    return true;
  }catch(err){
    const msg=micErrorMessage(err);
    toast(msg); setMicStatus('Mic blocked',msg);
    mic.stream?.getTracks().forEach(t=>t.stop()); mic.stream=null;
    return false;
  }finally{ mic.starting=false; }
}
function stopMic(statusText){
  mic.on=false; cancelAnimationFrame(mic.raf);
  try{ mic.source?.disconnect(); }catch(e){}
  try{ mic.gain?.disconnect(); }catch(e){}
  try{ mic.analyser?.disconnect(); }catch(e){}
  mic.stream?.getTracks().forEach(t=>t.stop());
  mic.stream=null; mic.source=null; mic.gain=null; mic.analyser=null; mic.track=null;
  const fill=$('#micLevelFill'); if(fill) fill.style.width='0%';
  setMicStatus(statusText||'Mic off',statusText||'Mic off — tap Start microphone');
  const btn=$('#toggleMic'); if(btn) btn.textContent='🎙 Start microphone';
}
/* Android can suspend audio when the app is backgrounded or interrupted;
   wake it back up when the user returns or taps, if the mic is on. */
document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&mic.on) resumeAudio(); });
document.addEventListener('pointerdown',()=>{ if(mic.on) resumeAudio(); },{passive:true});
function updateMicLevel(rms,now){
  if(now-mic.lastLevelAt<90) return; mic.lastLevelAt=now;
  const fill=$('#micLevelFill'); if(!fill) return;
  fill.style.width=clamp(Math.sqrt(rms)*220,0,100).toFixed(1)+'%';
  const label=$('#micLevelText'); if(!label) return;
  label.textContent=rms>.35?'Very loud — move the phone a little further from the guitar.'
    :rms>.02?'Hearing you — nice and clear.'
    :rms>.006?'Hearing sound — pluck a bit harder or raise Mic sensitivity in Progress > Appearance.'
    :'Listening… no sound yet. Pluck a string close to the phone.';
}
function micLoop(){
  if(!mic.on) return;
  mic.raf=requestAnimationFrame(micLoop);
  const now=performance.now(); if(now-mic.lastPitchAt<45) return; mic.lastPitchAt=now;
  const timeData=new Float32Array(mic.analyser.fftSize);
  mic.analyser.getFloatTimeDomainData(timeData);
  const result=autoCorrelate(timeData,audioCtx.sampleRate);
  const freqData=new Uint8Array(mic.analyser.frequencyBinCount);
  mic.analyser.getByteFrequencyData(freqData);
  const binHz=audioCtx.sampleRate/mic.analyser.fftSize;
  let total=0,high=0;
  freqData.forEach((v,i)=>{ total+=v; if(i*binHz>3500) high+=v; });
  const data={...result,highRatio:total?high/total:0,time:now};
  if(data.freq>0){
    data.midiFloat=freqToMidi(data.freq); data.midi=Math.round(data.midiFloat);
    data.cents=Math.round((data.midiFloat-data.midi)*100); data.name=midiName(data.midi);
  }
  // Onset = a fresh pluck / clap / strum (volume suddenly jumps).
  if(data.rms>.04&&data.rms>mic.prevRms*1.7&&now-mic.lastOnsetAt>190){
    mic.lastOnsetAt=now; onsetHandlers.forEach(fn=>fn(data));
  }
  mic.prevRms=data.rms;
  if(data.rms>mic.peakRms||now-mic.peakAt>2500){mic.peakRms=data.rms;mic.peakAt=now;}
  updateMicLevel(data.rms,now);
  updateTuner(data);
  pitchHandlers.forEach(fn=>fn(data));
}
/* A gate stops one sustained note being counted many times. It re-arms
   when the sound decays, so repeated notes need a real re-pluck. */
function makePitchGate(callback,{minClarity=.8,minRms=.012,maxCents=48}={}){
  let armed=true,lastHit=0;
  return data=>{
    if(data.rms<.008) armed=true;
    if(!armed||data.freq<=0||data.clarity<minClarity||data.rms<minRms||Math.abs(data.cents)>maxCents) return;
    if(data.time-lastHit<420) return;
    armed=false; lastHit=data.time; callback(data);
  };
}

/* ---------- tuner ---------- */
let currentTuning='standard';
function renderStrings(){
  const strings=TUNINGS[currentTuning].strings;
  $('#stringRow').innerHTML=strings.map((m,i)=>`
    <button class="string-btn" data-string="${i}" data-midi="${m}">${midiName(m)}<small>${midiToFreq(m).toFixed(1)} Hz</small></button>`).join('');
  $$('.string-btn').forEach(btn=>btn.addEventListener('click',()=>{ pluck(+btn.dataset.midi); toast(`Reference tone: ${midiName(+btn.dataset.midi)}`); }));
}
function updateTuner(data){
  const display=$('#tunerDisplay');
  if(data.freq<=0||data.clarity<.5||data.rms<.006){
    if(data.rms>=.015) updateBuzz(data);
    return;
  }
  $('#detectedNote').textContent=data.name;
  $('#detectedFreq').textContent=`${data.freq.toFixed(1)} Hz`;
  const cents=clamp(data.cents,-50,50);
  $('#detectedCents').textContent=`${data.cents>0?'+':''}${data.cents} cents`;
  $('#needle').style.left=`${50+cents}%`;
  const inTune=Math.abs(data.cents)<=6;
  display.classList.toggle('in-tune',inTune);
  display.classList.toggle('off-tune',!inTune);
  $('#needle').style.background=inTune?'var(--emerald)':'var(--amber)';
  $('#needle').style.boxShadow=inTune?'0 0 20px var(--emerald),0 0 38px var(--emerald)':'0 0 20px var(--amber),0 0 38px var(--amber)';
  $('#tuneVerdict').textContent=inTune?'✦ In tune — beautiful.':data.cents<0?'♭ Flat — tune up slowly.':'♯ Sharp — tune down a touch.';
  const strings=TUNINGS[currentTuning].strings;
  let nearest=0,best=1e9;
  strings.forEach((m,i)=>{ const d=Math.abs(data.midiFloat-m); if(d<best){best=d;nearest=i;} });
  $$('.string-btn').forEach((btn,i)=>{
    btn.classList.toggle('near',i===nearest&&best<.65&&!inTune);
    btn.classList.toggle('tuned',i===nearest&&best<.65&&inTune);
  });
  updateBuzz(data);
}
function updateBuzz(data){
  const clarityPct=Math.round(clamp(data.clarity,0,1)*100);
  $('#clarityFill').style.width=clarityPct+'%';
  $('#clarityText').textContent=`Clarity ${clarityPct}% • volume ${(data.rms*100).toFixed(1)}%`;
  const box=$('#buzzBox'), text=$('#buzzText');
  if(data.rms<.012){ text.textContent='That note died very quickly — it may be muted. Lift your other fingers off the string and pluck again.'; box.style.borderColor='rgba(255,179,64,.65)'; }
  else if(data.clarity<.68||data.highRatio>.34){ text.textContent='⚠ Possible fret buzz. Press closer to the metal fret wire (not on top of it), use your fingertip, and keep the string from touching neighbouring fingers.'; box.style.borderColor='rgba(255,179,64,.75)'; }
  else if(data.clarity>.88){ text.textContent='✦ Clean note. Clear pitch, healthy sustain, no obvious buzz.'; box.style.borderColor='rgba(45,255,179,.65)'; }
  else { text.textContent='Mostly clean, but a little fuzzy. Try a firmer fingertip and pluck over the sound hole / pickups.'; box.style.borderColor='rgba(53,230,255,.5)'; }
}

/* ---------- metronome + rhythm check ---------- */
const metro={playing:false,bpm:90,beats:4,beat:0,nextTime:0,timer:0,beatTimes:[],strumCheck:false,stats:{perfect:0,early:0,late:0}};
function renderBeatDots(){
  $('#beatDots').innerHTML=Array.from({length:metro.beats},(_,i)=>`<span data-beat="${i}"></span>`).join('');
}
function setBpm(v){
  metro.bpm=clamp(Math.round(v),40,220);
  $('#bpmValue').textContent=metro.bpm; $('#bpmRange').value=metro.bpm;
}
function scheduleClick(time,beat){
  const ctx=ensureAudio(), osc=ctx.createOscillator(), gain=ctx.createGain();
  osc.frequency.value=beat===0?1560:980; osc.type='sine';
  gain.gain.setValueAtTime(beat===0?.32:.2,time);
  gain.gain.exponentialRampToValueAtTime(.001,time+.07);
  osc.connect(gain).connect(ctx.destination); osc.start(time); osc.stop(time+.09);
  const delay=Math.max(0,(time-ctx.currentTime)*1000);
  metro.beatTimes.push(performance.now()+delay);
  metro.beatTimes=metro.beatTimes.filter(t=>t>performance.now()-1200);
  setTimeout(()=>{
    if(!metro.playing) return;
    const orb=$('#beatOrb'); orb.classList.toggle('accent',beat===0); orb.classList.add('pulse');
    setTimeout(()=>orb.classList.remove('pulse'),105);
    $$('#beatDots span').forEach((dot,i)=>dot.classList.toggle('on',i===beat));
    $('#beatLabel').textContent=`Beat ${beat+1} / ${metro.beats}`;
  },delay);
}
function metroScheduler(){
  const ctx=ensureAudio(), secondsPerBeat=60/metro.bpm*(metro.beats===6?.5:1);
  while(metro.nextTime<ctx.currentTime+.14){
    scheduleClick(metro.nextTime,metro.beat);
    metro.nextTime+=secondsPerBeat; metro.beat=(metro.beat+1)%metro.beats;
  }
}
function startMetronome(){
  const ctx=ensureAudio(); metro.playing=true; metro.beat=0; metro.beatTimes=[];
  metro.nextTime=ctx.currentTime+.06; metroScheduler();
  metro.timer=setInterval(metroScheduler,27);
  $('#toggleMetronome').textContent='Stop metronome';
}
function stopMetronome(){
  metro.playing=false; clearInterval(metro.timer);
  $('#toggleMetronome').textContent='Start metronome'; $('#beatLabel').textContent='Beat —';
  $$('#beatDots span').forEach(d=>d.classList.remove('on'));
}
let tapTimes=[];
function tapTempo(){
  const now=performance.now(); tapTimes=tapTimes.filter(t=>now-t<2200); tapTimes.push(now);
  if(tapTimes.length>1){
    const gaps=tapTimes.slice(1).map((t,i)=>t-tapTimes[i]);
    setBpm(60000/(gaps.reduce((a,b)=>a+b,0)/gaps.length));
  }
  toast(tapTimes.length<2?'Tap again in rhythm…':`Tap tempo: ${metro.bpm} BPM`);
}
function handleStrumOnset(data){
  if(!metro.strumCheck||!metro.playing||!metro.beatTimes.length) return;
  let nearest=metro.beatTimes[0],best=1e9;
  metro.beatTimes.forEach(t=>{ const d=data.time-t; if(Math.abs(d)<Math.abs(best)){best=d;nearest=t;} });
  if(Math.abs(best)>280) return;
  let rating;
  if(Math.abs(best)<=48){rating='✦ Perfect';metro.stats.perfect++;}
  else if(best<0){rating=`Early by ${Math.abs(Math.round(best))} ms`;metro.stats.early++;}
  else{rating=`Late by ${Math.round(best)} ms`;metro.stats.late++;}
  $('#strumRating').textContent=rating;
  const s=metro.stats; $('#strumStats').textContent=`Perfect ${s.perfect} • Early ${s.early} • Late ${s.late}`;
  if(s.perfect>0&&s.perfect%16===0) addXp(5,'16 perfectly timed strums');
}
onsetHandlers.add(handleStrumOnset);

/* ---------- curriculum ---------- */
const STAGES=[
 {title:'Stage 1 · Zero to First Note',sub:'Hold it, read it, play it'},
 {title:'Stage 2 · Fretting & Finger Independence',sub:'Wake up fingers 1-2-3-4'},
 {title:'Stage 3 · First Open Chords & Songs',sub:'Em, Am, C, G and D'},
 {title:'Stage 4 · Intermediate Techniques',sub:'Rhythm, slides and power'},
 {title:'Stage 5 · Advanced & Theory',sub:'Barre chords, scales, improv'}
];
const LESSONS=[
 {id:'hold',stage:0,icon:'1',title:'Hold the guitar & pick',type:'checklist',xp:20,
  desc:'Comfort first. Tension is the enemy of clean notes.',
  points:['Sit tall; rest the guitar body on your leg with the neck angled slightly up.','Thumb behind the neck, roughly opposite your middle finger — no death grip.','Hold the pick between thumb pad and the side of your index finger, tip showing.','Shoulders down. Breathe. Shake out your hands.'],
  checks:['Guitar feels balanced without gripping the neck','Pick is secure but my wrist is loose','Thumb is behind the neck','Shoulders and jaw are relaxed']},
 {id:'read-tab',stage:0,icon:'≡',title:'How to read 6-line TAB',type:'quiz',xp:20,
  desc:'TAB is a picture of your strings. The top line is the thinnest string.',
  points:['Six lines = six strings: e B G D A E from top to bottom.','A number tells you which fret to press. 0 means open string.','Read left to right, exactly like a sentence.'],
  quiz:{q:'In TAB, what does a “3” on the top line mean?',options:['Play the low E string at fret 3','Play the high e string at fret 3','Play the third string open'],answer:1}},
 {id:'open-strings',stage:0,icon:'◎',title:'Pluck every open string cleanly',type:'mic',xp:30,targets:[40,45,50,55,59,64],
  desc:'Play each open string, low to high. The mic checks them one by one.',
  points:['Pluck one string at a time and let it ring.','If it buzzes, check nothing is touching that string.','Aim for a round, bell-like tone.']},
 {id:'fingers',stage:1,icon:'4',title:'Finger numbering 1-2-3-4',type:'mic',xp:30,targets:[41,42,43,44],
  desc:'On the low E string, play frets 1, 2, 3, 4 with fingers 1, 2, 3, 4.',
  points:['Index = 1, middle = 2, ring = 3, pinky = 4.','Stay on your fingertips, just behind each fret wire.','Keep fingers hovering close to the string.']},
 {id:'spider',stage:1,icon:'✥',title:'1-2-3-4 spider walk',type:'mic',xp:40,targets:[41,46,51,56,42,47,52,57],
  desc:'Fret 1 across E-A-D-G, then fret 2 across the same strings. Slow and clean beats fast and fuzzy.',
  points:['One finger per fret — do not slide a single finger around.','Move only the finger you need.','Use the metronome at 60 BPM once this feels easy.']},
 {id:'first-riff',stage:1,icon:'♪',title:'First melody riff (2 strings)',type:'mic',xp:40,targets:[40,43,45,43,40,38,40],
  desc:'A moody little riff on the low strings: E G A G E D E.',
  points:['Open low E, then fret 3, then open A.','Let each note ring into the next.','This is the seed of a thousand rock riffs.']},
 {id:'open-chords',stage:2,icon:'♬',title:'Em, Am, C, G, D chord boxes',type:'mic',xp:50,targets:[40,45,48,43,50],
  desc:'Strum each chord once. The mic listens for each chord’s root note: Em → Am → C → G → D. Chord diagrams are in the library below.',
  points:['Build the shape, then strum slowly and fix any muted string.','Fingertips arched like a bridge so open strings can ring.','Em and Am are your first two “home” chords.']},
 {id:'chord-switch',stage:2,icon:'⇄',title:'1-Minute Chord Switch Game',type:'game',xp:50,
  desc:'Use the game below this skill tree. Score 8 or more clean switches in 60 seconds to pass.',
  points:['Keep fingers close to the strings while changing.','Move fingers as a team, not one at a time.','A slightly imperfect chord on time beats a perfect chord late.']},
 {id:'mini-song',stage:2,icon:'★',title:'Playable mini-song: “Glass River”',type:'mic',xp:50,targets:[52,55,59,55,57,55,52],
  desc:'Play the melody E G B G A G E. Then strum Em – C – G – D underneath it.',
  points:['These notes live on the D, G and B strings around frets 2–3.','Sing the melody first; your fingers follow your ear.','Unlocked mini-songs grow as your chords grow.']},
 {id:'strumming',stage:3,icon:'↓',title:'Strumming: D-D-U-U-D-U',type:'strum',xp:50,goal:12,
  desc:'Start the check and strum the pattern Down-Down-Up-Up-Down-Up twice on any chord. The mic counts 12 clean strum onsets.',
  points:['Keep your wrist loose, like shaking water off your hand.','Your arm keeps moving even when you miss the strings on purpose.','Count: 1, 2-and, and-4-and.']},
 {id:'legato',stage:3,icon:'~',title:'Hammer-ons, pull-offs & slides',type:'mic',xp:50,targets:[45,47,45,43,45],
  desc:'On the A string: open, hammer to fret 2, pull off, slide down to… then back. Targets: A B A G A.',
  points:['Hammer-on: pluck once, tap the next fret hard with your finger.','Pull-off: flick the string slightly sideways as you lift.','Slide: keep pressure on while gliding to the next fret.']},
 {id:'power',stage:3,icon:'⚡',title:'Palm muting & power chords',type:'mic',xp:50,targets:[40,40,43,45,43,40],
  desc:'Chug the low E with your palm resting lightly by the bridge, then hit G and A power-chord roots.',
  points:['Palm edge touches the strings right where they leave the bridge.','Power chord = root + fifth. Two fingers, huge sound.','Muted chugs should thump, not ring.']},
 {id:'barre',stage:4,icon:'▦',title:'Barre chords F & Bm',type:'mic',xp:60,targets:[41,47,41,47],
  desc:'Strum F, then Bm, twice each. The mic listens for the roots while you build barre strength.',
  points:['Roll your index finger slightly onto its bony side.','Pull the neck gently toward you; do not just squeeze.','Practise in short bursts — barre strength is built, not forced.']},
 {id:'pentatonic',stage:4,icon:'✦',title:'Pentatonic scale box',type:'mic',xp:60,targets:[45,48,50,52,55,57],
  desc:'Climb the A minor pentatonic: A C D E G A. This one box unlocks endless solos.',
  points:['Box 1 sits at fret 5, but these open-position notes teach the sound.','Say each note name out loud as you play.','End phrases on A — it feels like home.']},
 {id:'fingerstyle',stage:4,icon:'☰',title:'Fingerstyle pattern',type:'mic',xp:60,targets:[40,55,59,64,59,55],
  desc:'Hold Em. Thumb plays low E, then fingers walk G-B-e-B-G.',
  points:['Thumb = bass strings. Index/middle/ring = G/B/e.','Keep a steady, rocking pulse.','Let every note ring over the others.']},
 {id:'improv',stage:4,icon:'∞',title:'Improvise over a backing loop',type:'improv',xp:80,goal:8,
  desc:'A Em–C–G–D backing loop plays. Land 8 notes from the E minor pentatonic scale (E G A B D).',
  points:['Leave space. Silence is a note too.','Repeat a tiny idea, then change one thing.','If it sounds good, it is good — theory explains, ears decide.']}
];
let selectedLessonId=null, activeCheck=null;
const isUnlocked=i=>i===0||state.completed.includes(LESSONS[i-1].id);
const lessonById=id=>LESSONS.find(l=>l.id===id);
function unlockedChords(){
  const chords=['Em','Am'];
  if(state.completed.includes('open-chords')) chords.push('C','G','D');
  if(state.completed.includes('power')) chords.push('E5','A5');
  if(state.completed.includes('barre')) chords.push('F','Bm');
  return chords;
}
function renderSkillTree(){
  $('#lessonCount').textContent=`${state.completed.length} / ${LESSONS.length} passed`;
  $('#skillTree').innerHTML=STAGES.map((stage,si)=>`
    <div class="stage"><div class="stage-title"><strong>${stage.title}</strong><span>${stage.sub}</span></div>
    <div class="nodes">${LESSONS.map((lesson,i)=>({lesson,i})).filter(x=>x.lesson.stage===si).map(({lesson,i})=>{
      const done=state.completed.includes(lesson.id), unlocked=isUnlocked(i);
      return `<button class="node ${done?'done':''} ${unlocked?'':'locked'} ${selectedLessonId===lesson.id?'selected':''}" data-lesson="${lesson.id}" ${unlocked?'':'disabled'}>
        <span class="node-icon">${done?'✓':unlocked?lesson.icon:'🔒'}</span>
        <span><strong>${esc(lesson.title)}</strong><small>${done?'Passed — replay any time':unlocked?esc(lesson.desc):'Pass the previous lesson to unlock'}</small></span>
        <span class="node-xp">+${lesson.xp} XP</span></button>`;
    }).join('')}</div></div>`).join('');
  $$('[data-lesson]').forEach(btn=>btn.addEventListener('click',()=>{ selectLesson(btn.dataset.lesson); $('#lessonDetail').scrollIntoView({behavior:'smooth',block:'start'}); }));
}
function selectLesson(id){ selectedLessonId=id; stopLessonCheck(false); renderSkillTree(); renderLessonDetail(); }
function targetChips(lesson,current=0){
  if(!lesson.targets) return '';
  return `<div class="target-row">${lesson.targets.map((m,i)=>`<span class="target-chip ${i<current?'hit':i===current?'current':''}">${midiName(m)}</span>`).join('')}</div>`;
}
function renderLessonDetail(current=0,status=''){
  const lesson=lessonById(selectedLessonId), box=$('#lessonDetail');
  if(!lesson){ box.innerHTML=''; return; }
  const done=state.completed.includes(lesson.id);
  let action='';
  if(lesson.type==='checklist'){
    action=`<div class="check-list">${lesson.checks.map((c,i)=>`<label class="check-row"><input type="checkbox" data-check="${i}" ${state.checklist[lesson.id+'-'+i]?'checked':''}><span>${esc(c)}</span></label>`).join('')}</div>
      <button class="btn primary" id="completeChecklist">Complete checklist</button>`;
  }else if(lesson.type==='quiz'){
    action=`<p><strong>${esc(lesson.quiz.q)}</strong></p><div class="quiz-options">${lesson.quiz.options.map((o,i)=>`<button class="btn ghost" data-quiz="${i}">${esc(o)}</button>`).join('')}</div>`;
  }else if(lesson.type==='game'){
    action=`<button class="btn primary" id="goSwitchGame">Open the 1-Minute Chord Switch Game</button><p class="muted">Score 8+ clean switches to pass this lesson.</p>`;
  }else{
    const label=lesson.type==='strum'?'🎙 Start strum check':lesson.type==='improv'?'🎙 Start backing loop + mic check':'🎙 Start microphone check';
    action=`${targetChips(lesson,current)}<div class="row wrap"><button class="btn primary" id="startLessonCheck">${label}</button>
      <button class="btn ghost" id="stopLessonCheck" ${activeCheck?'':'disabled'}>Stop check</button>
      <span class="muted" id="lessonStatus">${esc(status||(done?'Already passed — replay to sharpen it.':'The mic will listen for each target in order.'))}</span></div>`;
  }
  box.innerHTML=`<p class="eyebrow">${STAGES[lesson.stage].title}</p><h2>${esc(lesson.title)} ${done?'✓':''}</h2>
    <p>${esc(lesson.desc)}</p><ul class="lesson-points">${lesson.points.map(p=>`<li>${esc(p)}</li>`).join('')}</ul>${action}`;
  $$('[data-check]',box).forEach(input=>input.addEventListener('change',()=>{
    state.checklist[lesson.id+'-'+input.dataset.check]=input.checked; saveState();
  }));
  $('#completeChecklist')?.addEventListener('click',()=>{
    if(lesson.checks.every((_,i)=>state.checklist[lesson.id+'-'+i])) completeLesson(lesson);
    else toast('Tick every item first — honestly, your future hands will thank you.');
  });
  $$('[data-quiz]',box).forEach(btn=>btn.addEventListener('click',()=>{
    if(+btn.dataset.quiz===lesson.quiz.answer) completeLesson(lesson);
    else toast('Not quite. Top line = thinnest string (high e). Try again.');
  }));
  $('#goSwitchGame')?.addEventListener('click',()=>$('#startSwitchGame').scrollIntoView({behavior:'smooth',block:'center'}));
  $('#startLessonCheck')?.addEventListener('click',()=>startLessonCheck(lesson));
  $('#stopLessonCheck')?.addEventListener('click',()=>{ stopLessonCheck(true); renderLessonDetail(); });
}
function completeLesson(lesson){
  stopLessonCheck(false);
  if(!state.completed.includes(lesson.id)){
    state.completed.push(lesson.id); addXp(lesson.xp,`passed “${lesson.title}”`);
    toast(`✓ Lesson passed: ${lesson.title}. Next node unlocked.`);
  }else{ addXp(5,'replay practice'); toast('✓ Clean replay. +5 XP'); }
  saveState(); renderSkillTree(); renderLessonDetail(lesson.targets?.length||0,'Passed ✓');
  updateUnlockedText();
}
async function startLessonCheck(lesson){
  if(!(await startMic())) return;
  stopLessonCheck(false);
  activeCheck={lesson,index:0,count:0,backingTimer:0};
  if(lesson.type==='mic'){
    activeCheck.gate=makePitchGate(data=>{
      const target=lesson.targets[activeCheck.index];
      if(data.midi===target){
        pluck(target,0,.18); activeCheck.index++;
        if(activeCheck.index>=lesson.targets.length) completeLesson(lesson);
        else renderLessonDetail(activeCheck.index,`✓ ${data.name} — next: ${midiName(lesson.targets[activeCheck.index])}`);
      }else{
        const s=$('#lessonStatus'); if(s) s.textContent=`Heard ${data.name}. Looking for ${midiName(target)} — keep going.`;
      }
    },{minClarity:lesson.id==='open-chords'||lesson.id==='barre'?.62:.78});
    pitchHandlers.add(activeCheck.gate);
  }else if(lesson.type==='strum'){
    activeCheck.onset=()=>{
      activeCheck.count++;
      const s=$('#lessonStatus'); if(s) s.textContent=`Strum ${activeCheck.count} / ${lesson.goal} — D-D-U-U-D-U…`;
      if(activeCheck.count>=lesson.goal) completeLesson(lesson);
    };
    onsetHandlers.add(activeCheck.onset);
  }else if(lesson.type==='improv'){
    const chords=['Em','C','G','D']; let ci=0;
    const playBar=()=>{ strumChord(chords[ci%4]); const s=$('#lessonStatus'); if(s) s.textContent=`Backing: ${chords[ci%4]} • pentatonic notes landed ${activeCheck.count} / ${lesson.goal}`; ci++; };
    playBar(); activeCheck.backingTimer=setInterval(playBar,2400);
    activeCheck.gate=makePitchGate(data=>{
      if([4,7,9,11,2].includes(pitchClass(data.midi))){
        activeCheck.count++;
        if(activeCheck.count>=lesson.goal) completeLesson(lesson);
        else { const s=$('#lessonStatus'); if(s) s.textContent=`✓ ${data.name} fits. ${activeCheck.count} / ${lesson.goal} notes landed.`; }
      }
    },{minClarity:.72});
    pitchHandlers.add(activeCheck.gate);
  }
  renderLessonDetail(0,'Listening… play when ready.');
}
function stopLessonCheck(announce){
  if(!activeCheck) return;
  if(activeCheck.gate) pitchHandlers.delete(activeCheck.gate);
  if(activeCheck.onset) onsetHandlers.delete(activeCheck.onset);
  clearInterval(activeCheck.backingTimer); activeCheck=null;
  if(announce) toast('Lesson check stopped.');
}

/* ---------- chord / scale library ---------- */
function chordCardHTML(name){
  const chord=CHORDS[name];
  const dots=chord.frets.map((fret,i)=>{
    if(fret<=0) return '';
    const x=8.3+i*16.7, y=(fret-.5)*26;
    return `<span class="finger-dot" style="left:${x}%;top:${y}px">${chord.fingers[i]||''}</span>`;
  }).join('');
  const markers=chord.frets.map(f=>f<0?'×':f===0?'○':'·');
  return `<button class="chord-card" data-chord="${name}" aria-label="Hear ${name} chord"><strong>${name}</strong>
    <div class="chord-box"><div class="chord-strings">${markers.map(m=>`<span>${m}</span>`).join('')}</div>
    <div class="chord-frets">${dots}</div></div><small>${chord.frets.map(f=>f<0?'x':f).join(' ')}</small></button>`;
}
function renderLibrary(){
  $('#chordLibrary').innerHTML=Object.keys(CHORDS).map(chordCardHTML).join('');
  $$('[data-chord]').forEach(card=>card.addEventListener('click',()=>{ strumChord(card.dataset.chord); toast(`${card.dataset.chord} chord`); }));
  $('#scaleLibrary').innerHTML=SCALES.map(s=>`<div class="scale-card"><strong>${esc(s.name)}</strong><p>${esc(s.notes)}</p><code>${esc(s.tab)}</code></div>`).join('');
  const options=Object.keys(CHORDS).map(n=>`<option>${n}</option>`).join('');
  $('#switchA').innerHTML=options; $('#switchB').innerHTML=options;
  $('#switchA').value='Em'; $('#switchB').value='C';
  $('#switchBest').textContent=state.switchBest?`Best: ${state.switchBest} switches`:'';
}

/* ---------- 1-minute chord switch game ---------- */
const switchGame={running:false,score:0,target:'',endsAt:0,timer:0,gate:null};
async function startSwitchGame(){
  if(switchGame.running) return;
  if($('#switchA').value===$('#switchB').value){ toast('Pick two different chords.'); return; }
  if(!(await startMic())) return;
  switchGame.running=true; switchGame.score=0; switchGame.target=$('#switchA').value;
  switchGame.endsAt=performance.now()+60000;
  $('#startSwitchGame').disabled=true; $('#stopSwitchGame').disabled=false;
  updateSwitchUI();
  switchGame.gate=makePitchGate(data=>{
    if(!switchGame.running) return;
    const root=CHORDS[switchGame.target].root;
    if(pitchClass(data.midi)===pitchClass(root)){
      switchGame.score++; pluck(root,0,.15);
      switchGame.target=switchGame.target===$('#switchA').value?$('#switchB').value:$('#switchA').value;
      updateSwitchUI();
    }
  },{minClarity:.58,minRms:.02,maxCents:55});
  pitchHandlers.add(switchGame.gate);
  switchGame.timer=setInterval(()=>{
    const left=Math.max(0,switchGame.endsAt-performance.now());
    $('#switchTimer').textContent=(left/1000).toFixed(1)+'s';
    if(left<=0) finishSwitchGame();
  },100);
}
function updateSwitchUI(){
  $('#switchScore').textContent=switchGame.score;
  $('#switchTarget').textContent=switchGame.running?`Play: ${switchGame.target}`:'Ready?';
}
function finishSwitchGame(){
  if(!switchGame.running) return;
  switchGame.running=false; clearInterval(switchGame.timer);
  if(switchGame.gate) pitchHandlers.delete(switchGame.gate);
  $('#startSwitchGame').disabled=false; $('#stopSwitchGame').disabled=true; $('#switchTimer').textContent='60.0s';
  const score=switchGame.score;
  if(score>state.switchBest){ state.switchBest=score; saveState(); }
  $('#switchBest').textContent=`Best: ${state.switchBest} switches`;
  $('#switchTarget').textContent=`Finished: ${score}`;
  addXp(Math.min(30,score*2),'chord switch game');
  const lesson=lessonById('chord-switch');
  const idx=LESSONS.indexOf(lesson);
  if(score>=8&&isUnlocked(idx)&&!state.completed.includes(lesson.id)) completeLesson(lesson);
  else toast(score>=8?`Great switching — ${score} clean changes.`:`${score} switches. 8+ passes the lesson — go again, slower and cleaner.`);
}

/* ---------- notes-to-TAB converter (dynamic-programming position optimiser) ---------- */
let converted={notes:[],placements:[],tab:''};
function candidatesFor(midi,mode){
  const [lo,hi]=mode==='mid'?[5,9]:[0,4];
  let list=[];
  STANDARD.forEach((open,string)=>{ const fret=midi-open; if(fret>=lo&&fret<=hi) list.push({string,fret,midi}); });
  if(!list.length){ // fall back to the full neck so every playable note still converts
    STANDARD.forEach((open,string)=>{ const fret=midi-open; if(fret>=0&&fret<=17) list.push({string,fret,midi,fallback:true}); });
  }
  return list;
}
function optimisePlacements(notes,mode){
  if(!notes.length) return [];
  const layers=notes.map(m=>candidatesFor(m,mode));
  if(layers.some(l=>!l.length)) return null;
  // DP: minimise hand jumps (fret distance + string distance), prefer open strings in beginner mode.
  let costs=layers[0].map(c=>(mode==='open'&&c.fret===0?0:1)+Math.abs(c.string-2.5)*.15);
  const parents=[];
  for(let i=1;i<layers.length;i++){
    const nextCosts=[],nextParents=[];
    layers[i].forEach((cand,ci)=>{
      let best=Infinity,bestParent=0;
      layers[i-1].forEach((prev,pi)=>{
        const jump=Math.abs(cand.fret-prev.fret)*2.2+Math.abs(cand.string-prev.string)*1.1;
        const openBonus=mode==='open'&&cand.fret===0?-.6:0;
        const cost=costs[pi]+jump+openBonus;
        if(cost<best){best=cost;bestParent=pi;}
      });
      nextCosts[ci]=best; nextParents[ci]=bestParent;
    });
    costs=nextCosts; parents.push(nextParents);
  }
  let index=costs.indexOf(Math.min(...costs));
  const chosen=new Array(notes.length);
  for(let i=notes.length-1;i>=0;i--){ chosen[i]=layers[i][index]; if(i>0) index=parents[i-1][index]; }
  return chosen;
}
function placementsToTab(placements){
  const labels=['e','B','G','D','A','E']; // TAB order: high string on top
  const rows=labels.map(()=>[]);
  placements.forEach(p=>{
    const width=Math.max(3,String(p.fret).length+2);
    for(let row=0;row<6;row++){
      const stringIndex=5-row;
      rows[row].push(stringIndex===p.string?('-'+p.fret).padEnd(width,'-'):'-'.repeat(width));
    }
  });
  return labels.map((label,row)=>`${label}|-${rows[row].join('')}-|`).join('\n');
}
function convertNotes(){
  const raw=$('#noteInput').value.trim();
  const tokens=raw.split(/[\s,]+/).filter(Boolean);
  const notes=[],bad=[];
  tokens.forEach(t=>{ const m=parseNote(t); if(m===null) bad.push(t); else notes.push(m); });
  if(!notes.length){ $('#convertStatus').textContent='Type notes like E2 G2 A2 B2 — letter + octave.'; return; }
  const placements=optimisePlacements(notes,$('#positionMode').value);
  if(!placements){ $('#convertStatus').textContent='One of those notes is outside the guitar’s range (E2–E6).'; return; }
  converted={notes,placements,tab:placementsToTab(placements)};
  $('#tabOutput').textContent=converted.tab;
  $('#fingerPath').innerHTML=placements.map(p=>`<span>${midiName(p.midi)} · ${['low E','A','D','G','B','high e'][p.string]} string · fret ${p.fret}</span>`).join('');
  const fallback=placements.some(p=>p.fallback);
  $('#convertStatus').textContent=bad.length?`Ignored: ${bad.join(', ')}. Converted ${notes.length} notes.`:
    fallback?'Converted — a note needed a fret outside the chosen position, so the closest playable spot was used.':
    `Converted ${notes.length} notes with the smoothest hand path.`;
  resetWaitMode();
}
function renderNotePad(){
  $('#notePad').innerHTML=NOTE_NAMES.map(n=>`<button data-note="${n}">${n}</button>`).join('');
  $$('#notePad [data-note]').forEach(btn=>btn.addEventListener('click',()=>{
    const note=btn.dataset.note+$('#padOctave').value;
    const input=$('#noteInput');
    input.value=(input.value.trim()?input.value.trim()+' ':'')+note;
    pluck(parseNote(note)); convertNotes();
  }));
}

/* ---------- wait-for-me practice ---------- */
const waitMode={index:0,running:false,gate:null};
function resetWaitMode(){
  waitMode.index=0; stopWaitMode(false);
  const track=$('#waitTrack');
  if(!converted.placements.length){ track.innerHTML='<p class="muted">No notes yet.</p>'; $('#waitProgress').textContent='0 / 0'; return; }
  track.innerHTML=converted.placements.map((p,i)=>`<div class="wait-note" data-wait="${i}"><strong>${midiName(p.midi)}</strong><small>${['E','A','D','G','B','e'][p.string]} string · fret ${p.fret}</small></div>`).join('');
  updateWaitUI();
}
function updateWaitUI(){
  $$('.wait-note').forEach((el,i)=>{
    el.classList.toggle('done',i<waitMode.index);
    el.classList.toggle('current',i===waitMode.index);
    if(i===waitMode.index) el.scrollIntoView({behavior:'smooth',inline:'center',block:'nearest'});
  });
  $('#waitProgress').textContent=`${Math.min(waitMode.index,converted.notes.length)} / ${converted.notes.length}`;
}
async function startWaitMode(){
  if(!converted.notes.length){ toast('Convert some notes first.'); return; }
  if(waitMode.index>=converted.notes.length) waitMode.index=0;
  if(!(await startMic())) return;
  stopWaitMode(false); waitMode.running=true;
  $('#waitStatus').textContent=`Listening… play ${midiName(converted.notes[waitMode.index])}.`;
  waitMode.gate=makePitchGate(data=>{
    if(!waitMode.running) return;
    const target=converted.notes[waitMode.index];
    if(data.midi===target){
      pluck(target,0,.16); waitMode.index++; updateWaitUI();
      if(waitMode.index>=converted.notes.length){
        stopWaitMode(false); $('#waitStatus').textContent='✦ Whole line played. Beautiful.';
        addXp(15,'wait-for-me line completed');
      }else $('#waitStatus').textContent=`✓ Next: ${midiName(converted.notes[waitMode.index])}`;
    }else $('#waitStatus').textContent=`Heard ${data.name} — waiting for ${midiName(target)}.`;
  },{minClarity:.76});
  pitchHandlers.add(waitMode.gate); updateWaitUI();
}
function stopWaitMode(announce=true){
  if(waitMode.gate) pitchHandlers.delete(waitMode.gate);
  waitMode.gate=null; waitMode.running=false;
  if(announce) $('#waitStatus').textContent='Paused. Your place is saved on screen.';
}

/* ---------- interactive fretboard ---------- */
let fretMode='explore'; const chordSelection=new Map(); // stringIndex -> {fret,midi}
function renderFretboard(){
  const board=$('#fretboard');
  let html='<div class="fret-label">String</div>'+Array.from({length:13},(_,f)=>`<div class="fret-label">${f===0?'Open':f}</div>`).join('');
  for(let string=5;string>=0;string--){
    html+=`<div class="string-label">${['E','A','D','G','B','e'][string]}</div>`;
    for(let fret=0;fret<=12;fret++){
      const midi=STANDARD[string]+fret;
      html+=`<button class="fret-cell" data-string="${string}" data-fret="${fret}" data-midi="${midi}" aria-label="${['low E','A','D','G','B','high e'][string]} string fret ${fret}, ${midiName(midi)}"><span>${NOTE_NAMES[pitchClass(midi)]}</span></button>`;
    }
  }
  board.innerHTML=html;
  $$('.fret-cell',board).forEach(cell=>cell.addEventListener('click',()=>tapFret(cell)));
}
function tapFret(cell){
  const string=+cell.dataset.string,fret=+cell.dataset.fret,midi=+cell.dataset.midi;
  pluck(midi);
  if(fretMode==='explore'){
    $$('.fret-cell').forEach(c=>{
      c.classList.toggle('match',pitchClass(+c.dataset.midi)===pitchClass(midi));
      c.classList.toggle('selected',c===cell);
    });
    $('#fretResult').textContent=`${midiName(midi)} — ${['low E','A','D','G','B','high e'][string]} string, fret ${fret}. Every ${NOTE_NAMES[pitchClass(midi)]} on the neck is glowing.`;
  }else{
    const existing=chordSelection.get(string);
    if(existing&&existing.fret===fret) chordSelection.delete(string);
    else chordSelection.set(string,{fret,midi});
    $$('.fret-cell').forEach(c=>{
      const sel=chordSelection.get(+c.dataset.string);
      c.classList.toggle('selected',!!sel&&sel.fret===+c.dataset.fret);
      c.classList.remove('match');
    });
    identifyChord();
  }
}
function identifyChord(){
  const notes=[...chordSelection.values()].map(v=>v.midi).sort((a,b)=>a-b);
  if(notes.length<2){ $('#fretResult').textContent=notes.length?`${midiName(notes[0])} selected — add more strings to identify a chord.`:'No fret selected'; return; }
  const pcs=[...new Set(notes.map(pitchClass))];
  const patterns=[
    {name:'',intervals:[0,4,7]},{name:'m',intervals:[0,3,7]},{name:'7',intervals:[0,4,7,10]},
    {name:'maj7',intervals:[0,4,7,11]},{name:'m7',intervals:[0,3,7,10]},{name:'sus2',intervals:[0,2,7]},
    {name:'sus4',intervals:[0,5,7]},{name:'dim',intervals:[0,3,6]},{name:'aug',intervals:[0,4,8]},
    {name:'5 (power chord)',intervals:[0,7]},{name:'add9',intervals:[0,4,7,14]}
  ];
  let found=null;
  for(const root of pcs){
    const rel=pcs.map(pc=>(pc-root+12)%12).sort((a,b)=>a-b);
    for(const pattern of patterns){
      const want=pattern.intervals.map(i=>i%12).sort((a,b)=>a-b);
      if(rel.length===want.length&&rel.every((v,i)=>v===want[i])){ found=NOTE_NAMES[root]+pattern.name; break; }
    }
    if(found) break;
  }
  const names=notes.map(midiName).join(' · ');
  $('#fretResult').textContent=found?`✦ That’s a ${found} chord (${names}).`:`Notes: ${names}. No standard chord name matches exactly — try adding or removing one note.`;
  notes.forEach((m,i)=>pluck(m,i*.06,.35));
}

/* ---------- Gemini AI tutor + song simplifier (cached, rate-limit friendly) ---------- */
const AI_KEY='crystalGuitarLab.gemini', CACHE_KEY='crystalGuitarLab.aiCache';
function aiSettings(){
  try{ return {key:'',model:'gemini-4-hydrogen',custom:'',useCache:true,...JSON.parse(localStorage.getItem(AI_KEY)||'{}')}; }
  catch(e){ return {key:'',model:'gemini-4-hydrogen',custom:'',useCache:true}; }
}
function loadAiSettingsIntoForm(){
  const s=aiSettings();
  $('#geminiKey').value=s.key; $('#geminiModel').value=s.model;
  $('#geminiCustomModel').value=s.custom; $('#useCache').checked=s.useCache;
  $('#aiStatus').textContent=s.key?'AI ready. Answers are cached on this device to save tokens.':'Add your free Gemini key in Settings to enable AI.';
}
function saveAiSettings(){
  const s={key:$('#geminiKey').value.trim(),model:$('#geminiModel').value,custom:$('#geminiCustomModel').value.trim(),useCache:$('#useCache').checked};
  localStorage.setItem(AI_KEY,JSON.stringify(s)); loadAiSettingsIntoForm();
  $('#settingsStatus').textContent=s.key?'Saved on this device only.':'Settings saved. Add a key to enable AI.';
  toast('AI settings saved.');
}
function readCache(){ try{return JSON.parse(localStorage.getItem(CACHE_KEY)||'{}');}catch(e){return {};} }
function writeCache(cache){
  const entries=Object.entries(cache).sort((a,b)=>b[1].at-a[1].at).slice(0,60); // keep the 60 newest lessons
  localStorage.setItem(CACHE_KEY,JSON.stringify(Object.fromEntries(entries)));
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function callGemini(prompt,statusEl){
  const s=aiSettings();
  if(!s.key) throw new Error('Add your free Gemini API key in Settings first (gear icon, top right).');
  const model=s.custom||s.model;
  const cacheKey=hashCode(model+'|'+prompt);
  const cache=readCache();
  if(s.useCache&&cache[cacheKey]){
    if(statusEl) statusEl.textContent='Loaded from your on-device cache — 0 tokens spent.';
    return cache[cacheKey].text;
  }
  // Google Search grounding is not included on the Gemini API free tier for
  // Gemini 3+ models: a free key gets an instant 429 when google_search is
  // attached, even with token quota to spare. Try grounded first (paid keys
  // keep real web sources), then fall back to a plain call so a free key
  // still works instead of cooling down and failing the same way 3 times.
  const groundingFlag='crystalGuitarLab.noGrounding.'+model;
  let useSearch=!(Date.now()-(+localStorage.getItem(groundingFlag)||0)<7*24*60*60*1000);
  let fellBack=false;
  for(let attempt=0;attempt<4;attempt++){
    if(statusEl) statusEl.textContent=useSearch?'Searching the web and thinking…':'Thinking… (web search needs a paid Gemini key, so this answer comes from the model alone)';
    let response;
    try{
      const body={contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:.65,maxOutputTokens:2200}};
      if(useSearch) body.tools=[{google_search:{}}];
      response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{
        method:'POST',
        headers:{'Content-Type':'application/json','x-goog-api-key':s.key},
        body:JSON.stringify(body)
      });
    }catch(e){ throw new Error('Network error. Check your connection and try again.'); }
    if(response.status===429&&useSearch){
      useSearch=false; fellBack=true;
      if(statusEl) statusEl.textContent='Web search is not on the free Gemini tier — retrying without it so your free key still works…';
      continue;
    }
    if(response.status===429){
      let wait=45;
      const retryAfter=+response.headers.get('Retry-After');
      if(retryAfter>0) wait=retryAfter;
      try{ const body=await response.clone().json(); const m=JSON.stringify(body).match(/retryDelay"?\s*:\s*"?(\d+)s/); if(m) wait=+m[1]; }catch(e){}
      for(let left=wait;left>0;left--){
        if(statusEl) statusEl.textContent=`⏳ Cooling down for ${left}s to stay 100% free… (rate limit)`;
        await sleep(1000);
      }
      continue;
    }
    if(!response.ok){
      let detail=''; try{ detail=(await response.json())?.error?.message||''; }catch(e){}
      throw new Error(`Gemini error ${response.status}. ${detail||'Check your API key and model name in Settings.'}`);
    }
    const data=await response.json();
    const candidate=data.candidates?.[0];
    let text=(candidate?.content?.parts||[]).map(p=>p.text||'').join('\n').trim();
    if(!text) throw new Error('Gemini returned an empty answer. Try rephrasing.');
    const sources=candidate?.groundingMetadata?.groundingChunks?.map(c=>c.web).filter(w=>w?.uri);
    if(sources?.length){
      const unique=[...new Map(sources.map(w=>[w.uri,w])).values()].slice(0,5);
      text+='\n\n### Sources\n'+unique.map(w=>`- [${w.title||w.uri}](${w.uri})`).join('\n');
    }
    if(fellBack) localStorage.setItem(groundingFlag,String(Date.now()));
    if(s.useCache){ cache[cacheKey]={text,at:Date.now()}; writeCache(cache); }
    if(statusEl) statusEl.textContent=fellBack?'Done without web search (free-tier limit) — saved to your on-device cache.':'Done — saved to your on-device cache.';
    return text;
  }
  throw new Error('Still rate-limited after cooling down. Give it a minute, then try again — cached lessons still work offline.');
}
function renderMarkdownLite(md){
  const lines=esc(md).split('\n'); let html='',inList=false,inCode=false;
  const inline=t=>t.replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/`([^`]+)`/g,'<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>');
  for(const line of lines){
    if(line.trim().startsWith('```')){ html+=inCode?'</pre>':'<pre>'; inCode=!inCode; continue; }
    if(inCode){ html+=line+'\n'; continue; }
    if(/^#{1,4}\s/.test(line)){ if(inList){html+='</ul>';inList=false;} html+=`<h3>${inline(line.replace(/^#{1,4}\s/,''))}</h3>`; }
    else if(/^\s*[-*]\s/.test(line)){ if(!inList){html+='<ul>';inList=true;} html+=`<li>${inline(line.replace(/^\s*[-*]\s/,''))}</li>`; }
    else if(/^\s*\d+\.\s/.test(line)){ if(!inList){html+='<ul>';inList=true;} html+=`<li>${inline(line.replace(/^\s*\d+\.\s/,''))}</li>`; }
    else if(line.trim()){ if(inList){html+='</ul>';inList=false;} html+=`<p>${inline(line)}</p>`; }
  }
  if(inList) html+='</ul>'; if(inCode) html+='</pre>';
  return html;
}
async function runAi(prompt,outputEl,statusEl){
  outputEl.innerHTML='<p class="muted">✦ Working…</p>';
  try{
    const text=await callGemini(prompt,statusEl);
    outputEl.innerHTML=renderMarkdownLite(text);
    addXp(3,'AI lesson explored');
  }catch(err){
    outputEl.innerHTML=`<p>⚠ ${esc(err.message)}</p>`;
    if(statusEl) statusEl.textContent='AI request did not complete.';
  }
}
function updateUnlockedText(){
  $('#unlockedChordsText').textContent=`Your unlocked chords right now: ${unlockedChords().join(', ')}. Pass more lessons to widen the AI’s palette.`;
}

/* ---------- TAB notepad ---------- */
let editingRiffId=null;
function renderRiffs(){
  const box=$('#savedRiffs');
  if(!state.savedRiffs.length){ box.innerHTML='<p class="muted">No saved riffs yet. Your first masterpiece goes here.</p>'; return; }
  box.innerHTML=state.savedRiffs.map(r=>`<div class="saved-item"><div><strong>${esc(r.title)}</strong><small>${esc(r.body.split('\n')[0]||'')}</small></div>
    <button class="btn small ghost" data-load-riff="${r.id}">Open</button>
    <button class="btn small danger" data-delete-riff="${r.id}">Delete</button></div>`).join('');
  $$('[data-load-riff]').forEach(b=>b.addEventListener('click',()=>{
    const riff=state.savedRiffs.find(r=>r.id===b.dataset.loadRiff); if(!riff) return;
    editingRiffId=riff.id; $('#riffTitle').value=riff.title; $('#riffBody').value=riff.body; toast(`Opened “${riff.title}”.`);
  }));
  $$('[data-delete-riff]').forEach(b=>b.addEventListener('click',()=>{
    state.savedRiffs=state.savedRiffs.filter(r=>r.id!==b.dataset.deleteRiff); saveState(); renderRiffs(); toast('Riff deleted.');
  }));
}
function saveRiff(title,body){
  if(editingRiffId){
    const riff=state.savedRiffs.find(r=>r.id===editingRiffId);
    if(riff){ riff.title=title; riff.body=body; }
  }else state.savedRiffs.unshift({id:'riff-'+Date.now(),title,body});
  saveState(); renderRiffs();
}

/* ---------- progress + practice timer ---------- */
function renderProgress(){
  const {level,into,pct}=levelInfo();
  $('#headerStreak').textContent=`🔥 ${state.streak} day streak`;
  $('#headerXp').textContent=`✦ ${state.xp} XP`;
  $('#heroXpFill').style.width=pct+'%'; $('#progressXpFill').style.width=pct+'%';
  $('#heroXpText').textContent=`Level ${level} • ${state.xp} XP • ${200-into} XP to level ${level+1}`;
  $('#progressXpText').textContent=`Level ${level} • ${into} / 200 XP toward level ${level+1}`;
  $('#statStreak').textContent=state.streak; $('#statXp').textContent=state.xp;
  $('#statLessons').textContent=state.completed.length;
  $('#statMinutes').textContent=Math.floor(state.practiceSeconds/60);
  const next=LESSONS.find((l,i)=>isUnlocked(i)&&!state.completed.includes(l.id));
  $('#nextMilestone').textContent=next?`Next up: “${next.title}” (+${next.xp} XP). ${next.desc}`:'Every lesson passed. You are officially dangerous. Keep improvising.';
}
const practice={running:false,seconds:0,timer:0,awardedMinutes:0};
function renderTimer(){
  const m=String(Math.floor(practice.seconds/60)).padStart(2,'0'), s=String(practice.seconds%60).padStart(2,'0');
  $('#practiceTimer').textContent=`${m}:${s}`;
}
function togglePracticeTimer(){
  practice.running=!practice.running;
  $('#toggleTimer').textContent=practice.running?'Pause practice':'Start practice';
  if(practice.running){
    touchStreak(); saveState();
    practice.timer=setInterval(()=>{
      practice.seconds++; state.practiceSeconds++; renderTimer();
      const minutes=Math.floor(practice.seconds/60);
      if(minutes>practice.awardedMinutes){ practice.awardedMinutes=minutes; addXp(2,'one focused practice minute'); }
      if(practice.seconds%10===0) saveState(); else renderProgress();
    },1000);
  }else{ clearInterval(practice.timer); saveState(); }
}

/* ---------- navigation + glass pointer shine ---------- */
function goToTab(name){
  $$('.tab-page').forEach(p=>p.classList.toggle('active',p.id==='page-'+name));
  const buttons=$$('.bottom-nav button[data-tab]');
  buttons.forEach(b=>b.classList.toggle('active',b.dataset.tab===name));
  const index=buttons.findIndex(b=>b.dataset.tab===name);
  $('#navGlider').style.transform=`translateX(${index*100}%)`;
  window.scrollTo({top:0,behavior:'smooth'});
}
document.addEventListener('pointermove',e=>{
  const card=e.target.closest?.('.shine'); if(!card) return;
  const rect=card.getBoundingClientRect();
  card.style.setProperty('--mx',((e.clientX-rect.left)/rect.width*100)+'%');
  card.style.setProperty('--my',((e.clientY-rect.top)/rect.height*100)+'%');
},{passive:true});

/* ---------- wiring ---------- */
function init(){
  initAppearance();
  renderStrings(); renderBeatDots(); setBpm(90);
  renderSkillTree(); renderLibrary(); renderNotePad(); renderFretboard();
  convertNotes(); renderRiffs(); renderProgress(); renderTimer();
  loadAiSettingsIntoForm(); updateUnlockedText();
  const firstOpen=LESSONS.find((l,i)=>isUnlocked(i)&&!state.completed.includes(l.id))||LESSONS[0];
  selectLesson(firstOpen.id);

  $$('.bottom-nav button[data-tab]').forEach(b=>b.addEventListener('click',()=>goToTab(b.dataset.tab)));
  $$('[data-goto]').forEach(b=>b.addEventListener('click',()=>goToTab(b.dataset.goto)));
  $('#continueLesson').addEventListener('click',()=>$('#lessonDetail').scrollIntoView({behavior:'smooth'}));

  $('#toggleMic').addEventListener('click',async()=>{ mic.on?stopMic():await startMic(); });
  $('#tuningPreset').addEventListener('change',e=>{ currentTuning=e.target.value; renderStrings(); toast(`${TUNINGS[currentTuning].label} tuning — tap a string for its reference tone.`); });

  $('#bpmRange').addEventListener('input',e=>setBpm(+e.target.value));
  $('#bpmDown').addEventListener('click',()=>setBpm(metro.bpm-1));
  $('#bpmUp').addEventListener('click',()=>setBpm(metro.bpm+1));
  $('#timeSignature').addEventListener('change',e=>{ metro.beats=+e.target.value; metro.beat=0; renderBeatDots(); });
  $('#toggleMetronome').addEventListener('click',()=>metro.playing?stopMetronome():startMetronome());
  $('#tapTempo').addEventListener('click',tapTempo);
  $('#toggleStrumCheck').addEventListener('click',async e=>{
    if(!metro.strumCheck&&!(await startMic())) return;
    metro.strumCheck=!metro.strumCheck;
    e.target.textContent=metro.strumCheck?'Disable strum check':'Enable strum check';
    $('#strumRating').textContent=metro.strumCheck?(metro.playing?'Listening — strum on the beat':'Start the metronome, then strum'):'Not listening';
  });

  $('#startSwitchGame').addEventListener('click',startSwitchGame);
  $('#stopSwitchGame').addEventListener('click',finishSwitchGame);

  $('#convertNotes').addEventListener('click',convertNotes);
  $('#positionMode').addEventListener('change',convertNotes);
  $('#noteInput').addEventListener('input',convertNotes);
  $('#undoNote').addEventListener('click',()=>{
    const tokens=$('#noteInput').value.trim().split(/\s+/).filter(Boolean); tokens.pop();
    $('#noteInput').value=tokens.join(' '); convertNotes();
  });
  $('#clearNotes').addEventListener('click',()=>{ $('#noteInput').value=''; convertNotes(); });
  $('#playConverted').addEventListener('click',()=>{
    if(!converted.notes.length){ toast('Convert some notes first.'); return; }
    converted.notes.forEach((m,i)=>pluck(m,i*.42,.5));
  });
  $('#copyTab').addEventListener('click',async()=>{
    if(!converted.tab){ toast('Nothing to copy yet.'); return; }
    try{ await navigator.clipboard.writeText(converted.tab); toast('TAB copied.'); }
    catch(e){ toast('Copy was blocked by the browser — long-press the TAB to copy it manually.'); }
  });
  $('#saveConverted').addEventListener('click',()=>{
    if(!converted.tab){ toast('Convert some notes first.'); return; }
    editingRiffId=null; saveRiff('Notes-to-TAB · '+new Date().toLocaleDateString(),converted.tab);
    toast('Saved to your TAB notepad in Song Studio.');
  });
  $('#startWaitMode').addEventListener('click',startWaitMode);
  $('#resetWaitMode').addEventListener('click',()=>{ resetWaitMode(); $('#waitStatus').textContent='Reset. Convert notes above, then start.'; });
  $('#hearWaitTarget').addEventListener('click',()=>{
    const target=converted.notes[waitMode.index];
    if(target===undefined){ toast('No target note right now.'); return; }
    pluck(target);
  });
  $$('[data-fret-mode]').forEach(btn=>btn.addEventListener('click',()=>{
    fretMode=btn.dataset.fretMode;
    $$('[data-fret-mode]').forEach(b=>b.classList.toggle('active',b===btn));
    $('#fretHint').textContent=fretMode==='explore'
      ?'Tap any fret to hear it and light up every matching note across the neck.'
      :'Tap one fret per string to build a chord. Tap again to remove it. I’ll name the chord.';
    if(fretMode==='explore'){ chordSelection.clear(); $$('.fret-cell').forEach(c=>c.classList.remove('selected')); }
  }));
  $('#clearFretSelection').addEventListener('click',()=>{
    chordSelection.clear();
    $$('.fret-cell').forEach(c=>c.classList.remove('selected','match'));
    $('#fretResult').textContent='No fret selected';
  });

  const openSettings=()=>{ loadAiSettingsIntoForm(); $('#settingsModal').hidden=false; };
  $('#openSettings').addEventListener('click',openSettings);
  $('#openSettings2').addEventListener('click',openSettings);
  $('#closeSettings').addEventListener('click',()=>{ $('#settingsModal').hidden=true; });
  $('#settingsModal').addEventListener('click',e=>{ if(e.target.id==='settingsModal') $('#settingsModal').hidden=true; });
  $('#saveSettings').addEventListener('click',saveAiSettings);
  $('#removeKey').addEventListener('click',()=>{
    $('#geminiKey').value=''; saveAiSettings(); $('#settingsStatus').textContent='API key removed from this device.';
  });
  $('#testGemini').addEventListener('click',async()=>{
    saveAiSettings();
    $('#settingsStatus').textContent='Testing…';
    try{
      const text=await callGemini('Reply with exactly: Guitar Lab AI is connected. No extra words.',$('#settingsStatus'));
      $('#settingsStatus').textContent='✓ '+text.slice(0,120);
    }catch(err){ $('#settingsStatus').textContent='⚠ '+err.message; }
  });

  $('#simplifySong').addEventListener('click',()=>{
    const song=$('#songQuery').value.trim();
    if(!song){ toast('Type a song name first.'); return; }
    const chords=unlockedChords().join(', ');
    runAi(`Search the web for the real chords and melody of the song "${song}". Then create a Level 1 Beginner Version for a guitar student who ONLY knows these chords: ${chords}. Use markdown with these sections: ## ${song} — Level 1, ### The chords you need (only from the allowed list; substitute simpler chords where needed and say what you substituted), ### Strumming pattern, ### Verse / Chorus progression (chord names in order with bar counts), ### Melody in TAB (a short, accurate 6-line TAB of the main melody hook using open position frets 0-4, lines labelled e B G D A E), ### Practice steps (numbered, baby steps), ### When you level up (what the original version adds). Keep it encouraging and practical. If you cannot verify the song from search, say so clearly instead of inventing chords.`,
      $('#songOutput'),$('#aiStatus'));
  });
  $('#askTutor').addEventListener('click',()=>{
    const q=$('#tutorInput').value.trim();
    if(!q){ toast('Ask your tutor something first.'); return; }
    runAi(`You are a warm, expert guitar tutor inside a beginner-friendly app. The student currently knows these chords: ${unlockedChords().join(', ')}. Use Google Search when the question involves a real song, artist, tab or current fact, and prefer accurate sources. Answer with clear markdown, short sections, and concrete practice steps. If you include TAB, format it as a 6-line TAB in a code block with lines labelled e B G D A E. Student question: ${q}`,
      $('#tutorOutput'),$('#aiStatus'));
  });
  $$('.quick-prompts [data-prompt]').forEach(btn=>btn.addEventListener('click',()=>{
    $('#tutorInput').value=btn.dataset.prompt; $('#askTutor').click();
  }));

  $('#saveRiff').addEventListener('click',()=>{
    const title=$('#riffTitle').value.trim()||'Untitled riff', body=$('#riffBody').value.trim();
    if(!body){ toast('Write or paste some TAB first.'); return; }
    saveRiff(title,body); toast(`Saved “${title}”.`);
  });
  $('#newRiff').addEventListener('click',()=>{ editingRiffId=null; $('#riffTitle').value=''; $('#riffBody').value=''; $('#riffTitle').focus(); });

  $('#toggleTimer').addEventListener('click',togglePracticeTimer);
  $('#resetTimer').addEventListener('click',()=>{
    practice.seconds=0; practice.awardedMinutes=0; renderTimer(); toast('Session timer reset. Total practice minutes are kept.');
  });
  $('#clearAiCache').addEventListener('click',()=>{ localStorage.removeItem(CACHE_KEY); toast('AI cache cleared. Next AI answers will use fresh tokens.'); });
  $('#resetProgress').addEventListener('click',()=>{
    if(!confirm('Reset XP, streak, lessons and saved riffs on this device? Your Gemini key stays saved.')) return;
    state={...defaultState,completed:[],savedRiffs:[],checklist:{}};
    saveState(); renderSkillTree(); renderLibrary(); renderRiffs(); updateUnlockedText();
    selectLesson(LESSONS[0].id); toast('Fresh start. Stage 1 is waiting.');
  });

  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){ stopMetronome(); if(practice.running) togglePracticeTimer(); }
  });
}
document.addEventListener('DOMContentLoaded',init);
