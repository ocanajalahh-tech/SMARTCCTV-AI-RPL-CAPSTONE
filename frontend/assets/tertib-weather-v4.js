(() => {
'use strict';
if(location.hostname!=='tertib.my.id')return;
const key='capstone_page', page='monitoring-cuaca';
let sidebar=null, pending=false, frame=null;
const $=id=>document.getElementById(id);
const selected=()=>location.pathname.startsWith('/app/')&&new URL(location.href).searchParams.get(key)===page;
function setSelection(on){const url=new URL(location.href);if(on)url.searchParams.set(key,page);else url.searchParams.delete(key);if(url.href!==location.href){if(on)history.pushState(history.state,'',url);else history.replaceState(history.state,'',url);}render();}
function markSummary(open){
  if(!sidebar||!sidebar.isConnected)return;
  const links=[...sidebar.querySelectorAll('a,button,[role="button"]')];
  const summary=links.find(e=>e.textContent.trim()==='Ringkasan');
  if(!summary)return;
  const item=summary.closest('li');
  [summary,item].filter(Boolean).forEach(e=>e.classList.toggle('tc-weather-summary-inactive',open));
}
function render(){const menu=$('tc-weather-menu'), open=!!(selected()&&menu&&sidebar&&sidebar.isConnected);if(menu){menu.classList.toggle('tc-active',open);menu.setAttribute('aria-pressed',String(open));if(open)menu.setAttribute('aria-current','page');else menu.removeAttribute('aria-current');}document.documentElement.classList.toggle('tc-weather-open',open);markSummary(open);if(!open){if(frame){frame.remove();frame=null;}return;}if(!frame){frame=document.createElement('iframe');frame.id='tc-weather-panel';frame.title='Monitoring Cuaca';frame.src='/assets/tertib-weather-v4.html?v=4';document.body.appendChild(frame);}const r=sidebar.getBoundingClientRect();const left=innerWidth<=700?0:Math.max(0,r.right);frame.style.left=left+'px';frame.style.width='calc(100% - '+left+'px)';}
function install(){const app=$('app');if(!app)return;if(!location.pathname.startsWith('/app/')){render();return;}if(!$('tc-weather-menu')){const h=[...app.querySelectorAll('a,button,[role="button"]')].find(e=>e.textContent.trim()==='Kesehatan Harian');if(!h)return;let candidate=null;for(let e=h.parentElement;e&&e!==app;e=e.parentElement){const r=e.getBoundingClientRect(),t=e.textContent;if(r.width>0&&r.width<=420&&r.left<80&&t.includes('Ringkasan')&&t.includes('Laporan Kapal'))candidate=e;}if(!candidate)return;sidebar=candidate;const button=document.createElement('button');button.type='button';button.id='tc-weather-menu';button.innerHTML='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v2M4 9H2M5 3l2 2M19 3l-2 2M7 12a5 5 0 1 1 10-2M8 21a4 4 0 0 1-.5-8 5 5 0 0 1 9.5 1 3.5 3.5 0 1 1 2 7Z"/></svg><span>Monitoring Cuaca</span>';const anchor=h.parentElement.tagName==='LI'?h.parentElement:h;if(anchor.tagName==='LI'){const li=document.createElement('li');li.append(button);anchor.after(li);}else anchor.after(button);button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();setSelection(true);});}render();}
function queue(){if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;install();});}
document.addEventListener('click',e=>{if(selected()&&sidebar&&sidebar.contains(e.target)&&!e.target.closest('#tc-weather-menu'))setSelection(false);},true);
window.addEventListener('message',e=>{if(frame&&e.origin===location.origin&&e.source===frame.contentWindow&&e.data?.type==='tertib-weather-close-v2')setSelection(false);});
window.addEventListener('popstate',queue);window.addEventListener('resize',queue);const app=$('app');if(app)new MutationObserver(queue).observe(app,{childList:true,subtree:true});install();
})();