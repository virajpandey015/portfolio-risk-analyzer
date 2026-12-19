// Homepage motion control: pauses the scrolling candle backdrop and ticker (CSS animations) via #home.scene-paused.
export function mountVoid(home){
 const button=home.querySelector('#motion');
 let paused=false;
 function sync(){
  home.classList.toggle('scene-paused',paused);
  button.setAttribute('aria-pressed',String(paused));
  button.setAttribute('aria-label',paused?'Resume scene motion':'Pause scene motion');
  button.querySelector('.motion-label').textContent=paused?'Play motion':'Pause motion';
  button.querySelector('.motion-glyph').textContent=paused?'▷':'Ⅱ';
 }
 button.onclick=()=>{paused=!paused;sync();};
 button.closest('.void-controls').hidden=false;
 sync();
 return sync;
}
