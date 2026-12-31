export const depths=['First steps','Foundations','Applied','Analytical','Quantitative','Research'];
export const styles=['Calm and clear','Direct and practical','Ask me questions'];
export const characters=[
{id:'rowan',name:'Rowan',depth:'First steps',style:'Calm and clear',focus:'A patient guide to your first portfolio questions.',pitch:1},
{id:'mira',name:'Mira',depth:'Foundations',style:'Ask me questions',focus:'Turns big ideas into a clear research plan.',pitch:1.15},
{id:'jun',name:'Jun',depth:'Applied',style:'Direct and practical',focus:'Works through practical examples and assumptions.',pitch:.9},
{id:'sage',name:'Sage',depth:'Analytical',style:'Calm and clear',focus:'Looks for concentration, uncertainty, and missing evidence.',pitch:.85},
{id:'iris',name:'Iris',depth:'Quantitative',style:'Direct and practical',focus:'Explains what the data can and cannot establish.',pitch:1.1},
{id:'theo',name:'Theo',depth:'Research',style:'Ask me questions',focus:'Explores models, statistics, and their limitations.',pitch:.8},
{id:'nova',name:'Nova',depth:'Applied',style:'Ask me questions',focus:'Finds a fresh question when a study gets stuck.',pitch:1.2},
{id:'ellis',name:'Ellis',depth:'Analytical',style:'Calm and clear',focus:'Helps turn observations into a written argument.',pitch:1}];
export const companies=[{"name":"Apple","business":"Consumer devices and services"},{"name":"Microsoft","business":"Business software and cloud"},{"name":"Amazon","business":"Retail and cloud services"},{"name":"Alphabet","business":"Search, advertising, and cloud"},{"name":"NVIDIA","business":"Computing chips and platforms"},{"name":"Costco","business":"Membership retail"},{"name":"Coca-Cola","business":"Beverages"},{"name":"PepsiCo","business":"Food and beverages"},{"name":"McDonald's","business":"Restaurants and franchising"},{"name":"Starbucks","business":"Coffee shops"},{"name":"Nike","business":"Athletic apparel and footwear"},{"name":"Disney","business":"Entertainment and experiences"},{"name":"Netflix","business":"Streaming entertainment"},{"name":"Visa","business":"Payment networks"},{"name":"Mastercard","business":"Payment networks"},{"name":"Johnson & Johnson","business":"Healthcare"},{"name":"Procter & Gamble","business":"Household and personal products"},{"name":"Walmart","business":"Retail"},{"name":"Home Depot","business":"Home improvement retail"},{"name":"ExxonMobil","business":"Energy"},{"name":"Chevron","business":"Energy"},{"name":"UPS","business":"Parcel delivery and logistics"},{"name":"FedEx","business":"Parcel delivery and logistics"},{"name":"Adobe","business":"Creative and business software"}];
export function profile(id,changes={}){
 const base=characters.find(c=>c.id===id);if(!base)throw Error('Choose an available character.');
 const p={...base,...changes};if(typeof p.name!=='string'||!p.name.trim()||p.name.length>24||!depths.includes(p.depth)||!styles.includes(p.style))throw Error('Choose a name of 1–24 characters and available depth/style.');return {...base,name:p.name.trim(),depth:p.depth,style:p.style};
}
export function deal(random=null){
 const deck=[...companies];const unit=random||(()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296);
 for(let i=deck.length-1;i>0;i--){const j=Math.floor(unit()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];}
 return {id:crypto.randomUUID(),deck:deck.slice(0,10),selected:[],started:null,deadline:null,draft:'',allocations:[25,25,25,25],submission:null,feedback:null};
}
export function pick(game,index,now=Date.now()){
 if(!Number.isInteger(index)||index<0||index>=10)throw Error('Choose one of ten cards.');
 if(game.selected.length>=3||game.selected.includes(index)||game.submission)return false;
 game.selected.push(index);if(game.selected.length===3){game.started=now;game.deadline=now+900000;}return true;
}
// Checks a saved round while rebuilding it. The deadline always follows from when the third card was turned.
export function restoreRound(saved){
 const {id,deck,selected,started,draft,allocations,submitted_at,feedback,practice}=saved,cards=deck.map(name=>companies.find(company=>company.name===name));
 if(typeof id!=='string'||cards.length!==10||cards.includes(undefined)||new Set(cards).size!==10||selected.length!==3||new Set(selected).size!==3||selected.some(i=>!cards[i])||
  !Number.isFinite(started)||typeof draft!=='string'||allocations.length!==4||allocations.some(value=>value!==null&&!Number.isFinite(value)))throw Error('This round is incomplete.');
 const game={...deal(),id,deck:cards,selected,started,deadline:started+900000,draft,allocations};
 if(submitted_at){submit(game,submitted_at);game.practice=practice;if(typeof feedback?.text==='string'&&typeof feedback.character?.name==='string')game.feedback=feedback;}
 return game;
}
export function submit(game,now=Date.now()){
 if(game.selected.length!==3||game.submission)throw Error('Reveal three cards and submit only once per round.');
 if(typeof game.draft!=='string'||game.draft.trim().length<40||game.draft.trim().length>8000)throw Error('Write a plan of 40–8,000 characters.');
 if(game.allocations.length!==4||game.allocations.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0||v>100)||Math.abs(game.allocations.reduce((a,b)=>a+b,0)-100)>.01)throw Error('Allocate exactly 100% across the companies and cash.');
 const selected=game.selected.map(i=>({...game.deck[i]}));
 return game.submission={round_id:game.id,companies:selected,plan:game.draft.trim(),allocation_percent:Object.fromEntries([...selected.map(c=>c.name),'Cash'].map((n,i)=>[n,game.allocations[i]])),hypothetical_capital:10000,currency:'USD',started_at:game.started,submitted_at:now,elapsed_seconds:Math.max(0,Math.floor((now-game.started)/1000)),on_time:now<=game.deadline,time_limit_seconds:900,scenario:'Educational hypothetical. Broad business labels are not live market research. No prices, orders or actual performance.'};
}
