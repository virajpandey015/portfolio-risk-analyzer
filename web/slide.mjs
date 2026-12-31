// Movement that shows where you went: a selected marker sliding between items, and a panel arriving from the side you moved toward.
const still=()=>matchMedia('(prefers-reduced-motion: reduce)').matches,easing='cubic-bezier(.23,1,.32,1)';
// Every item draws its own marker as ::after and only the current one shows, so resizing never misplaces it.
// The new marker starts where the old one is on screen, even mid-slide.
export function slideMarker(from,to){
 if(!from||!to||from===to||still())return;
 const a=from.getBoundingClientRect(),b=to.getBoundingClientRect(),now=new DOMMatrix(getComputedStyle(from,'::after').transform);
 if(!a.width||!b.width)return;
 to.animate({transform:['translate('+(a.left+now.e-b.left)+'px,'+(a.top+now.f-b.top)+'px) scale('+a.width*now.a/b.width+','+a.height*now.d/b.height+')','none']},{duration:200,easing,pseudoElement:'::after'});
}
// step is how far along the row you moved: later items arrive from the right, earlier ones from the left; mirrored in right-to-left pages.
export function slideIn(panel,step){
 if(!step||still())return;
 const x=16*Math.sign(step)*(getComputedStyle(panel).direction==='rtl'?-1:1);
 panel.animate({opacity:[0,1],transform:['translateX('+x+'px)','none']},{duration:180,easing});
}
// Runs change, which may reorder, add, drop or rebuild a list, then moves each item from where it was on screen to its new place. New items fade in.
// items() returns the current elements and key(el) says which old item an element stands for.
const gliding=new WeakMap();
export function glide(items,key,change){
 const was=new Map(items().map(el=>[key(el),el.getBoundingClientRect()]));
 change();const now=items();now.forEach(el=>gliding.get(el)?.cancel());
 if(still()||!was.size)return;
 for(const el of now){
  const a=was.get(key(el)),b=el.getBoundingClientRect(),x=a?a.left-b.left:0,y=a?a.top-b.top:0;
  if(!a||x||y)gliding.set(el,el.animate(a?{transform:['translate('+x+'px,'+y+'px)','none']}:{opacity:[0,1]},{duration:200,easing}));
 }
}
// A card that was just revealed swings round from edge-on to its new face.
export function turnOver(card){if(!still())card.animate({transform:['perspective(800px) rotateY(90deg)','none']},{duration:200,easing});}
