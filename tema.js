/* Cor do app: Aurora (padrão) ou Rosé, salva só neste aparelho (localStorage "cs:tema"). Carregado no <head> para não piscar. */
(function(){
  const K="cs:tema";
  const ler=()=>{try{return localStorage.getItem(K)||"aurora"}catch(e){return "aurora"}};
  function aplicar(t){const rose=t==="rose";const r=document.documentElement;if(rose)r.dataset.theme="rose";else delete r.dataset.theme;
    const m=document.querySelector('meta[name="theme-color"]');if(m)m.content=rose?"#0d0a0e":"#0a0d12";
    document.querySelectorAll("[data-theme-opt]").forEach(b=>b.setAttribute("aria-checked",String(b.dataset.themeOpt===(rose?"rose":"aurora"))))}
  aplicar(ler());
  document.addEventListener("DOMContentLoaded",()=>{
    const btn=document.getElementById("themeBtn"),menu=document.getElementById("themeMenu");if(!btn||!menu)return;
    const abrir=v=>{menu.hidden=!v;btn.setAttribute("aria-expanded",String(v))};
    aplicar(ler());
    btn.addEventListener("click",e=>{e.stopPropagation();abrir(menu.hidden)});
    menu.querySelectorAll("[data-theme-opt]").forEach(b=>b.addEventListener("click",e=>{e.stopPropagation();const t=b.dataset.themeOpt;try{localStorage.setItem(K,t)}catch(x){}aplicar(t);abrir(false);
      if(typeof toast==="function")toast(t==="rose"?"Cor Rosé ativada":"Cor Aurora ativada")}));
    document.addEventListener("click",e=>{if(!menu.hidden&&!e.target.closest("#themeMenu"))abrir(false)});
  });
})();
