import {$,esc,metric,money,pct,table} from './ui.mjs';

const scenarios=[
 {id:'broad',label:'Market selloff',move:()=>-.2},
 {id:'single',label:'Company setback',move:focused=>focused ? -.35 : 0},
 {id:'mixed',label:'Mixed market',move:focused=>focused ? .25 : -.15},
];

export function practiceOutcome(submission,scenario,focal){
 const companies=submission.companies.map(c=>c.name);
 const selected=scenarios.find(({id})=>id===scenario);
 if(!selected||!companies.includes(focal))throw Error('Choose a practice scenario and one of the cards.');
 const names=[...companies,'Cash'],capital=submission.hypothetical_capital;
 const total=names.reduce((n,name)=>n+submission.allocation_percent[name],0);
 const holdings=names.map(name=>{
  const weight=submission.allocation_percent[name]/total;
  const move=name==='Cash'?0:selected.move(name===focal);
  return {name,weight,move,impact:capital*weight*move};
 });
 const change=holdings.reduce((n,holding)=>n+holding.impact,0);
 return {scenario,focal,change,return:change/capital,ending_value:capital+change,holdings};
}

export function mountRoundPractice(root,game){
 const submission=game.submission;
 const companies=submission.companies.map(c=>c.name);
 const defaultCompany=companies.reduce((best,name)=>submission.allocation_percent[name]>submission.allocation_percent[best]?name:best);
 // A saved round may bring its own practice notes. Anything that no longer fits falls back to the start.
 if(!scenarios.some(({id})=>id===game.practice?.scenario)||!companies.includes(game.practice.company))game.practice={scenario:'broad',company:defaultCompany,note:''};
 const practice=game.practice;
 root.innerHTML='<section class="panel"><h2>Put your plan under pressure</h2><p>Try a made-up market day on your locked allocation. Cash stays flat and the company moves are hypothetical.</p>'+
  '<div class="controls"><label>Practice scenario<select id="practice-scenario" aria-label="Practice scenario">'+scenarios.map(({id,label})=>'<option value="'+id+'">'+label+'</option>').join('')+'</select></label>'+
  '<label id="practice-focus">Company in focus<select id="practice-company" aria-label="Company in focus">'+companies.map(company=>'<option>'+esc(company)+'</option>').join('')+'</select></label></div>'+
  '<div id="practice-results"></div><label>What would make you revise your plan?<textarea id="practice-note" maxlength="1200"></textarea></label>'+
  '<details><summary>Review your reasoning</summary><ul><li>Did your position sizes reflect your strongest and weakest evidence?</li><li>Did you explain a risk that could affect more than one company?</li><li>What specific fact would make you change your mind?</li></ul></details></section>';
 const scenario=$('#practice-scenario',root),company=$('#practice-company',root),note=$('#practice-note',root);
 scenario.value=practice.scenario;company.value=practice.company;note.value=practice.note;
 note.oninput=()=>{practice.note=note.value;};
 function update(){
  practice.scenario=scenario.value;practice.company=company.value;
  const outcome=practiceOutcome(submission,practice.scenario,practice.company),usd=value=>money(value,submission.currency,2);
  practice.outcome=outcome;
  $('#practice-focus',root).hidden=practice.scenario==='broad';
  const stats='<div class="metrics">'+metric('Plan change',usd(outcome.change))+metric('Plan return',pct(outcome.return,2))+metric('Ending practice value',usd(outcome.ending_value))+'</div>';
  $('#practice-results',root).innerHTML=stats+table(['Company / cash','Locked weight','Scenario move','Impact'],outcome.holdings.map(row=>[row.name,pct(row.weight,2),pct(row.move,0),usd(row.impact)]));
 }
 scenario.onchange=update;company.onchange=update;update();
}
