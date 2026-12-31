function workspace(){
 return {study:null,init:null,profiles:{},chats:{},drafts:{},character:'rowan',game:null,evidence:[],notes:'',saved:null,replayCursor:0,alternative:null,detectiveTab:'cases',trial:null,simulation:null};
}
const sections={understanding:workspace(),portfolio:workspace(),story:{attempts:{},activeId:null}};
export let activeSection='understanding';
export let state=sections.understanding;
export function sectionState(section){return sections[section];}
export function selectSection(section){activeSection=section;state=sections[section];}
// saves.mjs adds study, story, game and track here once someone is signed in. Without an account it stays empty.
export const keep={};
export const studyChanged=(section=state)=>keep.study?.(section);
export const defaults={ppy:252,policy:'Buy and hold',fee:0,rf:.04,confidence:.95};
