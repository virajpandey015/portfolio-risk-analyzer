function workspace(){
 return {study:null,init:null,profiles:{},chats:{},drafts:{},character:'rowan',game:null,evidence:[],notes:'',saved:null,replayCursor:0,alternative:null,detectiveTab:'cases',trial:null,simulation:null};
}
const sections={understanding:workspace(),portfolio:workspace(),story:{attempts:{},activeId:null}};
export let activeSection='understanding';
export let state=sections.understanding;
export function sectionState(section){return sections[section];}
export function selectSection(section){activeSection=section;state=sections[section];}
// Autosave listens here once someone is signed in. Without an account nothing listens.
let listener=()=>{};
export const onStudyChange=next=>{listener=next;};
export const studyChanged=(section=state)=>listener(section);
export const defaults={ppy:252,policy:'Buy and hold',fee:0,rf:.04,confidence:.95};
