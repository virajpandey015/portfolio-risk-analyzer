// Decorative, invented price paths. The canvas never requests market prices.
const regions=[
 [-.12,.08,.60,.24], [.52,.02,.59,.24], [.72,.30,.42,.25],
 [-.16,.43,.49,.27], [.02,.74,.62,.23], [.47,.65,.66,.31],
];
const colors=['#83efcc','#9a9dfd','#7099c9','#e49bb5','#86c7ce'];

function trend(region,phase=0){
 const [x,y,w,h]=region;
 const drift=(Math.random()-.5)*.19;
 let price=0;
 const points=Array.from({length:48},()=>{
  price+=drift+(Math.random()-.5)*.55;
  return price;
 });
 const min=Math.min(...points),span=Math.max(...points)-min||1;
 return {
  region,x:x+(Math.random()-.5)*.075,y:y+(Math.random()-.5)*.13,w,h,
  points:points.map(value=>(value-min)/span),
  color:colors[Math.floor(Math.random()*colors.length)],
  duration:12+Math.random()*12,phase,
 };
}

export function mountVoid(home){
 const canvas=home.querySelector('#stock-void'),button=home.querySelector('#motion');
 const ctx=canvas.getContext('2d');
 if(!ctx)return ()=>{};
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const paths=regions.map((region,i)=>trend(region,(i+.5)/regions.length));
 let width=0,height=0,frame=0,previous=0,elapsed=0,paused=false;
 const active=()=>!home.hidden&&!document.hidden&&!paused&&!reduce.matches;
 function paint(){
  ctx.clearRect(0,0,width,height);
  const mobile=width<700;
  for(const path of paths){
   const fade=Math.sin(Math.PI*path.phase)**2;
   const x=path.x*width, y=path.y*height;
   const w=path.w*width*(mobile?1.35:1), h=path.h*height;
   const px=i=>x+i/(path.points.length-1)*w;
   const py=i=>y+(1-path.points[i])*h;
   ctx.beginPath();
   ctx.moveTo(px(0),py(0));
   for(let i=1;i<path.points.length;i++)ctx.lineTo(px(i),py(i));
   ctx.lineJoin='round';
   ctx.strokeStyle=path.color;
   ctx.globalAlpha=fade*.12;
   ctx.lineWidth=5;
   ctx.stroke();
   ctx.globalAlpha=fade*.55;
   ctx.lineWidth=1.35;
   ctx.stroke();
   ctx.fillStyle=path.color;
   ctx.beginPath();
   ctx.arc(px(path.points.length-1),py(path.points.length-1),2.3,0,Math.PI*2);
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
  const label=reduce.matches?'Motion off':paused?'Resume motion':'Pause motion';
  button.disabled=reduce.matches;
  button.setAttribute('aria-pressed',String(paused||reduce.matches));
  button.setAttribute('aria-label',reduce.matches?'Background motion off (reduced motion)':paused?'Resume scene motion':'Pause scene motion');
  button.querySelector('.motion-label').textContent=label;
  button.querySelector('.motion-glyph').textContent=paused?'▷':'Ⅱ';
 }
 button.onclick=()=>{paused=!paused;sync();};
 button.closest('.void-controls').hidden=false;
 reduce.addEventListener('change',sync);
 window.addEventListener('resize',resize,{passive:true});
 document.addEventListener('visibilitychange',sync);
 resize();sync();
 return sync;
}
