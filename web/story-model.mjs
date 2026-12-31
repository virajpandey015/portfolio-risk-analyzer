// Original fictional cases. All market moves are invented, with no probability assigned.
export const stories=[
 {id:'tuition',person:'Maya',title:'The tuition deadline',description:'Maya has a place in a training program and wants to cover her tuition before enrollment closes.',start:1800,target:3600,months:18,budget:120,expense:400,event:'A laptop repair costs $400 just as the enrollment date approaches.',reducedTarget:3200,reduction:'Use the smaller materials package instead of the full one.',moves:[.06,-.12,.04]},
 {id:'studio',person:'Noah',title:'A room to create',description:'Noah is saving for equipment to turn a spare room into a small creative studio.',start:1000,target:2200,months:12,budget:75,expense:250,event:'An unexpected household expense takes $250 from the studio fund.',extension:6,reducedTarget:1800,reduction:'Start with secondhand equipment and fewer accessories.',moves:[.08,-.16,.05]},
 {id:'workshop',person:'Priya',title:'The workshop fund',description:'Priya wants to build a fund for a three-year skills project while keeping her monthly savings manageable.',start:5000,target:8000,months:36,budget:100,expense:650,event:'A course fee arrives earlier than expected and requires $650.',extension:12,moves:[.12,-.18,.09]},
 {id:'travel',person:'Elena',title:'A family trip',description:'Elena is planning a family trip with a fixed departure date and a budget that includes emergencies.',start:2500,target:5000,months:24,budget:130,expense:500,event:'A necessary travel document and medical appointment cost $500.',reducedTarget:4200,reduction:'Choose a shorter trip and simpler accommodation.',moves:[.05,-.09,.06]},
 {id:'stretch',person:'Jordan',title:'The impossible-looking goal',description:'Jordan has $2,000 saved toward an $8,000 training program and hopes to pay for it within 18 months. The gap is substantial.',start:2000,target:8000,months:18,budget:180,expense:350,event:'A transport repair costs $350 and the training deadline has not changed.',extension:18,reducedTarget:5000,reduction:'Take a smaller modular course and postpone the remaining modules.',moves:[.15,-.25,.12]},
 {id:'long-term',person:'Sam',title:'A five-year horizon',description:'Sam is building a future education fund and has time to revisit assumptions along the way.',start:10000,target:18000,months:60,budget:125,expense:1000,event:'A family emergency requires $1,000 from the fund.',extension:12,moves:[.10,-.20,.14]},
];
export const storyById=id=>stories.find(story=>story.id===id);
export const exposures=[{value:0,label:'Stable model',detail:'The whole balance has a hypothetical 0% return.'},{value:.5,label:'Mixed model',detail:'Half of the balance follows the invented market move.'},{value:1,label:'Variable model',detail:'The entire balance follows the invented market move, including losses.'}];
export const goalMath=story=>({gap:story.target-story.start,monthlyNeed:(story.target-story.start)/story.months,annualGrowth:Math.expm1(Math.log(story.target/story.start)*12/story.months)});
export const chapters=story=>[Math.floor(story.months/3),Math.floor(story.months/3),story.months-2*Math.floor(story.months/3)];
export function revisions(story){
 return [{id:'keep',label:'Keep the original goal',detail:'Keep the original deadline and target, even if the plan now falls short.'},...(story.extension?[{id:'extend',label:'Extend the deadline',detail:'Allow '+story.extension+' extra months of saving toward the original target.'}]:[]),...(story.reducedTarget?[{id:'reduce',label:'Reduce the goal’s scope',detail:story.reduction}]:[])];
}
const round=value=>Math.round(value*100)/100;
function validMonthly(value,story){return Number.isFinite(value)&&value>=0&&value<=story.budget&&Math.abs(value*100-Math.round(value*100))<1e-7;}
export function validateChoices(story,choices){
 if(!story||!choices||typeof choices!=='object')throw Error('Choose a story first.');
 const {plan,event,finish}=choices;
 if(!plan){if(event||finish)throw Error('Complete the chapters in order.');return;}
 if(!validMonthly(plan.monthly,story)||!exposures.some(item=>item.value===plan.exposure))throw Error('Choose a monthly saving amount within this person’s budget and one model.');
 if(!event){if(finish)throw Error('Complete the chapters in order.');return;}
 if(!validMonthly(event.monthly,story)||!revisions(story).some(item=>item.id===event.revision))throw Error('Choose an available goal revision and a saving amount within budget.');
 if(finish&&!exposures.some(item=>item.value===finish.exposure))throw Error('Choose a final model.');
}
export const newAttempt=()=>({id:crypto.randomUUID(),choices:{},draft:{},reflection:'',feedback:null,feedbackError:null,pending:null,consent:false});
// Choices that no longer fit the story start it again, but the written reflection always comes back.
export function restoreAttempt(story,saved){
 const {choices,draft,reflection,feedback}=saved,attempt=newAttempt();
 if(typeof reflection==='string')attempt.reflection=reflection.slice(0,2000);
 try{validateChoices(story,choices);}catch{return attempt;}
 if(draft&&typeof draft==='object')attempt.draft=draft;
 if(typeof feedback?.text==='string'&&typeof feedback.reflection==='string')attempt.feedback=feedback;
 return Object.assign(attempt,{choices});
}
export function evaluateStory(story,choices,{adverse=false}={}){
 validateChoices(story,choices);
 const ledger=[],periods=chapters(story),{plan,event,finish}=choices;
 let balance=story.start,elapsed=0,contributed=0,marketChange=0,expensePaid=0,unfundedExpense=0,originalDeadlineBalance=null;
 const moves=adverse?[-.12,-.24,-.15]:story.moves;
 function advance(months,monthly,exposure,move,expense=0){
  const before=balance,paid=Math.min(before,expense),gap=expense-paid;
  const change=round((before-paid)*exposure*move),saved=round(monthly*months);
  balance=round(before-paid+change+saved);elapsed+=months;contributed=round(contributed+saved);marketChange=round(marketChange+change);expensePaid=round(expensePaid+paid);unfundedExpense=round(unfundedExpense+gap);
  ledger.push({elapsed,months,before,expense:paid,unfundedExpense:gap,exposure,move,change,saved,balance});
 }
 if(plan)advance(periods[0],plan.monthly,plan.exposure,moves[0]);
 if(event)advance(periods[1],event.monthly,plan.exposure,moves[1],story.expense);
 if(finish){advance(periods[2],event.monthly,finish.exposure,moves[2]);originalDeadlineBalance=balance;if(event.revision==='extend')advance(story.extension,event.monthly,0,0);}
 const target=event?.revision==='reduce'?story.reducedTarget:story.target,deadline=story.months+(event?.revision==='extend'?story.extension:0);
 return {ledger,balance,elapsed,contributed,marketChange,expensePaid,unfundedExpense,target,deadline,originalDeadlineBalance,complete:Boolean(finish),gap:round(target-balance),originalGap:originalDeadlineBalance===null?null:round(story.target-originalDeadlineBalance)};
}
export function storyFeedback(story,choices){
 const result=evaluateStory(story,choices),rough=evaluateStory(story,choices,{adverse:true});
 if(!result.complete)throw Error('Complete all chapters first.');
 const lessons=[];
 if(result.unfundedExpense>0)lessons.push('The plan left part of an essential expense unfunded. A complete plan needs to account for that obligation as well as the goal.');
 if(result.gap>0)lessons.push('The revised goal still has a shortfall on this invented path. Recheck the gap, budget, scope and deadline before making assumptions about growth.');
 else lessons.push('The revised goal was reached on this invented path. That arithmetic result depends on the assumptions and does not establish a reliable future outcome.');
 if(choices.event.revision==='extend')lessons.push('Extra time added saving opportunities. Compare the original deadline result with the extended plan.');
 if(choices.event.revision==='reduce')lessons.push('Changing the scope reduced the amount needed. The original goal should still be reported separately.');
 if(choices.plan.exposure>0||choices.finish.exposure>0)lessons.push('Compare the rougher path with the chapter path. Exposure to variable returns can help or hurt the balance, and a short deadline leaves less time to recover.');
 else lessons.push('The stable model avoided the invented market moves. Its result still depends on having enough monthly savings and covering unexpected expenses.');
 return {result,rough,lessons};
}
