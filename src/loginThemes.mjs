// Cosmetic, local-only. Invoke next() at entry, never from the form's render path.
export const LOGIN_THEME_IDS = Object.freeze(['horizon','index','aperture','suture','fold']);
export function createLoginThemePicker({storage,locks,random=Math.random,key='rc:login:appearance:v2'}={}) {
 const ids=LOGIN_THEME_IDS; let memory=null;
 function valid(s){return !!s && s.v===1 && ids.includes(s.last) && Array.isArray(s.remaining)
  && s.remaining.length<ids.length && new Set(s.remaining).size===s.remaining.length
  && s.remaining.every(id=>ids.includes(id)&&id!==s.last)}
 function previous(){
  let old=memory;if(storage)try{const raw=storage.getItem(key);if(raw!==null){const s=JSON.parse(raw);if(valid(s))old=s}}catch{}
  return old;
 }
 function draw(){
  const old=previous();
  const pool=old?.remaining.length?[...old.remaining]:[...ids];
  const candidates=pool.length===ids.length && old ? pool.filter(id=>id!==old.last):pool;
  const id=candidates[Math.floor(random()*candidates.length)];
  memory={v:1,last:id,remaining:pool.filter(x=>x!==id)};
  let persisted=false;try{if(storage){storage.setItem(key,JSON.stringify(memory));persisted=true}}catch{storage=null}
  return {id,position:ids.length-memory.remaining.length,persisted};
 }
 return {last(){return previous()?.last || null}, async next(){
   if(locks && typeof locks.request==='function')try{return await locks.request(key,{mode:'exclusive'},draw)}catch{}
   return draw();
 }};
}

const VISIT_KEY = 'rc:appearance:visit:v1';

// Keep one selection within a tab. Email links opened in another tab can
// resume the last local selection without consuming another shuffle slot.
export function createAppearanceVisit({storage, tabStorage, locks, random} = {}) {
  const picker = createLoginThemePicker({storage, locks, random});
  let active = null;
  let pending = null;
  try {
    const saved = tabStorage?.getItem(VISIT_KEY);
    if (LOGIN_THEME_IDS.includes(saved)) active = saved;
  } catch { /* The tab can still use its in-memory selection. */ }
  function resolve(resume = false) {
    if (active) return Promise.resolve(active);
    if (pending) return pending;
    const previous = resume && picker.last();
    const selection = previous ? Promise.resolve(previous) : picker.next().then(result => result.id);
    const request = selection.then(id => {
      if (pending === request) {
        active = id;
        pending = null;
        try { tabStorage?.setItem(VISIT_KEY, id); } catch { /* Optional storage. */ }
      }
      return id;
    });
    pending = request;
    return request;
  }
  return {
    current: () => active,
    resolve,
    nextVisit() {
      active = null;
      pending = null;
      try { tabStorage?.removeItem(VISIT_KEY); } catch { /* Optional storage. */ }
      return resolve();
    },
  };
}
