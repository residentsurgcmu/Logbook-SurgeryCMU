// Only the static, identity-free snapshot map is passed here. Export its appearance
// without interactive attributes or any surrounding document/participant content.
export function snapshot(svg, date, taken) {
  const clone=svg.cloneNode(true);
  const orig=svg.querySelectorAll('*');
  clone.querySelectorAll('*').forEach((node,i)=>{
    const cs=getComputedStyle(orig[i]);
    for (const v of ['fill','stroke','color','font-size','font-weight','font-family'])
      node.style.setProperty(v,cs.getPropertyValue(v));
    for (const a of [...node.attributes]) if(/^(aria-|data-|role|tabindex|class|on)/i.test(a.name))node.removeAttribute(a.name);
  });
  clone.removeAttribute('class');
  clone.setAttribute('viewBox','0 -54 610 690');
  const svgNS='http://www.w3.org/2000/svg';
  const back=document.createElementNS(svgNS,'rect'), title=document.createElementNS(svgNS,'text');
  for(const [a,v] of Object.entries({x:0,y:-54,width:610,height:690,fill:getComputedStyle(svg.parentNode).backgroundColor}))back.setAttribute(a,v);
  title.setAttribute('x',305); title.setAttribute('y',-16); title.setAttribute('fill',getComputedStyle(svg).color);
  title.textContent='RC · '+date+' · ยืนยันที่นั่ง '+taken+' / 64';
  clone.prepend(back,title);
  return new XMLSerializer().serializeToString(clone);
}
export function download(name,data,type) {
  const a=document.createElement('a');
  const path=URL.createObjectURL(new Blob([data],{type}));
  a.href=path;a.download=name;
  document.body.appendChild(a);a.click();a.remove();
  window.setTimeout(()=>URL.revokeObjectURL(path),30000);
}
