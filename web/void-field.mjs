// Invented chart paths, solely for the homepage atmosphere.
const regions=[
 [-.15,.03,.64,.25,1.25], [.55,-.04,.60,.25,1.15],
 [-.12,.29,.40,.29,1], [.77,.24,.38,.32,1.25],
 [-.12,.70,.62,.32,1.4], [.45,.65,.71,.28,1.35],
 [.18,.04,.28,.14,.65], [.48,.37,.30,.19,.6],
 [.12,.51,.32,.16,.65], [.65,.88,.37,.16,.75],
];
const colors=['#90f8d8','#ab99ff','#88aaff','#ee97d2','#a6c7ff'];

function trend(region,phase=0){
 const [x,y,w,h,depth]=region;
 const drift=(Math.random()-.5)*.24;
 let price=0;
 const points=Array.from({length:38},()=>{
  price+=drift+(Math.random()-.5)*.62;
  return price;
 });
 const min=Math.min(...points),span=Math.max(...points)-min||1;
 return {
  region,x:x+(Math.random()-.5)*.14,y:y+(Math.random()-.5)*.12,w,h,depth,
  direction:Math.random()<.5?-1:1,
  points:points.map(value=>(value-min)/span),
  color:colors[Math.floor(Math.random()*colors.length)],
  duration:4.8+Math.random()*3.6,phase,
 };
}

export function mountVoid(home){
 const canvas=home.querySelector('#stock-void'),button=home.querySelector('#motion');
 const ctx=canvas.getContext('2d');
 if(!ctx)return ()=>{};
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const paths=regions.map((region,i)=>trend(region,.08+.84*((i*.618)%1)));
 let width=0,height=0,frame=0,previous=0,elapsed=0,paused=false,overrideReduced=false;
 const stopped=()=>paused||(reduce.matches&&!overrideReduced);
 const active=()=>!home.hidden&&!document.hidden&&!stopped();
 const clamp=v=>Math.min(1,Math.max(0,v));
 function paint(){
  ctx.clearRect(0,0,width,height);
  const mobile=width<700;
  for(const path of paths){
   const t=path.phase;
   const fade=Math.min(clamp(t/.19),clamp((1-t)/.27));
   const x=(path.x+(t-.5)*.13*path.direction)*width;
   const y=(path.y-(t-.5)*.075)*height;
   const w=path.w*width*(mobile?1.55:1),h=path.h*height;
   const end=clamp(t/.48)*(path.points.length-1);
   const last=Math.floor(end);
   const px=i=>x+i/(path.points.length-1)*w;
   const py=i=>y+(1-path.points[i])*h;
   const tipX=px(end);
   const tipY=py(last)+(py(Math.min(last+1,path.points.length-1))-py(last))*(end-last);
   ctx.beginPath();
   ctx.moveTo(px(0),py(0));
   for(let i=1;i<=last;i++)ctx.lineTo(px(i),py(i));
   ctx.lineTo(tipX,tipY);
   ctx.lineJoin='round';ctx.lineCap='round';
   const trail=ctx.createLinearGradient(x,0,Math.max(x+1,tipX),0);
   trail.addColorStop(0,path.color+'12');
   trail.addColorStop(.32,path.color+'8a');
   trail.addColorStop(1,path.color);
   ctx.strokeStyle=trail;
   ctx.globalAlpha=fade*.16;
   ctx.lineWidth=9*path.depth;
   ctx.stroke();
   ctx.globalAlpha=fade*.30;
   ctx.lineWidth=4*path.depth;
   ctx.stroke();
   ctx.globalAlpha=fade*Math.min(.95,.78*path.depth);
   ctx.lineWidth=1.6*path.depth;
   ctx.stroke();
   ctx.fillStyle=path.color;
   ctx.beginPath();
   ctx.arc(tipX,tipY,3.2*path.depth,0,Math.PI*2);
   ctx.fill();
   ctx.globalAlpha=1;
  }
 }
 function resize(){
  width=window.innerWidth;height=window.innerHeight;
  const scale=Math.min(devicePixelRatio||1,1.5);
  canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
  ctx.setTransform(scale,0,0,scale,0,0);
  paint();
 }
 function tick(now){
  if(!active()){frame=0;return;}
  if(previous)elapsed+=Math.min((now-previous)/1000,.1);
  previous=now;
  if(elapsed>=1/30){
   for(let i=0;i<paths.length;i++){
    const path=paths[i];
    path.phase+=elapsed/path.duration;
    if(path.phase>=1)paths[i]=trend(path.region);
   }
   elapsed=0;paint();
  }
  frame=requestAnimationFrame(tick);
 }
 function sync(){
  cancelAnimationFrame(frame);frame=0;previous=0;elapsed=0;
  if(active())frame=requestAnimationFrame(tick);
  const off=stopped();
  home.classList.toggle('scene-paused',paused);
  button.setAttribute('aria-pressed',String(off));
  button.setAttribute('aria-label',off?(reduce.matches&&!overrideReduced?'Play scene motion (reduced motion)':'Resume scene motion'):'Pause scene motion');
  button.querySelector('.motion-label').textContent=off?'Play motion':'Pause motion';
  button.querySelector('.motion-glyph').textContent=off?'▷':'Ⅱ';
 }
 button.onclick=()=>{
  if(reduce.matches&&!overrideReduced){overrideReduced=true;paused=false;}
  else paused=!paused;
  sync();
 };
 button.closest('.void-controls').hidden=false;
 reduce.addEventListener('change',()=>{overrideReduced=false;sync();});
 window.addEventListener('resize',resize,{passive:true});
 document.addEventListener('visibilitychange',sync);
 resize();sync();
 return sync;
}
