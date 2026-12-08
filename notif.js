/* Check Smart: notificações contratuais (uma por ocorrência, ligada a um critério da planilha de SLA).
   Independente do checklist. O checklist entra no SLA só pelo critério "Check lists de qualidade". */
"use strict";
(function(){
const EDITAVEL=()=>true;
const CRITS=[];for(const g of SLA.grupos)for(const c of g.criterios)if(!/^Check lists de qualidade/i.test(c.nome))CRITS.push({...c,grupo:g.nome,peso:g.peso});
const CRIT=new Map(CRITS.map(c=>[c.id,c]));
const numN=n=>"NOT-"+pad(n.id,6);
const mesTxt=ym=>{if(!ym)return "";const [y,m]=ym.split("-");return ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"][+m-1]+"/"+y};
const compet=iso=>iso?iso.slice(0,7):"";
const mesSeg=ym=>{if(!ym)return "";const [y,m]=ym.split("-").map(Number);const d=new Date(y,m,1);return `${d.getFullYear()}-${pad(d.getMonth()+1,2)}`};
const getN=id=>tx("notif","readonly",s=>req(s.get(id)));
const allN=()=>tx("notif","readonly",s=>req(s.getAll()));
const putN=n=>tx("notif","readwrite",s=>req(s.put(n)));
const chave=id=>"N"+id;
let n=null,nf=[],nUrls=new Map(),zipN=null,filtroN="abertas",buscaN="";
const urlN=f=>{if(!nUrls.has(f.id))nUrls.set(f.id,URL.createObjectURL(f.blob));return nUrls.get(f.id)};
const limpar=()=>{for(const u of nUrls.values())URL.revokeObjectURL(u);nUrls.clear()};
const logN=(ev,det)=>{(n.historico=n.historico||[]).push({em:Date.now(),ev,det:det||""})};
const fotosOrd=()=>nf.slice().sort((a,b)=>a.em-b.em);
const nomeFoto=k=>`NOTIFICACAO_${pad(n.id,6)}_FOTO_${pad(k,2)}.jpg`;

/* entradas de foto próprias */
const mk=(cap,mult)=>{const i=document.createElement("input");i.type="file";i.accept="image/*";if(cap)i.setAttribute("capture","environment");if(mult)i.multiple=true;i.hidden=true;document.body.appendChild(i);return i};
const inCam=mk(true,false),inGal=mk(false,true);
async function receber(files){
  if(!n||!files.length)return;let ok=0;
  for(const f of files){try{const p=await processar(f);const reg={id:crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random(),insp:chave(n.id),item:"N",blob:p.blob,w:p.w,h:p.h,size:p.blob.size,legenda:"",em:Date.now()};
    await putFoto(reg);nf.push(reg);ok++}catch(e){alerta("Uma foto não pôde ser salva: "+e.message)}}
  if(ok){logN("Foto adicionada",ok+" foto(s)");await putN(n);toast(ok>1?ok+" fotos salvas":"Foto salva")}
  desenharFotos();
}
inCam.onchange=e=>receber([...e.target.files]);inGal.onchange=e=>receber([...e.target.files]);

/* ---------- Lista ---------- */
async function lista(){
  const l=(await allN()).sort((a,b)=>b.id-a.id);const app=$("#app");
  const cont=s=>l.filter(x=>x.status===s).length;
  app.innerHTML=`${abasInicio("n")}<p class="muted small">Uma notificação por ocorrência, ligada a um critério da planilha de SLA. Ex.: paralisação do fornecimento, alimento vencido, corpo estranho.</p>
   <div class="kpis"><div class="kpi"><b>${l.length}</b><span>notificações</span></div><div class="kpi"><b>${l.filter(x=>x.competencia===hoje().slice(0,7)).length}</b><span>neste mês</span></div><div class="kpi"><b>${new Set(l.map(x=>x.restaurante)).size}</b><span>restaurantes</span></div></div>
   <div style="margin:14px 0"><input type="search" id="bN" placeholder="Buscar por nº, restaurante, fornecedor, critério…" value="${esc(buscaN)}"></div>
   <div id="lstN"></div>
   <div class="bottom"><div class="in"><button class="btn pri big" id="novaN">＋ Nova notificação</button></div></div>`;
  const des=()=>{const q=buscaN.trim()?R.slug(buscaN):"";
    const v=l.filter(x=>(!q||R.slug([numN(x),x.restaurante,x.unidade,x.fornecedor,(CRIT.get(x.sla)||{}).nome,x.descricao].join(" ")).includes(q)));
    $("#lstN").innerHTML=v.length?v.map(x=>{const c=CRIT.get(x.sla)||{};return `<button class="card insp" data-id="${x.id}"><div class="l1"><span class="num">${numN(x)} · ${isoBr(x.data)} ${esc(x.hora||"")}</span><span class="st st-Registrada">Registrada</span></div>
      <div class="nm">${esc(x.restaurante)}</div><div class="small muted">${esc(x.unidade)} · ${esc(x.fornecedor)}</div>
      <div class="small" style="margin-top:6px"><b>${esc(c.nome||"")}</b></div><div class="small muted">${esc((x.descricao||"").slice(0,120))}</div>
      <div class="small muted" style="margin-top:4px">Competência ${mesTxt(x.competencia)} · aplicação ${mesTxt(x.aplicacao)}</div></button>`}).join(""):`<div class="empty">${l.length?"Nada encontrado.":"Nenhuma notificação ainda.<br>Toque em <b>＋ Nova notificação</b> quando encontrar uma ocorrência."}</div>`};
  des();
  $("#bN").oninput=e=>{buscaN=e.target.value;des()};
  $("#lstN").onclick=e=>{const b=e.target.closest("[data-id]");if(b)go("#n/"+b.dataset.id)};
  $("#novaN").onclick=()=>go("#n/nova");
}

/* ---------- Formulário ---------- */
async function form(x){
  const nova=!x,c=cfg();const todas=await allN(),insps=await allInsp();
  const forns=[...new Set([...todas,...insps].map(i=>i.fornecedor).filter(Boolean))].sort();
  const v=x||{unidade:"",restaurante:"",fornecedor:"",data:hoje(),hora:agoraHora(),sla:"",descricao:"",responsavel:c.nome||""};
  const unidades=Object.keys(B.restaurantes);
  const restOpts=u=>{const l=B.restaurantes[u]||[];return `<option value="">Selecione…</option>${l.map(r=>`<option ${v.restaurante===r?"selected":""}>${esc(r)}</option>`).join("")}<option value="__outro" ${v.restaurante&&u&&!l.includes(v.restaurante)?"selected":""}>Outro (digitar)</option>`};
  const outro=v.restaurante&&!(B.restaurantes[v.unidade]||[]).includes(v.restaurante);
  let grp="";
  const crits=SLA.grupos.map(g=>{const cs=CRITS.filter(c=>c.grupo===g.nome);if(!cs.length)return "";
    return `<div class="grp">${esc(g.nome)} · peso ${Math.round(g.peso*100)}%</div>`+cs.map(c=>`<button type="button" class="crit-opt ${v.sla===c.id?"on":""}" data-c="${c.id}"><b>${esc(c.nome)}</b><small>${esc(c.descricao.slice(0,180))}${c.descricao.length>180?"…":""}</small></button>`).join("")}).join("");
  $("#app").innerHTML=`<h1>${nova?"Nova notificação":"Editar "+numN(x)}</h1><p class="muted small">${nova?"O número é criado automaticamente. Depois de salvar você tira as fotos.":""}</p>
   <div class="card">
    <label class="fld" data-k="unidade"><span>Unidade <em>*</em></span><select id="nUni"><option value="">Selecione…</option>${unidades.map(u=>`<option ${v.unidade===u?"selected":""}>${esc(u)}</option>`).join("")}</select></label>
    <label class="fld" data-k="restaurante"><span>Restaurante <em>*</em></span><select id="nRest">${restOpts(v.unidade)}</select></label>
    <label class="fld ${outro?"":"hide"}" id="nwO" data-k="restaurante2"><span>Nome do restaurante <em>*</em></span><input type="text" id="nRestO" value="${outro?esc(v.restaurante):""}" maxlength="60"></label>
    <label class="fld" data-k="fornecedor"><span>Fornecedor <em>*</em></span><input type="text" id="nForn" list="dlFornN" value="${esc(v.fornecedor)}" maxlength="80" autocomplete="off"><datalist id="dlFornN">${forns.map(f=>`<option value="${esc(f)}">`).join("")}</datalist></label>
    <div class="row"><label class="fld" data-k="data"><span>Data da ocorrência <em>*</em></span><input type="text" id="nData" inputmode="numeric" placeholder="dd/mm/aaaa" maxlength="10" value="${isoBr(v.data)}"></label>
    <label class="fld" data-k="hora"><span>Horário <em>*</em></span><input type="text" id="nHora" inputmode="numeric" placeholder="hh:mm" maxlength="5" value="${esc(v.hora)}"></label></div>
    <div class="fld" data-k="sla"><span>Critério contratual de SLA <em>*</em></span><div id="crits">${crits}</div></div>
    <label class="fld" data-k="descricao"><span>Descrição da irregularidade <em>*</em></span><textarea id="nDesc" maxlength="3000" placeholder="O que aconteceu? Ex.: falta de proteína no balcão das 11h40 às 11h55, fila parada.">${esc(v.descricao)}</textarea></label>
    <label class="fld" data-k="responsavel"><span>Responsável pelo registro <em>*</em></span><input type="text" id="nResp" value="${esc(v.responsavel)}" maxlength="80"></label>
   </div>
   <div class="row" style="margin:14px 0 30px"><button class="btn" id="nVolt" style="flex:.5">Voltar</button><button class="btn pri big" id="nOk">${nova?"Salvar e fotografar →":"Salvar"}</button></div>`;
  const mask=(el,f)=>el.addEventListener("input",()=>{const d=el.value.replace(/\D/g,"");el.value=f(d)});
  mask($("#nData"),d=>d.length>4?`${d.slice(0,2)}/${d.slice(2,4)}/${d.slice(4,8)}`:d.length>2?`${d.slice(0,2)}/${d.slice(2)}`:d);
  mask($("#nHora"),d=>d.length>2?`${d.slice(0,2)}:${d.slice(2,4)}`:d);
  $("#nUni").onchange=e=>{v.unidade=e.target.value;v.restaurante="";$("#nRest").innerHTML=restOpts(v.unidade);$("#nwO").classList.add("hide")};
  $("#nRest").onchange=e=>$("#nwO").classList.toggle("hide",e.target.value!=="__outro");
  let sla=v.sla;$("#crits").onclick=e=>{const b=e.target.closest("[data-c]");if(!b)return;sla=b.dataset.c;$("#crits").querySelectorAll(".crit-opt").forEach(x=>x.classList.toggle("on",x===b));document.querySelector("[data-k=sla]").classList.remove("err")};
  $("#nVolt").onclick=()=>history.length>1?history.back():go("#n");
  $("#nOk").onclick=async()=>{
    const d={unidade:$("#nUni").value,restaurante:$("#nRest").value==="__outro"?$("#nRestO").value.trim():$("#nRest").value,fornecedor:$("#nForn").value.trim(),data:brIso($("#nData").value),
      hora:/^([01]\d|2[0-3]):[0-5]\d$/.test($("#nHora").value)?$("#nHora").value:"",sla,descricao:$("#nDesc").value.trim(),responsavel:$("#nResp").value.trim()};
    const falta=[];document.querySelectorAll(".fld").forEach(f=>f.classList.remove("err"));
    const marca=(k,t)=>{falta.push(t);const f=document.querySelector(`[data-k="${k}"]`);if(f)f.classList.add("err")};
    if(!d.unidade)marca("unidade","Unidade");if(!d.restaurante)marca($("#nRest").value==="__outro"?"restaurante2":"restaurante","Restaurante");if(!d.fornecedor)marca("fornecedor","Fornecedor");
    if(!d.data)marca("data","Data (dd/mm/aaaa)");if(!d.hora)marca("hora","Horário (hh:mm)");if(!d.sla)marca("sla","Critério de SLA");if(!d.descricao)marca("descricao","Descrição");if(!d.responsavel)marca("responsavel","Responsável");
    if(falta.length){alerta("Preencha: "+falta.join(", ")+".");return}
    d.competencia=compet(d.data);d.aplicacao=mesSeg(d.competencia);
    if(!cfg().nome)setCfg({...cfg(),nome:d.responsavel});
    if(nova){const id=await proximoNumero("seqN");n={id,...d,numero:"NOT-"+pad(id,6),status:"Registrada",criadaEm:Date.now(),historico:[]};nf=[];logN("Notificação registrada",(CRIT.get(d.sla)||{}).nome);await putN(n);location.replace("#n/"+id)}
    else{const mud=Object.keys(d).filter(k=>(x[k]||"")!==d[k]);if(mud.length){Object.assign(n,d);logN("Dados alterados",mud.join(", "));await putN(n)}go("#n/"+x.id)}
  };
}

/* ---------- Detalhe ---------- */
function desenharFotos(){
  const el=$("#nFotos");if(!el)return;const ed=EDITAVEL(n.status);const fs=fotosOrd();
  el.innerHTML=`${fs.length?`<div class="fotos">${fs.map((f,k)=>`<button class="th" data-f="${f.id}"><img src="${urlN(f)}" alt=""><span>FOTO ${pad(k+1,2)}${f.legenda?" ✎":""}</span></button>`).join("")}</div>`:`<p class="small wrn">Nenhuma foto ainda.</p>`}
   ${ed?`<div class="camrow"><button class="btn pri" id="nCam" style="min-height:52px">📷 Fotografar</button><button class="btn" id="nGal" style="min-height:52px">🖼 Galeria</button></div>`:""}`;
  if(ed){$("#nCam").onclick=()=>{inCam.value="";inCam.click()};$("#nGal").onclick=()=>{inGal.value="";inGal.click()}}
  el.querySelectorAll("[data-f]").forEach(b=>b.onclick=()=>verFotoN(b.dataset.f));
  const k=$("#nFotoN");if(k)k.textContent=fs.length;
}
async function verFotoN(id){
  const f=nf.find(x=>x.id===id);if(!f)return;const ed=EDITAVEL(n.status);const k=fotosOrd().indexOf(f)+1;
  const v=await modal(`<div class="viewer"><h3>${numN(n)} · Foto ${pad(k,2)}</h3><img src="${urlN(f)}" alt=""><p class="small muted">${nomeFoto(k)} · ${dh(f.em)}</p>
    <label class="fld"><span>Legenda</span><input type="text" id="leg" value="${esc(f.legenda)}" ${ed?"":"disabled"} maxlength="200"></label></div>
    <div class="acts">${ed?`<button class="btn pri" data-v="salvar">Salvar legenda</button><button class="btn danger" data-v="excluir">Excluir foto</button>`:""}<button class="btn" data-v="fechar">Fechar</button></div>`,(vv,s)=>{if(vv==="salvar")f._leg=s.querySelector("#leg").value});
  if(!ed)return;
  if(v==="salvar"&&f._leg!=null){f.legenda=f._leg.trim();delete f._leg;await putFoto(f);logN("Legenda","Foto "+pad(k,2));await putN(n);desenharFotos()}
  if(v==="excluir"&&await confirmar("Excluir esta foto?","Isso não pode ser desfeito.","Excluir","Manter",true)){await delFoto(f.id);nf=nf.filter(x=>x.id!==f.id);logN("Foto excluída","Foto "+pad(k,2));await putN(n);desenharFotos()}
}
function detalhe(){
  const c=CRIT.get(n.sla)||{},ed=EDITAVEL(n.status);const env=(n.envios||[]).filter(e=>e.confirmado);
  $("#app").innerHTML=`<h1>${numN(n)}</h1><p><span class="st st-Registrada">Registrada</span></p>
   <div class="card"><dl class="kv"><dt>Ocorrência</dt><dd>${isoBr(n.data)} às ${esc(n.hora)}</dd><dt>Restaurante</dt><dd>${esc(n.restaurante)} · ${esc(n.unidade)}</dd><dt>Fornecedor</dt><dd>${esc(n.fornecedor)}</dd>
    <dt>Critério SLA</dt><dd>${esc(c.nome||"")}<br><span class="small muted">${esc(c.grupo||"")}</span></dd><dt>Irregularidade</dt><dd style="white-space:pre-wrap">${esc(n.descricao)}</dd>
    <dt>Responsável</dt><dd>${esc(n.responsavel)}</dd><dt>Competência</dt><dd>${mesTxt(n.competencia)} (faturamento base)</dd><dt>Aplicação</dt><dd>${mesTxt(n.aplicacao)}</dd></dl>
    ${ed?`<button class="linkbtn small" id="nEd" style="margin-top:10px">Editar dados</button>`:""}</div>
   <h2>Fotos (<span id="nFotoN">0</span>)</h2><div id="nFotos"></div>
   <h2>Enviar ao fornecedor</h2><div class="card"><div id="nZip" class="small muted">Toque em um botão para gerar o ZIP (planilha + fotos).</div>
    <div class="share"><button class="btn wa" id="nWa">Compartilhar por WhatsApp</button><button class="btn pri" id="nMail">Compartilhar por e-mail</button><button class="btn" id="nDown">Baixar arquivo ZIP</button></div>
    ${env.length?`<p class="small good" style="margin:10px 0 0">✓ Enviado: ${env.map(e=>`${esc(e.via)} em ${dh(e.em)}`).join("; ")}</p>`:`<p class="small wrn" style="margin:10px 0 0">Ainda sem envio confirmado.</p>`}</div>
   <div class="hist card"><b>Histórico</b>${(n.historico||[]).slice().reverse().map(e=>`<div>${esc(e.ev)} <span class="muted">· ${dh(e.em)}</span>${e.det?`<br><span class="muted">${esc(e.det)}</span>`:""}</div>`).join("")}</div>
   <div class="bottom"><div class="in"><button class="btn pri big" id="nVolt">Voltar às notificações</button></div></div>`;
  desenharFotos();
  const e=$("#nEd");if(e)e.onclick=()=>go(`#n/${n.id}/editar`);
  $("#nVolt").onclick=()=>go("#n");
  $("#nWa").onclick=()=>enviarN("WhatsApp");$("#nMail").onclick=()=>enviarN("e-mail");
  $("#nDown").onclick=async()=>{const z=await gerar();if(!z)return;baixar(z);logN("ZIP baixado",z.nome);await putN(n)};
}
async function gerar(){
  try{
    const geradoEm=new Date(),pasta=`NOTIFICACAO_${R.slug(n.restaurante)}_${pad(n.id,6)}`,zipNome=pasta+".zip";
    const fs=[];let k=0;for(const f of fotosOrd()){k++;const bytes=new Uint8Array(await f.blob.arrayBuffer());fs.push({nome:nomeFoto(k),caminho:"EVIDENCIAS_FOTOGRAFICAS/"+nomeFoto(k),legenda:f.legenda,em:f.em,size:bytes.length,sha:await R.sha256Hex(bytes),bytes})}
    const c=CRIT.get(n.sla)||{};
    const xlsx=R.montarXlsxNotif({n,crit:c,fotos:fs,geradoEm});
    const arqs=[{name:`${pasta}/NOTIFICACAO_${pad(n.id,6)}.xlsx`,data:xlsx},...fs.map(f=>({name:`${pasta}/${f.caminho}`,data:f.bytes}))];
    const bytes=R.zip(arqs);const ver=R.verificarZip(bytes,arqs.map(a=>({nome:a.name,tamanho:a.data.length})));if(!ver.ok)throw new Error(ver.erro);
    zipN={bytes,nome:zipNome,file:new File([bytes],zipNome,{type:"application/zip"})};
    $("#nZip").innerHTML=`<b>${esc(zipNome)}</b> · ${fs.length} foto(s) + planilha · <span class="good">ZIP verificado ✓</span>`;
    logN("ZIP gerado",zipNome);await putN(n);return zipN;
  }catch(e){alerta("Não foi possível gerar o ZIP: "+e.message);return null}
}
async function enviarN(via){
  const z=await gerar();if(!z)return;const c=CRIT.get(n.sla)||{};
  const txt=`Notificação ${numN(n)} · ${n.restaurante} (${n.unidade})\n\nFornecedor: ${n.fornecedor}\nOcorrência: ${isoBr(n.data)} às ${n.hora}\nCritério SLA: ${c.nome}\nIrregularidade: ${n.descricao}\nResponsável: ${n.responsavel}\n\nEvidências no arquivo anexo ${z.nome}.`;
  let usado="";
  if(navigator.canShare&&navigator.canShare({files:[z.file]})){try{await navigator.share({files:[z.file],title:numN(n),text:txt});usado="share"}catch(e){if(e.name==="AbortError"){toast("Envio cancelado. Nada foi enviado.");logN("Envio cancelado",via);await putN(n);return}}}
  if(!usado){baixar(z);if(via==="WhatsApp")window.open("https://wa.me/?text="+encodeURIComponent(txt+"\n\n(anexe o arquivo baixado)"),"_blank");else location.href=`mailto:${encodeURIComponent(cfg().email||"")}?subject=${encodeURIComponent("Notificação "+numN(n)+" · "+n.restaurante)}&body=${encodeURIComponent(txt)}`;usado="download"}
  const v=await modal(`<h3>O envio por ${via} foi concluído?</h3><p class="muted">${usado==="download"?"O ZIP foi baixado. Anexe e envie.":"Confirme só se a mensagem foi enviada."}</p><div class="acts"><button class="btn pri" data-v="sim">Sim, foi enviado</button><button class="btn" data-v="nao">Não foi enviado</button></div>`);
  (n.envios=n.envios||[]).push({em:Date.now(),via,confirmado:v==="sim",arquivo:z.nome});logN(v==="sim"?"Envio confirmado":"Envio não concluído",via+" · "+z.nome);await putN(n);detalhe();
}

async function rota(h){
  const m=h.match(/^n\/(\d+)(?:\/(\w+))?$/);
  if(h==="n/nova"){n=null;nf=[];limpar();return form(null)}
  if(m){const id=+m[1];if(!n||n.id!==id){const x=await getN(id);if(!x){go("#n");return}n=x;limpar();nf=await fotosDe(chave(id));zipN=null}
    if(m[2]==="editar"&&EDITAVEL(n.status))return form(n);return detalhe()}
  n=null;limpar();return lista();
}
window.CSNotif={rota,CRITS};
})();
