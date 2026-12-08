/* Check Smart: inspeção sanitária com checklist RDC 216 + CVS 3, fotos das não conformidades, Excel e ZIP.
   Os dados ficam só neste aparelho (IndexedDB). Nada é enviado para servidores. */
"use strict";
const B=window.CS_BASE,R=window.CSRel;
const ITENS=B.checklist.itens,BLOCOS=B.checklist.blocos,SLA=B.sla;
const KIDX=new Map(ITENS.map((it,i)=>[it.n,i+1]));
const ITEM=new Map(ITENS.map(it=>[it.n,it]));
const blocoNome=b=>b.replace(/^\d+\.\s*/,"");
/* Temas (blocos) escolhidos para a inspeção. Inspeção antiga sem temas = todos. */
const temasDe=i=>(i&&i.temas&&i.temas.length)?BLOCOS.filter(b=>i.temas.includes(b)):BLOCOS;
const itensDe=i=>{const t=new Set(temasDe(i).map(blocoNome));return ITENS.filter(it=>t.has(it.bloco))};
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad=R.pad,num=i=>pad(i.id,6);
const hoje=()=>{const d=new Date();return `${d.getFullYear()}-${pad(d.getMonth()+1,2)}-${pad(d.getDate(),2)}`};
const agoraHora=()=>{const d=new Date();return `${pad(d.getHours(),2)}:${pad(d.getMinutes(),2)}`};
const isoBr=iso=>R.dataBr(iso);
const brIso=t=>{const m=String(t||"").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(!m)return "";const d=new Date(+m[3],+m[2]-1,+m[1]);return d.getDate()==+m[1]&&d.getMonth()==+m[2]-1?`${m[3]}-${m[2]}-${m[1]}`:""};
const dh=ts=>ts?new Date(ts).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}):"";
const RES_TXT={C:"Conforme",NC:"Não conforme",NA:"Não aplicável","":"Não avaliado"};

/* ---------- Armazenamento (IndexedDB) ---------- */
let dbP=null;
function db(){return dbP||(dbP=new Promise((ok,err)=>{const r=indexedDB.open("check-smart",1);
  r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore("insp",{keyPath:"id"});const f=d.createObjectStore("fotos",{keyPath:"id"});f.createIndex("insp","insp");d.createObjectStore("meta",{keyPath:"k"})};
  r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)}))}
async function tx(store,mode,fn){const d=await db();return new Promise((ok,err)=>{const t=d.transaction(store,mode);const s=t.objectStore(store);let res;Promise.resolve(fn(s)).then(v=>res=v);t.oncomplete=()=>ok(res);t.onerror=()=>err(t.error);t.onabort=()=>err(t.error||new Error("abortado"))})}
const req=r=>new Promise((ok,err)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
const getInsp=id=>tx("insp","readonly",s=>req(s.get(id)));
const allInsp=()=>tx("insp","readonly",s=>req(s.getAll()));
const putInsp=i=>tx("insp","readwrite",s=>req(s.put(i)));
const fotosDe=id=>tx("fotos","readonly",s=>req(s.index("insp").getAll(id)));
const allFotosMeta=()=>tx("fotos","readonly",s=>req(s.getAll())).then(a=>a.map(f=>({id:f.id,insp:f.insp,item:f.item})));
const putFoto=f=>tx("fotos","readwrite",s=>req(s.put(f)));
const delFoto=id=>tx("fotos","readwrite",s=>req(s.delete(id)));
async function proximoNumero(){return tx("meta","readwrite",async s=>{const m=(await req(s.get("seq")))||{k:"seq",v:0};m.v++;s.put(m);return m.v})}
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});

/* ---------- Configuração ---------- */
const CFG_K="cs:cfg";
const cfg=()=>{try{return JSON.parse(localStorage.getItem(CFG_K))||{}}catch(e){return {}}};
const setCfg=c=>localStorage.setItem(CFG_K,JSON.stringify(c));

/* ---------- Estado ---------- */
let cur=null,fotos=[],urls=new Map(),filtro="todos",busca="",abertos=new Set(),ultimoZip=null,fotoAlvo=null,trocaAlvo=null;
const url=f=>{if(!urls.has(f.id))urls.set(f.id,URL.createObjectURL(f.blob));return urls.get(f.id)};
function limparUrls(){for(const u of urls.values())URL.revokeObjectURL(u);urls.clear()}
function log(ev,det){if(!cur)return;(cur.historico=cur.historico||[]).push({em:Date.now(),ev,det:det||""})}
let saveT=null;
function salvar(imediato){if(!cur)return;const st=$("#saveSt");st.textContent="Salvando…";clearTimeout(saveT);
  const go=()=>{cur.alteradaEm=Date.now();putInsp(cur).then(()=>{st.textContent="Salvo ✓"}).catch(e=>{st.textContent="";alerta("Não foi possível salvar: "+e.message)})};
  if(imediato)go();else saveT=setTimeout(go,350)}
function toast(t,ms){const el=$("#toast");el.textContent=t;el.hidden=false;clearTimeout(el._t);el._t=setTimeout(()=>el.hidden=true,ms||2600)}

/* ---------- Modal ---------- */
function modal(html,onClick){const m=$("#modal"),s=m.querySelector(".sheet");s.innerHTML=html;m.hidden=false;
  return new Promise(ok=>{const fim=v=>{m.hidden=true;s.innerHTML="";m.onclick=null;ok(v)};
    m.onclick=e=>{if(e.target===m){fim(null);return}const b=e.target.closest("[data-v]");if(b){if(onClick&&onClick(b.dataset.v,s)===false)return;fim(b.dataset.v)}};
    s._fim=fim})}
const alerta=t=>modal(`<h3>Atenção</h3><p>${esc(t)}</p><div class="acts"><button class="btn pri" data-v="ok">OK</button></div>`);
const confirmar=(t,txt,sim,nao,perigo)=>modal(`<h3>${esc(t)}</h3><p class="muted">${txt}</p><div class="acts"><button class="btn ${perigo?"danger":"pri"}" data-v="sim">${esc(sim||"Confirmar")}</button><button class="btn" data-v="nao">${esc(nao||"Cancelar")}</button></div>`).then(v=>v==="sim");

/* ---------- Fotos ---------- */
async function processar(file){
  const img=await new Promise((ok,err)=>{const u=URL.createObjectURL(file),i=new Image();i.onload=()=>{URL.revokeObjectURL(u);ok(i)};i.onerror=()=>{URL.revokeObjectURL(u);err(new Error("Imagem não reconhecida"))};i.src=u});
  const M=1600,k=Math.min(1,M/Math.max(img.naturalWidth,img.naturalHeight));const w=Math.round(img.naturalWidth*k),h=Math.round(img.naturalHeight*k);
  const c=document.createElement("canvas");c.width=w;c.height=h;c.getContext("2d").drawImage(img,0,0,w,h);
  const blob=await new Promise(ok=>c.toBlob(ok,"image/jpeg",.85));if(!blob)throw new Error("Falha ao converter a foto");return {blob,w,h};
}
function abrirCamera(n){fotoAlvo=n;$("#inCam").value="";$("#inCam").click()}
function abrirGaleria(n){fotoAlvo=n;$("#inGal").value="";$("#inGal").click()}
async function receberFotos(files){
  if(!cur||!fotoAlvo||!files.length)return;const n=fotoAlvo;let ok=0;
  for(const f of files){try{const p=await processar(f);
      const reg={id:crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random(),insp:cur.id,item:n,blob:p.blob,w:p.w,h:p.h,size:p.blob.size,legenda:"",em:Date.now()};
      await putFoto(reg);fotos.push(reg);ok++}catch(e){alerta("Uma foto não pôde ser salva: "+e.message)}}
  if(ok){log("Foto adicionada",`Item ${n}: ${ok} foto(s)`);salvar(true);toast(ok>1?`${ok} fotos salvas no item ${n}`:`Foto salva no item ${n}`)}
  atualizarItem(n);atualizarProg();
}
$("#inCam").onchange=e=>receberFotos([...e.target.files]);
$("#inGal").onchange=e=>receberFotos([...e.target.files]);
$("#inRep").onchange=async e=>{const f=e.target.files[0];if(!f||!trocaAlvo)return;const reg=fotos.find(x=>x.id===trocaAlvo);if(!reg)return;
  try{const p=await processar(f);if(urls.has(reg.id)){URL.revokeObjectURL(urls.get(reg.id));urls.delete(reg.id)}
    Object.assign(reg,{blob:p.blob,w:p.w,h:p.h,size:p.blob.size,em:Date.now()});await putFoto(reg);log("Foto substituída",`Item ${reg.item}`);salvar(true);atualizarItem(reg.item);toast("Foto substituída")}catch(err){alerta(err.message)}};
function nomesProvisorios(n){return fotos.filter(f=>f.item===n).sort((a,b)=>a.em-b.em)}
async function verFoto(id){
  const f=fotos.find(x=>x.id===id);if(!f)return;const ro=cur.status==="finalizada";const lista=nomesProvisorios(f.item),ord=lista.indexOf(f)+1;
  const nome=f.nome||R.nomes.foto(cur,KIDX.get(f.item),ord);
  const v=await modal(`<div class="viewer"><h3>Item ${esc(f.item)} · Foto ${pad(ord,2)}</h3><img src="${url(f)}" alt=""><p class="small muted">${esc(nome)} · ${dh(f.em)}</p>
    <label class="fld"><span>Legenda</span><input type="text" id="leg" value="${esc(f.legenda)}" ${ro?"disabled":""} maxlength="200" placeholder="Ex.: ralo sem tampa na área de cocção"></label></div>
    <div class="acts">${ro?"":`<button class="btn pri" data-v="salvar">Salvar legenda</button><div class="row"><button class="btn" data-v="trocar">Substituir</button><button class="btn danger" data-v="excluir">Excluir</button></div>`}<button class="btn" data-v="fechar">Fechar</button></div>`,
    (v,s)=>{if(v==="salvar"||v==="trocar")f._leg=s.querySelector("#leg").value});
  if(ro)return;
  if(f._leg!=null&&f._leg!==f.legenda){f.legenda=f._leg.trim();delete f._leg;await putFoto(f);log("Legenda",`Item ${f.item}`);salvar()}
  if(v==="trocar"){trocaAlvo=f.id;$("#inRep").value="";$("#inRep").click()}
  if(v==="excluir"&&await confirmar("Excluir esta foto?","A foto sai da inspeção. Isso não pode ser desfeito.","Excluir","Manter",true)){
    await delFoto(f.id);fotos=fotos.filter(x=>x.id!==f.id);log("Foto excluída",`Item ${f.item}`);salvar(true);atualizarItem(f.item);atualizarProg();toast("Foto excluída")}
}

/* ---------- Roteamento ---------- */
const go=h=>{if(location.hash===h)rota();else location.hash=h};
window.addEventListener("hashchange",rota);
$("#goHome").onclick=()=>go("#");
$("#btnCfg").onclick=config;
document.addEventListener("focusin",e=>{if(e.target.matches("input[type=text],input[type=search],input[type=email],textarea"))document.body.classList.add("kb")});
document.addEventListener("focusout",()=>setTimeout(()=>{if(!document.activeElement||!document.activeElement.matches("input,textarea"))document.body.classList.remove("kb")},60));

async function rota(){
  const h=location.hash.replace(/^#/,"");const m=h.match(/^i\/(\d+)(?:\/(\w+))?$/);
  $("#saveSt").textContent="";
  if(h==="nova")return telaDados(null);
  if(m){const id=+m[1];if(!cur||cur.id!==id){const i=await getInsp(id);if(!i){go("#");return}cur=i;limparUrls();fotos=await fotosDe(id);ultimoZip=null;filtro="todos";busca="";abertos=new Set()}
    if(m[2]==="dados"&&cur.status!=="finalizada")return telaDados(cur);
    if(m[2]==="revisar"&&cur.status!=="finalizada")return telaRevisar();
    if(m[2]==="hist")return telaHistorico();
    if(cur.status==="finalizada")return telaFinalizada();
    return telaChecklist()}
  cur=null;limparUrls();fotos=[];return telaInicio();
}

/* ---------- Início: lista de inspeções ---------- */
let filtroIni="todas",buscaIni="";
async function telaInicio(){
  const lista=(await allInsp()).sort((a,b)=>b.id-a.id);const fm=await allFotosMeta();
  const nFotos=id=>fm.filter(f=>f.insp===id).length;
  const app=$("#app");
  const c=cfg();
  app.innerHTML=`<h1>Inspeções</h1><p class="muted small">${c.nome?`Avaliador: <b>${esc(c.nome)}</b>`:`<button class="linkbtn" id="cfgLink">Informe seu nome em ⚙︎ Meus dados</button>`}</p>
    <div class="kpis"><div class="kpi"><b>${lista.length}</b><span>inspeções</span></div><div class="kpi ok"><b>${lista.filter(i=>i.status==="finalizada").length}</b><span>finalizadas</span></div><div class="kpi"><b>${lista.filter(i=>i.status!=="finalizada").length}</b><span>em andamento</span></div></div>
    <div style="margin:14px 0"><input type="search" id="bIni" placeholder="Buscar por nº, restaurante, fornecedor…" value="${esc(buscaIni)}"></div>
    <div class="chips">${[["todas","Todas"],["andamento","Em andamento"],["finalizada","Finalizadas"]].map(([k,t])=>`<button class="chip ${filtroIni===k?"on":""}" data-f="${k}">${t}</button>`).join("")}</div>
    <div id="lst"></div>
    <div class="bottom"><div class="in"><button class="btn pri big" id="nova">＋ Nova inspeção</button></div></div>`;
  const desenhar=()=>{const q=buscaIni.trim()?R.slug(buscaIni):"";const l=lista.filter(i=>(filtroIni==="todas"||(filtroIni==="finalizada"?i.status==="finalizada":i.status!=="finalizada"))&&(!q||R.slug([num(i),i.restaurante,i.unidade,i.fornecedor,i.avaliador,i.tipo||""].join(" ")).includes(q)));
    $("#lst").innerHTML=l.length?l.map(i=>{const st=estat(i);return `<button class="card insp" data-id="${i.id}"><div class="l1"><span class="num">Nº ${num(i)} · ${isoBr(i.data)} ${esc(i.hora||"")}</span><span class="tag ${i.status==="finalizada"?"ok":"rasc"}">${i.status==="finalizada"?"Finalizada":"Em andamento"}</span></div>
      <div class="nm">${esc(i.restaurante)}</div><div class="small muted">${esc(i.unidade)} · ${esc(i.fornecedor)}</div>
      <div class="small" style="margin-top:6px">${st.aval}/${st.total} avaliados · ${temasDe(i).length===BLOCOS.length?"todos os temas":temasDe(i).length===1?esc(temasDe(i)[0]):temasDe(i).length+" temas"} · <span class="${st.NC?"bad":""}">${st.NC} NC</span> · ${nFotos(i.id)} fotos${st.pct!=null?` · ${Math.round(st.pct*100)}% conforme`:""}</div>
      <div class="bar"><i style="width:${Math.round(st.aval/st.total*100)}%"></i></div></button>`}).join(""):`<div class="empty">${lista.length?"Nada encontrado.":"Nenhuma inspeção ainda.<br>Toque em <b>＋ Nova inspeção</b> para começar."}</div>`};
  desenhar();
  $("#bIni").oninput=e=>{buscaIni=e.target.value;desenhar()};
  app.querySelectorAll("[data-f]").forEach(b=>b.onclick=()=>{filtroIni=b.dataset.f;app.querySelectorAll("[data-f]").forEach(x=>x.classList.toggle("on",x===b));desenhar()});
  $("#lst").onclick=e=>{const b=e.target.closest("[data-id]");if(b)go("#i/"+b.dataset.id)};
  $("#nova").onclick=()=>go("#nova");
  const cl=$("#cfgLink");if(cl)cl.onclick=config;
}
function estat(i){const its=itensDe(i);const s={C:0,NC:0,NA:0,aval:0,alta:0,total:its.length};for(const it of its){const r=(i.resp[it.n]||{}).r;if(r){s.aval++;s[r]++;if(r==="NC"&&it.criticidade==="Alta")s.alta++}}
  s.pct=(s.C+s.NC)?s.C/(s.C+s.NC):null;return s}

/* ---------- Identificação ---------- */
async function telaDados(i){
  const nova=!i;const lista=await allInsp();const c=cfg();
  const uniq=k=>[...new Set(lista.map(x=>x[k]).filter(Boolean))].sort();
  const v=i||{unidade:"",restaurante:"",fornecedor:"",data:hoje(),hora:agoraHora(),avaliador:c.nome||"",obsGerais:""};
  const unidades=Object.keys(B.restaurantes);
  const restOpts=u=>{const l=B.restaurantes[u]||[];return `<option value="">Selecione…</option>${l.map(r=>`<option ${v.restaurante===r?"selected":""}>${esc(r)}</option>`).join("")}<option value="__outro" ${v.restaurante&&u&&!l.includes(v.restaurante)?"selected":""}>Outro (digitar)</option>`};
  const outro=v.restaurante&&!(B.restaurantes[v.unidade]||[]).includes(v.restaurante);
  $("#app").innerHTML=`<h1>${nova?"Nova inspeção":"Identificação · Nº "+num(i)}</h1><p class="muted small">${nova?"O número da inspeção é criado automaticamente ao iniciar.":"Altere e toque em Salvar."}</p>
   <div class="card">
    <label class="fld" data-k="unidade"><span>Unidade <em>*</em></span><select id="fUni"><option value="">Selecione…</option>${unidades.map(u=>`<option ${v.unidade===u?"selected":""}>${esc(u)}</option>`).join("")}</select></label>
    <label class="fld" data-k="restaurante"><span>Restaurante <em>*</em></span><select id="fRest">${restOpts(v.unidade)}</select></label>
    <label class="fld ${outro?"":"hide"}" id="wOutro" data-k="restaurante2"><span>Nome do restaurante <em>*</em></span><input type="text" id="fRestO" value="${outro?esc(v.restaurante):""}" maxlength="60"></label>
    <label class="fld" data-k="fornecedor"><span>Fornecedor responsável <em>*</em></span><input type="text" id="fForn" list="dlForn" value="${esc(v.fornecedor)}" maxlength="80" autocomplete="off"><datalist id="dlForn">${uniq("fornecedor").map(x=>`<option value="${esc(x)}">`).join("")}</datalist></label>
    <div class="row"><label class="fld" data-k="data"><span>Data <em>*</em></span><input type="text" id="fData" inputmode="numeric" placeholder="dd/mm/aaaa" maxlength="10" value="${isoBr(v.data)}"></label>
    <label class="fld" data-k="hora"><span>Horário <em>*</em></span><input type="text" id="fHora" inputmode="numeric" placeholder="hh:mm" maxlength="5" value="${esc(v.hora)}"></label></div>
    <label class="fld" data-k="avaliador"><span>Responsável pela avaliação <em>*</em></span><input type="text" id="fAval" value="${esc(v.avaliador)}" maxlength="80"></label>
    <div class="fld" data-k="temas"><span>Temas desta inspeção <em>*</em> <button type="button" class="linkbtn small" id="tTodos" style="float:right">Marcar todos</button></span>
      <div class="temas">${BLOCOS.map(b=>{const n=ITENS.filter(it=>it.bloco===blocoNome(b)).length;const on=(v.temas&&v.temas.length?v.temas:[]).includes(b);return `<label class="tema ${on?"on":""}"><input type="checkbox" value="${esc(b)}" ${on?"checked":""}><span>${esc(b)}</span><small>${n}</small></label>`}).join("")}</div>
      <div class="small muted" id="tRes" style="margin-top:6px"></div></div>
    <label class="fld"><span>Observações gerais</span><textarea id="fObs" maxlength="2000">${esc(v.obsGerais)}</textarea></label>
   </div>
   <div class="row" style="margin:14px 0 30px"><button class="btn" id="voltar" style="flex:.5">Voltar</button><button class="btn pri big" id="ok">${nova?"Iniciar checklist →":"Salvar"}</button></div>${nova?"":`<button class="btn danger" id="excluir" style="margin-bottom:30px">Excluir esta inspeção (rascunho)</button>`}`;
  const mask=(el,f)=>el.addEventListener("input",()=>{const d=el.value.replace(/\D/g,"");el.value=f(d)});
  mask($("#fData"),d=>d.length>4?`${d.slice(0,2)}/${d.slice(2,4)}/${d.slice(4,8)}`:d.length>2?`${d.slice(0,2)}/${d.slice(2)}`:d);
  mask($("#fHora"),d=>d.length>2?`${d.slice(0,2)}:${d.slice(2,4)}`:d);
  $("#fUni").onchange=e=>{v.unidade=e.target.value;v.restaurante="";$("#fRest").innerHTML=restOpts(v.unidade);$("#wOutro").classList.add("hide")};
  $("#fRest").onchange=e=>$("#wOutro").classList.toggle("hide",e.target.value!=="__outro");
  const temaRes=()=>{const sel=[...document.querySelectorAll(".tema input:checked")].map(x=>x.value);const n=ITENS.filter(it=>sel.map(blocoNome).includes(it.bloco)).length;$("#tRes").textContent=sel.length?`${sel.length} tema(s) · ${n} perguntas`:"Escolha um ou mais temas";$("#tTodos").textContent=sel.length===BLOCOS.length?"Desmarcar todos":"Marcar todos"};
  document.querySelectorAll(".tema input").forEach(x=>x.onchange=()=>{x.parentElement.classList.toggle("on",x.checked);document.querySelector("[data-k=temas]").classList.remove("err");temaRes()});
  $("#tTodos").onclick=()=>{const all=document.querySelectorAll(".tema input");const marcar=[...all].some(x=>!x.checked);all.forEach(x=>{x.checked=marcar;x.parentElement.classList.toggle("on",marcar)});temaRes()};
  temaRes();
  $("#voltar").onclick=()=>history.length>1?history.back():go("#");
  if(!nova)$("#excluir").onclick=async()=>{
    if(!await confirmar("Excluir a inspeção nº "+num(i)+"?","Ela ainda não foi finalizada. As respostas e <b>todas as fotos</b> dela serão apagadas deste aparelho. Isso não pode ser desfeito.","Excluir tudo","Manter",true))return;
    if(!await confirmar("Tem certeza?","Última confirmação: apagar a inspeção "+num(i)+" e as fotos.","Sim, excluir","Não",true))return;
    for(const f of fotos)await delFoto(f.id);await tx("insp","readwrite",s=>req(s.delete(i.id)));cur=null;toast("Inspeção excluída");go("#")};
  $("#ok").onclick=async()=>{
    const d={unidade:$("#fUni").value,restaurante:$("#fRest").value==="__outro"?$("#fRestO").value.trim():$("#fRest").value,fornecedor:$("#fForn").value.trim(),
      data:brIso($("#fData").value),hora:/^([01]\d|2[0-3]):[0-5]\d$/.test($("#fHora").value)?$("#fHora").value:"",avaliador:$("#fAval").value.trim(),obsGerais:$("#fObs").value.trim(),temas:[...document.querySelectorAll(".tema input:checked")].map(x=>x.value)};
    const falta=[];document.querySelectorAll(".fld").forEach(f=>f.classList.remove("err"));
    const marca=(k,t)=>{falta.push(t);const f=document.querySelector(`[data-k="${k}"]`);if(f)f.classList.add("err")};
    if(!d.unidade)marca("unidade","Unidade");if(!d.restaurante)marca($("#fRest").value==="__outro"?"restaurante2":"restaurante","Restaurante");if(!d.fornecedor)marca("fornecedor","Fornecedor");
    if(!d.data)marca("data","Data (dd/mm/aaaa)");if(!d.hora)marca("hora","Horário (hh:mm)");if(!d.avaliador)marca("avaliador","Responsável pela avaliação");if(!d.temas.length)marca("temas","Temas desta inspeção");
    if(falta.length){alerta("Preencha: "+falta.join(", ")+".");return}
    if(!cfg().nome){setCfg({...cfg(),nome:d.avaliador})}
    if(nova){const id=await proximoNumero();cur={id,...d,status:"rascunho",resp:{},criadaEm:Date.now(),historico:[]};fotos=[];limparUrls();log("Inspeção criada",`Nº ${pad(id,6)}`);await putInsp(cur);location.replace("#i/"+id)}
    else{const fora=Object.keys(cur.resp).filter(n=>cur.resp[n].r&&ITEM.get(n)&&!d.temas.map(blocoNome).includes(ITEM.get(n).bloco)).length+fotos.filter(f=>!d.temas.map(blocoNome).includes((ITEM.get(f.item)||{}).bloco)).length;
      if(fora&&!await confirmar("Tirar temas já respondidos?",`Há respostas ou fotos em temas que você desmarcou. Elas ficam guardadas, mas não entram no relatório (a não ser que você marque o tema de novo).`,"Continuar","Voltar"))return;
      const mud=Object.keys(d).filter(k=>k==="temas"?JSON.stringify(temasDe(i))!==JSON.stringify(temasDe(d)):(i[k]||"")!==d[k]);if(mud.length){Object.assign(cur,d);log("Identificação alterada",mud.join(", "));salvar(true)}go("#i/"+i.id)}
  };
}

/* ---------- Checklist ---------- */
function telaChecklist(){
  const i=cur;
  $("#app").innerHTML=`<div class="sticky"><div class="prog"><span><b>Nº ${num(i)}</b> · ${esc(i.restaurante)} <button class="linkbtn small" id="edDados">editar</button></span><span id="pTxt"></span></div><div class="bar"><i id="pBar"></i></div>
    <div style="margin-top:8px"><input type="search" id="bus" placeholder="Buscar item ou código (ex.: 6.4, ralo)" value="${esc(busca)}"></div>
    <div class="chips" style="margin-top:6px" id="fil">${[["todos","Todos"],["pend","Pendentes"],["NC","Não conformes"],["foto","Com foto"]].map(([k,t])=>`<button class="chip ${filtro===k?"on":""}" data-f="${k}">${t}</button>`).join("")}</div></div>
    <div id="lista"></div>
    <div class="bottom"><div class="in"><button class="btn" id="hist" style="flex:.45">Histórico</button><button class="btn pri big" id="rev">Revisar e finalizar</button></div></div>`;
  $("#edDados").onclick=()=>go(`#i/${i.id}/dados`);
  $("#rev").onclick=()=>go(`#i/${i.id}/revisar`);
  $("#hist").onclick=()=>go(`#i/${i.id}/hist`);
  $("#bus").oninput=e=>{busca=e.target.value;desenharLista()};
  $("#fil").onclick=e=>{const b=e.target.closest("[data-f]");if(!b)return;filtro=b.dataset.f;$("#fil").querySelectorAll(".chip").forEach(x=>x.classList.toggle("on",x===b));desenharLista()};
  const L=$("#lista");
  L.addEventListener("click",cliqueLista);
  L.addEventListener("input",e=>{const t=e.target,n=t.closest(".item")?.dataset.n;if(!n)return;const r=cur.resp[n]||(cur.resp[n]={r:""});
    if(t.matches(".irreg")){r.irreg=t.value;t.classList.toggle("err",!t.value.trim());salvar()}
    if(t.matches(".obs")){r.obs=t.value;salvar()}});
  L.addEventListener("change",e=>{const t=e.target,n=t.closest(".item")?.dataset.n;if(!n)return;const r=cur.resp[n];
    if(t.matches(".irreg")&&t.value.trim())log("Irregularidade descrita",`Item ${n}`);
    if(t.matches(".sla")){r.sla=t.value;log("Critério SLA vinculado",`Item ${n}: ${t.value||"nenhum"}`);salvar()}});
  L.addEventListener("toggle",e=>{const d=e.target;if(d.matches&&d.matches("details.bloco")){if(d.open){abertos.add(d.dataset.b);if(!d.querySelector(".item"))d.querySelector(".its").innerHTML=itensDoBloco(d.dataset.b)}else abertos.delete(d.dataset.b)}},true);
  desenharLista();atualizarProg();
}
function passa(it){const r=cur.resp[it.n]||{};
  if(filtro==="pend"&&r.r)return false;if(filtro==="NC"&&r.r!=="NC")return false;if(filtro==="foto"&&!fotos.some(f=>f.item===it.n))return false;
  if(busca.trim()){const q=R.slug(busca);if(!R.slug(`${it.n} ${it.item} ${it.criterio}`).includes(q)&&!(it.n===busca.trim()))return false}return true}
function itensDoBloco(b){return ITENS.filter(it=>it.bloco===blocoNome(b)&&passa(it)).map(htmlItem).join("")+(cur.status!=="finalizada"&&filtro!=="NC"&&filtro!=="foto"?`<button class="btn small" data-a="todosC" data-b="${esc(b)}" style="min-height:44px;margin-bottom:6px">Marcar os pendentes deste bloco como Conforme</button>`:"")}
function desenharLista(){
  const filtrando=filtro!=="todos"||busca.trim();
  $("#lista").innerHTML=temasDe(cur).map(b=>{const its=ITENS.filter(it=>it.bloco===blocoNome(b));const vis=its.filter(passa);if(!vis.length)return "";
    const st=contaBloco(its);const aberto=filtrando||abertos.has(b);
    return `<details class="bloco" data-b="${esc(b)}" ${aberto?"open":""}><summary><span>${esc(b)}</span><small data-sb="${esc(b)}">${resumoBloco(st,its.length)}</small></summary><div class="its">${aberto?itensDoBloco(b):""}</div></details>`}).join("")||`<div class="empty">Nenhum item encontrado.</div>`;
}
function contaBloco(its){const s={aval:0,NC:0};for(const it of its){const r=(cur.resp[it.n]||{}).r;if(r)s.aval++;if(r==="NC")s.NC++}return s}
const resumoBloco=(st,t)=>`${st.aval}/${t}${st.NC?` · <span class="bad">${st.NC} NC</span>`:""}${st.aval===t?" ✓":""}`;
function htmlItem(it){
  const r=cur.resp[it.n]||{},res=r.r||"",ro=cur.status==="finalizada";const fs=nomesProvisorios(it.n);
  const crit={Alta:"alta","Média":"media",Baixa:"baixa"}[it.criticidade]||"";
  const op=(k,t)=>`<button class="opt ${k||"NAV"} ${res===k?"on":""}" data-a="res" data-r="${k}" ${ro?"disabled":""}>${t}</button>`;
  const slaSel=`<select class="sla" ${ro?"disabled":""}><option value="">Critério de SLA (opcional)…</option>${SLA.grupos.map(g=>`<optgroup label="${esc(g.nome)}">${g.criterios.map(c=>`<option value="${c.id}" ${r.sla===c.id?"selected":""}>${esc(c.nome.slice(0,90))}</option>`).join("")}</optgroup>`).join("")}</select>`;
  const thumbs=fs.length?`<div class="fotos">${fs.map((f,k)=>`<button class="th" data-a="ver" data-id="${f.id}"><img src="${url(f)}" alt="Foto ${k+1}" loading="lazy"><span>FOTO ${pad(k+1,2)}${f.legenda?" ✎":""}</span></button>`).join("")}</div>`:"";
  const cam=ro?"":`<div class="camrow"><button class="btn ${res==="NC"?"pri":""}" data-a="cam" style="min-height:48px">📷 Fotografar</button><button class="btn" data-a="gal" style="min-height:48px">🖼 Galeria</button></div>`;
  return `<div class="item r-${res||"NAV"}" data-n="${esc(it.n)}" id="it-${esc(it.n)}">
    <div class="l1" style="display:flex;justify-content:space-between;gap:8px"><span class="cod">${esc(it.n)}</span><span><span class="tag ${crit}">${esc(it.criticidade)}</span> <span class="tag">${esc(it.responsavel||"")}</span></span></div>
    <div class="tx">${esc(it.item)}</div>${it.criterio&&it.criterio!=="—"?`<div class="crit">${esc(it.criterio)}</div>`:""}
    <div class="refs">RDC 216: ${esc(it.rdc||"—")} · CVS 3: ${esc(it.cvs||"—")}</div>
    <div class="opts">${op("C","CONFORME")}${op("NC","NÃO CONFORME")}${op("NA","NÃO APLICÁVEL")}${op("","NÃO AVALIADO")}</div>
    ${res==="NC"?`<div class="ncbox"><div class="lbl">Descreva a irregularidade *</div><textarea class="irreg ${(r.irreg||"").trim()?"":"err"}" ${ro?"disabled":""} maxlength="2000" placeholder="O que foi encontrado?">${esc(r.irreg||"")}</textarea>
      <div class="lbl">Fotos da irregularidade * ${fs.length?`(${fs.length})`:""}</div>${thumbs}${cam}<div class="lbl">Critério de SLA (quando aplicável)</div>${slaSel}</div>`
      :`${thumbs}${fs.length?cam:""}`}
    ${(r.obs||(res==="NC"&&!ro))?`<div class="lbl small muted" style="margin:8px 0 6px">Observação</div><textarea class="obs" ${ro?"disabled":""} maxlength="2000" placeholder="Opcional">${esc(r.obs||"")}</textarea>`:(ro?"":`<button class="addobs" data-a="obs">＋ Observação${fs.length?"":" ou foto"}</button>`)}
    ${r.em?`<div class="when">Avaliado em ${dh(r.em)}</div>`:""}</div>`;
}
function atualizarItem(n){const el=document.getElementById("it-"+n);if(el){el.outerHTML=htmlItem(ITEM.get(n))}
  const it=ITEM.get(n);if(it){const b=BLOCOS.find(x=>blocoNome(x)===it.bloco);const s=document.querySelector(`[data-sb="${CSS.escape(b)}"]`);if(s){const its=ITENS.filter(x=>x.bloco===it.bloco);s.innerHTML=resumoBloco(contaBloco(its),its.length)}}}
function atualizarProg(){const st=estat(cur);const t=$("#pTxt");if(!t)return;t.innerHTML=`${st.aval}/${st.total} · <span class="${st.NC?"bad":""}">${st.NC} NC</span> · ${fotos.length} 📷`;$("#pBar").style.width=Math.round(st.aval/st.total*100)+"%"}
async function cliqueLista(e){
  const b=e.target.closest("[data-a]");if(!b)return;const a=b.dataset.a;
  if(a==="todosC"){const bl=b.dataset.b;const its=ITENS.filter(it=>it.bloco===blocoNome(bl)&&!(cur.resp[it.n]||{}).r);if(!its.length){toast("Não há pendentes neste bloco");return}
    if(!await confirmar(`Marcar ${its.length} itens como Conforme?`,`Só os itens <b>ainda não avaliados</b> do bloco “${esc(bl)}”. Você pode mudar qualquer um depois.`,"Marcar como Conforme"))return;
    const ts=Date.now();for(const it of its)cur.resp[it.n]={...(cur.resp[it.n]||{}),r:"C",em:ts};log("Bloco marcado como Conforme",`${bl}: ${its.length} itens`);salvar(true);
    const d=b.closest("details");d.querySelector(".its").innerHTML=itensDoBloco(bl);const s=d.querySelector("[data-sb]");const all=ITENS.filter(x=>x.bloco===blocoNome(bl));s.innerHTML=resumoBloco(contaBloco(all),all.length);atualizarProg();return}
  const n=b.closest(".item")?.dataset.n;if(!n)return;
  if(a==="res"){const novo=b.dataset.r,r=cur.resp[n]||(cur.resp[n]={r:""}),ant=r.r||"";if(novo===ant)return;
    if(ant==="NC"&&(r.irreg||"").trim()&&!await confirmar("Tirar a não conformidade?","A descrição da irregularidade fica guardada caso você volte para Não conforme. As fotos continuam no item.","Mudar","Cancelar"))return;
    r.r=novo;r.em=novo?Date.now():null;if(novo==="NC"&&!r.situacao)r.situacao="Aberta";log("Resultado alterado",`Item ${n}: ${RES_TXT[ant]} → ${RES_TXT[novo]}`);salvar(true);
    if(novo==="NC"&&!nomesProvisorios(n).length){abrirCamera(n)}
    atualizarItem(n);atualizarProg();
    if(novo==="NC"){const ta=document.querySelector(`#it-${CSS.escape(n)} .irreg`);if(ta&&!nomesProvisorios(n).length)setTimeout(()=>ta.scrollIntoView({block:"center",behavior:"smooth"}),50)}
    return}
  if(a==="cam")return abrirCamera(n);
  if(a==="gal")return abrirGaleria(n);
  if(a==="ver")return verFoto(b.dataset.id);
  if(a==="obs"){const r=cur.resp[n]||(cur.resp[n]={r:""});r.obs=r.obs||"";const el=document.getElementById("it-"+n);
    b.outerHTML=`<div class="lbl small muted" style="margin:8px 0 6px">Observação</div><textarea class="obs" maxlength="2000" placeholder="Opcional"></textarea>${nomesProvisorios(n).length?"":`<div class="camrow"><button class="btn" data-a="cam" style="min-height:48px">📷 Fotografar</button><button class="btn" data-a="gal" style="min-height:48px">🖼 Galeria</button></div>`}`;
    el.querySelector(".obs").focus()}
}

/* ---------- Revisão ---------- */
function pendencias(){
  const ncs=itensDe(cur).filter(it=>(cur.resp[it.n]||{}).r==="NC");
  const semDesc=ncs.filter(it=>!(cur.resp[it.n].irreg||"").trim()),semFoto=ncs.filter(it=>!fotos.some(f=>f.item===it.n));
  const naoAval=itensDe(cur).filter(it=>!(cur.resp[it.n]||{}).r);
  const cab=["unidade","restaurante","fornecedor","data","hora","avaliador"].filter(k=>!cur[k]);
  return {ncs,semDesc,semFoto,naoAval,cab,bloqueia:semDesc.length+cab.length>0};
}
function telaRevisar(){
  const p=pendencias(),st=estat(cur);
  const lst=(arr)=>arr.slice(0,12).map(it=>`<button class="linkbtn small" data-n="${esc(it.n)}">${esc(it.n)}</button>`).join(", ")+(arr.length>12?` e mais ${arr.length-12}`:"");
  $("#app").innerHTML=`<h1>Revisar · Nº ${num(cur)}</h1><p class="muted small">${esc(cur.restaurante)} · ${esc(cur.unidade)} · ${esc(cur.fornecedor)} · ${isoBr(cur.data)} ${esc(cur.hora)}</p>
   <div class="kpis"><div class="kpi ok"><b>${st.C}</b><span>Conformes</span></div><div class="kpi nc"><b>${st.NC}</b><span>Não conformes</span></div><div class="kpi"><b>${fotos.length}</b><span>Fotos</span></div></div>
   <div class="kpis"><div class="kpi"><b>${st.NA}</b><span>Não aplicáveis</span></div><div class="kpi"><b>${p.naoAval.length}</b><span>Não avaliados</span></div><div class="kpi"><b>${st.pct==null?"–":Math.round(st.pct*100)+"%"}</b><span>Conformidade</span></div></div>
   <div class="card">
    ${p.cab.length?`<div class="chk"><span class="ico bad">✕</span><div>Identificação incompleta. <button class="linkbtn" id="edD">Completar</button></div></div>`:`<div class="chk"><span class="ico good">✓</span><div>Identificação completa</div></div>`}
    ${p.semDesc.length?`<div class="chk"><span class="ico bad">✕</span><div><b>${p.semDesc.length} não conformidade(s) sem descrição:</b> ${lst(p.semDesc)}</div></div>`:p.ncs.length?`<div class="chk"><span class="ico good">✓</span><div>Todas as não conformidades estão descritas</div></div>`:""}
    ${p.semFoto.length?`<div class="chk"><span class="ico wrn">!</span><div><b>${p.semFoto.length} não conformidade(s) sem foto:</b> ${lst(p.semFoto)}. Dá para finalizar assim, mas o ideal é fotografar.</div></div>`:p.ncs.length?`<div class="chk"><span class="ico good">✓</span><div>Todas as não conformidades têm foto</div></div>`:""}
    ${p.naoAval.length?`<div class="chk"><span class="ico wrn">!</span><div><b>${p.naoAval.length} item(ns) não avaliado(s) nos temas escolhidos.</b> Vão para o relatório como NÃO AVALIADO. <button class="linkbtn" id="verPend">Ver pendentes</button></div></div>`:`<div class="chk"><span class="ico good">✓</span><div>Todos os ${st.total} itens dos temas escolhidos foram avaliados</div></div>`}
   </div>
   <p class="small muted">Depois de finalizada, a inspeção fica travada para edição (as fotos e respostas ficam preservadas como evidência). O app gera a planilha Excel e o arquivo ZIP automaticamente.</p>
   <div class="bottom"><div class="in"><button class="btn" id="volt" style="flex:.45">Voltar</button><button class="btn pri big" id="fin">Finalizar inspeção e gerar relatório</button></div></div>`;
  const ed=$("#edD");if(ed)ed.onclick=()=>go(`#i/${cur.id}/dados`);
  const vp=$("#verPend");if(vp)vp.onclick=()=>{filtro="pend";busca="";go(`#i/${cur.id}`)};
  $("#app").querySelectorAll("[data-n]").forEach(b=>b.onclick=()=>{filtro="todos";busca=b.dataset.n;go(`#i/${cur.id}`)});
  $("#volt").onclick=()=>go(`#i/${cur.id}`);
  $("#fin").onclick=async()=>{
    if(p.bloqueia){alerta((p.cab.length?"Complete a identificação da inspeção. ":"")+(p.semDesc.length?`Descreva a irregularidade dos itens não conformes: ${p.semDesc.map(it=>it.n).join(", ")}.`:""));return}
    if(p.semFoto.length&&!await confirmar("Finalizar com NC sem foto?",`Os itens ${p.semFoto.map(it=>esc(it.n)).join(", ")} estão como não conformes e não têm foto. Depois de finalizar não dá para incluir.`,"Finalizar mesmo assim","Voltar e fotografar"))return;
    if(!await confirmar("Finalizar a inspeção nº "+num(cur)+"?",`${st.NC} não conformidade(s), ${fotos.length} foto(s)${p.naoAval.length?`, ${p.naoAval.length} item(ns) não avaliado(s)`:""}. Depois de finalizar, não será possível editar.`,"Finalizar e gerar relatório","Ainda não"))return;
    await finalizar()};
}
async function finalizar(){
  const t=Date.now();
  for(const it of itensDe(cur)){const fs=nomesProvisorios(it.n);fs.forEach((f,k)=>{f.ord=k+1;f.k=KIDX.get(it.n);f.nome=R.nomes.foto(cur,f.k,f.ord);f.caminho=R.nomes.caminhoFoto(cur,f.k,f.ord)})}
  for(const f of fotos){f.sha=await R.sha256Hex(new Uint8Array(await f.blob.arrayBuffer()));await putFoto(f)}
  cur.status="finalizada";cur.finalizadaEm=t;
  cur.codigo=await R.sha256Hex(JSON.stringify({id:cur.id,unidade:cur.unidade,restaurante:cur.restaurante,fornecedor:cur.fornecedor,data:cur.data,hora:cur.hora,avaliador:cur.avaliador,tipo:cur.tipo,obs:cur.obsGerais,
    temas:temasDe(cur),resp:itensDe(cur).map(it=>{const r=cur.resp[it.n]||{};return [it.n,r.r||"",r.irreg||"",r.obs||"",r.sla||""]}),fotos:fotos.filter(f=>f.nome).map(f=>[f.nome,f.sha,f.legenda||""]).sort()}));
  log("Inspeção finalizada",`${estat(cur).NC} NC, ${fotos.length} fotos`);await putInsp(cur);
  go(`#i/${cur.id}`);
}

/* ---------- Relatório: Excel + ZIP ---------- */
async function gerarZip(){
  const geradoEm=new Date(),pasta=R.nomes.pasta(cur),zipNome=R.nomes.zip(cur);
  const fs=fotos.filter(f=>f.nome).sort((a,b)=>a.k-b.k||a.ord-b.ord);
  const xlsx=R.montarXlsx({insp:cur,itens:itensDe(cur),blocos:temasDe(cur),fotos:fs,sla:SLA,notifs:[],geradoEm,zipNome,codigo:cur.codigo});
  const arquivos=[{name:`${pasta}/${R.nomes.xlsx(cur)}`,data:xlsx}];
  for(const f of fs)arquivos.push({name:`${pasta}/${f.caminho}`,data:new Uint8Array(await f.blob.arrayBuffer())});
  const bytes=R.zip(arquivos);
  const ver=R.verificarZip(bytes,arquivos.map(a=>({nome:a.name,tamanho:a.data.length})));
  if(!ver.ok)throw new Error("O ZIP não passou na verificação ("+ver.erro+"). Tente gerar de novo.");
  // confere também se cada foto do .zip é a mesma da finalização
  for(const f of fs){const sha=await R.sha256Hex(new Uint8Array(await f.blob.arrayBuffer()));if(sha!==f.sha)throw new Error("A foto "+f.nome+" mudou depois da finalização.")}
  cur.relatorio={geradoEm:+geradoEm,zipNome,tamanho:bytes.length,arquivos:ver.arquivos,verificado:true};
  log("Relatório gerado",`${zipNome} · ${arquivos.length} arquivos · verificado`);await putInsp(cur);
  ultimoZip={bytes,nome:zipNome,file:new File([bytes],zipNome,{type:"application/zip"})};return ultimoZip;
}
const kb=n=>n>1048576?(n/1048576).toFixed(1).replace(".",",")+" MB":Math.round(n/1024)+" KB";
function textoEnvio(){const st=estat(cur);
  return `Check Smart · Inspeção ${num(cur)} · ${cur.restaurante} (${cur.unidade})\n\nFornecedor: ${cur.fornecedor}\nData: ${isoBr(cur.data)} ${cur.hora}\nAvaliador: ${cur.avaliador}${cur.tipo?`\nTipo: ${cur.tipo}`:""}\nConformidade: ${st.pct==null?"-":Math.round(st.pct*100)+"%"} · ${st.NC} não conformidade(s) · ${fotos.length} foto(s)\n\nArquivo anexo: ${R.nomes.zip(cur)} (planilha Excel + fotos organizadas por item).`}
function baixar(z){const u=URL.createObjectURL(z.file);const a=document.createElement("a");a.href=u;a.download=z.nome;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}
async function enviar(via){
  if(!ultimoZip)return;const z=ultimoZip,nomeVia={wa:"WhatsApp",mail:"e-mail"}[via];
  let usado="";
  if(navigator.canShare&&navigator.canShare({files:[z.file]})){
    try{await navigator.share({files:[z.file],title:`Inspeção ${num(cur)}`,text:textoEnvio()});usado="share"}
    catch(e){if(e.name==="AbortError"){toast("Envio cancelado. Nada foi enviado.");log("Envio cancelado",nomeVia);salvar(true);return}usado=""}
  }
  if(!usado){baixar(z);const txt=textoEnvio()+"\n\n(anexe o arquivo baixado)";
    if(via==="wa")window.open("https://wa.me/?text="+encodeURIComponent(txt),"_blank");
    else{const c=cfg();location.href=`mailto:${encodeURIComponent(c.email||"")}?subject=${encodeURIComponent(txt.split("\n")[0])}&body=${encodeURIComponent(txt.split("\n").slice(2).join("\n"))}`}
    usado="download"}
  const v=await modal(`<h3>O envio por ${nomeVia} foi concluído?</h3><p class="muted">${usado==="download"?"O ZIP foi baixado. Anexe o arquivo na conversa ou no e-mail e envie.":"Confirme só se a mensagem com o ZIP foi enviada."}</p><div class="acts"><button class="btn pri" data-v="sim">Sim, foi enviado</button><button class="btn" data-v="nao">Não foi enviado</button></div>`);
  (cur.envios=cur.envios||[]).push({em:Date.now(),via:nomeVia,confirmado:v==="sim",arquivo:z.nome});
  log(v==="sim"?"Envio confirmado":"Envio não concluído",`${nomeVia} · ${z.nome}`);await putInsp(cur);
  toast(v==="sim"?"Envio registrado ✓":"Registrado como não enviado");telaFinalizada(true);
}
async function telaFinalizada(semGerar){
  const st=estat(cur),env=(cur.envios||[]).filter(e=>e.confirmado);
  $("#app").innerHTML=`<h1>Inspeção nº ${num(cur)}</h1><p class="muted small">${esc(cur.restaurante)} · ${esc(cur.unidade)} · ${esc(cur.fornecedor)} · ${isoBr(cur.data)} ${esc(cur.hora)} · ${esc(cur.avaliador)}</p>
   <div class="card"><div class="l1" style="display:flex;justify-content:space-between;align-items:center"><b>Relatório</b><span class="tag ok">Finalizada ${dh(cur.finalizadaEm)}</span></div>
    <div id="zipSt" class="small muted" style="margin-top:6px">Preparando a planilha e o ZIP…</div>
    <div class="share"><button class="btn wa" id="sWa" disabled>Compartilhar por WhatsApp</button><button class="btn pri" id="sMail" disabled>Compartilhar por e-mail</button><button class="btn" id="sDown" disabled>Baixar arquivo ZIP</button></div>
    ${env.length?`<p class="small good" style="margin:10px 0 0">✓ Enviado: ${env.map(e=>`${esc(e.via)} em ${dh(e.em)}`).join("; ")}</p>`:`<p class="small wrn" style="margin:10px 0 0">Ainda sem envio confirmado.</p>`}
   </div>
   <div class="kpis"><div class="kpi ok"><b>${st.C}</b><span>Conformes</span></div><div class="kpi nc"><b>${st.NC}</b><span>Não conformes</span></div><div class="kpi"><b>${st.pct==null?"–":Math.round(st.pct*100)+"%"}</b><span>Conformidade</span></div></div>
   <h2>Não conformidades</h2><div id="ncs"></div>
   <div class="row" style="margin-top:12px"><button class="btn" id="verTodos">Ver checklist completo</button><button class="btn" id="hist">Histórico</button></div>
   <p class="small muted">Código de verificação: <span style="word-break:break-all">${esc(cur.codigo||"")}</span></p>`;
  const ncs=itensDe(cur).filter(it=>(cur.resp[it.n]||{}).r==="NC");
  $("#ncs").innerHTML=ncs.length?ncs.map(htmlItem).join(""):`<div class="empty">Nenhuma não conformidade.</div>`;
  $("#ncs").onclick=e=>{const b=e.target.closest("[data-a=ver]");if(b)verFoto(b.dataset.id)};
  $("#verTodos").onclick=()=>{filtro="todos";busca="";telaChecklistLeitura()};
  $("#hist").onclick=()=>go(`#i/${cur.id}/hist`);
  const pronto=z=>{$("#zipSt").innerHTML=`<b>${esc(z.nome)}</b> · ${kb(z.bytes.length)} · ${fotos.length} foto(s) + planilha · <span class="good">ZIP verificado ✓</span> <button class="linkbtn small" id="regen">Gerar novamente</button>`;
    ["#sWa","#sMail","#sDown"].forEach(s=>$(s).disabled=false);
    $("#regen").onclick=async()=>{$("#zipSt").textContent="Gerando de novo…";try{pronto(await gerarZip());toast("ZIP gerado de novo")}catch(e){$("#zipSt").innerHTML=`<span class="bad">${esc(e.message)}</span>`}}};
  $("#sWa").onclick=()=>enviar("wa");$("#sMail").onclick=()=>enviar("mail");
  $("#sDown").onclick=async()=>{baixar(ultimoZip);log("ZIP baixado",ultimoZip.nome);await putInsp(cur);toast("ZIP baixado")};
  try{pronto(semGerar&&ultimoZip?ultimoZip:await gerarZip())}catch(e){$("#zipSt").innerHTML=`<span class="bad">${esc(e.message)}</span> <button class="linkbtn" id="tent">Tentar de novo</button>`;$("#tent").onclick=()=>telaFinalizada()}
}
function telaChecklistLeitura(){telaChecklist();$("#rev").textContent="Voltar ao relatório";$("#rev").onclick=()=>telaFinalizada(true)}

/* ---------- Histórico de alterações ---------- */
function telaHistorico(){
  const h=(cur.historico||[]).slice().reverse();
  $("#app").innerHTML=`<h1>Histórico · Nº ${num(cur)}</h1><p class="muted small">Tudo o que foi feito nesta inspeção, com data e hora.</p>
   <div class="card hist">${h.map(e=>`<div><b>${esc(e.ev)}</b> <span class="muted">· ${dh(e.em)}</span>${e.det?`<br><span class="muted">${esc(e.det)}</span>`:""}</div>`).join("")||"Sem registros."}</div>
   <div class="bottom"><div class="in"><button class="btn pri big" id="volt">Voltar</button></div></div>`;
  $("#volt").onclick=()=>go(`#i/${cur.id}`);
}

/* ---------- Meus dados ---------- */
async function config(){
  const c=cfg();let uso="";try{const e=await navigator.storage.estimate();const p=navigator.storage.persisted?await navigator.storage.persisted():false;uso=`Espaço usado neste aparelho: ${kb(e.usage||0)}${p?" · armazenamento protegido ✓":""}`}catch(e){}
  const v=await modal(`<h3>Meus dados</h3><p class="small muted">Ficam só neste aparelho.</p>
    <label class="fld"><span>Seu nome (responsável pela avaliação)</span><input type="text" id="cNome" value="${esc(c.nome||"")}" maxlength="80"></label>
    <label class="fld"><span>E-mail que recebe os relatórios (opcional)</span><input type="email" id="cMail" value="${esc(c.email||"")}" maxlength="120" placeholder="nome@usiminas.com"></label>
    <p class="small muted">${esc(uso)}<br>As inspeções e fotos ficam guardadas neste aparelho até você excluir. Envie o ZIP de cada inspeção para manter uma cópia fora do aparelho.</p>
    <div class="acts"><button class="btn pri" data-v="ok">Salvar</button><button class="btn" data-v="x">Fechar</button></div>`,
    (v,s)=>{if(v==="ok")setCfg({...c,nome:s.querySelector("#cNome").value.trim(),email:s.querySelector("#cMail").value.trim()})});
  if(v==="ok"){toast("Dados salvos");if(!cur)telaInicio()}
}

/* ---------- Início ---------- */
if("serviceWorker" in navigator&&location.protocol==="https:")navigator.serviceWorker.register("sw.js").catch(()=>{});
rota();
