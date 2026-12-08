/* Check Smart: planilha .xlsx (7 abas), .zip organizado e verificação do .zip.
   Tudo gerado no aparelho, sem bibliotecas e sem internet. */
"use strict";
(function(G){
const enc=new TextEncoder();

/* ---------- SHA-256 ---------- */
async function sha256Hex(data){const b=typeof data==="string"?enc.encode(data):data;
  const h=await crypto.subtle.digest("SHA-256",b);return [...new Uint8Array(h)].map(x=>x.toString(16).padStart(2,"0")).join("")}

/* ---------- ZIP (sem compressão; fotos JPEG já são comprimidas) ---------- */
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(u){let c=0xFFFFFFFF;for(let i=0;i<u.length;i++)c=CRC[(c^u[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0}
function zip(files){
  const d=new Date(),time=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1),date=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate();
  const parts=[],central=[];let off=0;
  for(const f of files){
    const nm=enc.encode(f.name),data=typeof f.data==="string"?enc.encode(f.data):f.data,crc=crc32(data),sz=data.length;
    const h=new DataView(new ArrayBuffer(30));
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(10,time,true);h.setUint16(12,date,true);
    h.setUint32(14,crc,true);h.setUint32(18,sz,true);h.setUint32(22,sz,true);h.setUint16(26,nm.length,true);
    parts.push(new Uint8Array(h.buffer),nm,data);
    const c=new DataView(new ArrayBuffer(46));
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(12,time,true);c.setUint16(14,date,true);
    c.setUint32(16,crc,true);c.setUint32(20,sz,true);c.setUint32(24,sz,true);c.setUint16(28,nm.length,true);c.setUint32(42,off,true);
    if(f.name.endsWith("/"))c.setUint32(38,0x10,true);
    central.push(new Uint8Array(c.buffer),nm);off+=30+nm.length+sz;
  }
  const cd=central.reduce((s,x)=>s+x.length,0),e=new DataView(new ArrayBuffer(22));
  e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cd,true);e.setUint32(16,off,true);
  const all=[...parts,...central,new Uint8Array(e.buffer)],out=new Uint8Array(all.reduce((s,x)=>s+x.length,0));let p=0;for(const x of all){out.set(x,p);p+=x.length}
  return out;
}
/* Lê o .zip pronto e confere: todos os arquivos esperados estão lá, com o tamanho e o CRC certos. */
function verificarZip(bytes,esperados){
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),dec=new TextDecoder();
  let eocd=-1;for(let i=bytes.length-22;i>=0;i--){if(dv.getUint32(i,true)===0x06054b50){eocd=i;break}}
  if(eocd<0)return {ok:false,erro:"Fim do .zip não encontrado"};
  const n=dv.getUint16(eocd+10,true);let p=dv.getUint32(eocd+16,true);const achados=new Map();
  for(let k=0;k<n;k++){
    if(dv.getUint32(p,true)!==0x02014b50)return {ok:false,erro:"Índice do .zip corrompido"};
    const crc=dv.getUint32(p+16,true),sz=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),off=dv.getUint32(p+42,true);
    const nome=dec.decode(bytes.subarray(p+46,p+46+nl));
    if(dv.getUint32(off,true)!==0x04034b50)return {ok:false,erro:"Arquivo corrompido: "+nome};
    const lnl=dv.getUint16(off+26,true),lxl=dv.getUint16(off+28,true),ini=off+30+lnl+lxl;
    if(crc32(bytes.subarray(ini,ini+sz))!==crc)return {ok:false,erro:"Conteúdo alterado: "+nome};
    achados.set(nome,sz);p+=46+nl+xl+cl;
  }
  for(const e of esperados){if(!achados.has(e.nome))return {ok:false,erro:"Faltando no .zip: "+e.nome};
    if(e.tamanho!=null&&achados.get(e.nome)!==e.tamanho)return {ok:false,erro:"Tamanho diferente: "+e.nome}}
  return {ok:true,arquivos:n};
}

/* ---------- Utilidades ---------- */
const xesc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,"");
const col=i=>{let s="";i++;while(i){const r=(i-1)%26;s=String.fromCharCode(65+r)+s;i=Math.floor((i-1)/26)}return s};
function serial(iso){const m=String(iso||"").match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/);if(!m)return null;
  return (Date.UTC(+m[1],+m[2]-1,+m[3],+(m[4]||0),+(m[5]||0),+(m[6]||0))-Date.UTC(1899,11,30))/86400000}
const localIso=ts=>{if(!ts)return "";const d=new Date(ts),z=n=>String(n).padStart(2,"0");return `${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`};
const dataBr=iso=>{const m=String(iso||"").match(/^(\d{4})-(\d{2})-(\d{2})/);return m?`${m[3]}/${m[2]}/${m[1]}`:""};
const pad=(n,k)=>String(n).padStart(k,"0");
const semAc=t=>String(t||"").normalize("NFD").replace(/[̀-ͯ]/g,"");
const slug=t=>semAc(t).toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,30)||"RESTAURANTE";
const RES={C:"CONFORME",NC:"NÃO CONFORME",NA:"NÃO APLICÁVEL","":"NÃO AVALIADO"};

/* Nomes padronizados (os mesmos no app, na planilha e no .zip) */
const nomes={
  insp:i=>pad(i.id,6),
  item:k=>"ITEM_"+pad(k,3),
  foto:(i,k,ord)=>`INSPECAO_${pad(i.id,6)}_ITEM_${pad(k,3)}_FOTO_${pad(ord,2)}.jpg`,
  pasta:i=>`INSPECAO_${slug(i.restaurante)}_${pad(i.id,6)}`,
  zip:i=>`INSPECAO_${slug(i.restaurante)}_${pad(i.id,6)}.zip`,
  xlsx:i=>`RELATORIO_INSPECAO_${pad(i.id,6)}.xlsx`,
  caminhoFoto:(i,k,ord)=>`EVIDENCIAS_FOTOGRAFICAS/ITEM_${pad(k,3)}/${nomes.foto(i,k,ord)}`
};

/* ---------- Estilos (identidade Usiminas: verde #257226 e #84BD00, Arial) ---------- */
const S={txt:0,data:1,din:2,head:3,titulo:4,sub:5,nota:6,bold:7,pct:8,int:9,C:10,NC:11,NA:12,NAV:13,rot:14,dh:15,tot:16,totPct:17,alta:18,link:19,totInt:20};
const STYLES=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="4"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="&quot;R$&quot; #,##0.00"/><numFmt numFmtId="166" formatCode="0.0%"/><numFmt numFmtId="167" formatCode="dd/mm/yyyy hh:mm"/></numFmts>
<fonts count="10"><font><sz val="10"/><name val="Arial"/><family val="2"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/><family val="2"/></font><font><b/><sz val="10"/><name val="Arial"/><family val="2"/></font><font><b/><sz val="16"/><color rgb="FF257226"/><name val="Arial"/><family val="2"/></font><font><b/><sz val="12"/><color rgb="FF257226"/><name val="Arial"/><family val="2"/></font><font><i/><sz val="9"/><color rgb="FF666666"/><name val="Arial"/><family val="2"/></font><font><b/><sz val="10"/><color rgb="FF257226"/><name val="Arial"/><family val="2"/></font><font><b/><sz val="10"/><color rgb="FFC00000"/><name val="Arial"/><family val="2"/></font><font><b/><sz val="10"/><color rgb="FF8A6D00"/><name val="Arial"/><family val="2"/></font><font><u/><sz val="10"/><color rgb="FF0B57D0"/><name val="Arial"/><family val="2"/></font></fonts>
<fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF257226"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF6DC"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFDE4E1"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9EDB0"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD0D7CF"/></left><right style="thin"><color rgb="FFD0D7CF"/></right><top style="thin"><color rgb="FFD0D7CF"/></top><bottom style="thin"><color rgb="FFD0D7CF"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="21">
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="6" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="7" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="6" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="8" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="167" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="2" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="166" fontId="2" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="7" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="9" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="1" fontId="2" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0"/></styleSheet>`;

class Aba{
  constructor(nome,larguras){this.nome=nome;this.larg=larguras;this.rows=[];this.merges=[];this.bars=[];this.freeze=0;this.filtro=null;this.links=[]}
  linha(cells,alt){this.rows.push({cells,alt});return this.rows.length}
  vazia(){this.rows.push({cells:[]});return this.rows.length}
  titulo(t,sub,ncols){this.linha([{v:t,s:S.titulo}],26);this.merges.push(`A1:${col(ncols-1)}1`);
    this.linha([{v:sub,s:S.nota}],28);this.merges.push(`A2:${col(ncols-1)}2`);this.vazia()}
  cab(h){const r=this.linha(h.map(x=>({v:x,s:S.head})),32);this.freeze=r;this.ini=r;this.ncols=h.length;return r}
  fimTabela(){if(this.ini&&this.rows.length>this.ini)this.filtro=`A${this.ini}:${col(this.ncols-1)}${this.rows.length}`}
  xml(){
    let sd="";
    this.rows.forEach((r,k)=>{const n=k+1;let cs="";
      r.cells.forEach((c,i)=>{if(c==null||c==="")return;if(typeof c!=="object")c={v:c};const ref=col(i)+n;
        if(c.v===""||c.v==null){if(c.s!=null)cs+=`<c r="${ref}" s="${c.s}"/>`;return}
        if(c.link)this.links.push({ref,alvo:c.link});
        if(c.t==="d"||c.t==="dh"){const s=serial(c.v);cs+=s!=null?`<c r="${ref}" s="${c.s??(c.t==="d"?S.data:S.dh)}"><v>${s}</v></c>`:`<c r="${ref}" t="inlineStr" s="${c.s??0}"><is><t>${xesc(c.v)}</t></is></c>`;return}
        if(typeof c.v==="number"&&isFinite(c.v)){cs+=`<c r="${ref}" s="${c.s??S.int}"><v>${c.v}</v></c>`;return}
        cs+=`<c r="${ref}" t="inlineStr" s="${c.s??0}"><is><t xml:space="preserve">${xesc(c.v)}</t></is></c>`});
      sd+=`<row r="${n}"${r.alt?` ht="${r.alt}" customHeight="1"`:""}>${cs}</row>`});
    const cols=this.larg.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join("");
    const pane=this.freeze?`<pane ySplit="${this.freeze}" topLeftCell="A${this.freeze+1}" activePane="bottomLeft" state="frozen"/>`:"";
    const af=this.filtro?`<autoFilter ref="${this.filtro}"/>`:"";
    const merges=this.merges.length?`<mergeCells count="${this.merges.length}">${this.merges.map(m=>`<mergeCell ref="${m}"/>`).join("")}</mergeCells>`:"";
    const cf=this.bars.map((rng,k)=>`<conditionalFormatting sqref="${rng}"><cfRule type="dataBar" priority="${k+1}"><dataBar><cfvo type="num" val="0"/><cfvo type="num" val="1"/><color rgb="FF84BD00"/></dataBar></cfRule></conditionalFormatting>`).join("");
    const hl=this.links.length?`<hyperlinks>${this.links.map((l,k)=>`<hyperlink ref="${l.ref}" r:id="rId${k+1}"/>`).join("")}</hyperlinks>`:"";
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="14"/><cols>${cols}</cols><sheetData>${sd}</sheetData>${af}${merges}${cf}${hl}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  }
  rels(){return this.links.length?`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${this.links.map((l,k)=>`<Relationship Id="rId${k+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xesc(l.alvo)}" TargetMode="External"/>`).join("")}</Relationships>`:null}
}

function resumoBlocos(o){
  const blocos=o.blocos.map(b=>({nome:b,total:0,C:0,NC:0,NA:0,NAV:0,alta:0}));const idx=new Map(blocos.map(b=>[b.nome.replace(/^\d+\.\s*/,""),b]));
  for(const it of o.itens){const b=idx.get(it.bloco);if(!b)continue;const r=(o.insp.resp[it.n]||{}).r||"";b.total++;
    if(r==="C")b.C++;else if(r==="NC"){b.NC++;if(it.criticidade==="Alta")b.alta++}else if(r==="NA")b.NA++;else b.NAV++}
  const t={nome:"TOTAL GERAL",total:0,C:0,NC:0,NA:0,NAV:0,alta:0};for(const b of blocos)for(const k of ["total","C","NC","NA","NAV","alta"])t[k]+=b[k];
  const pct=b=>(b.C+b.NC)?b.C/(b.C+b.NC):null;return {blocos,total:t,pct};
}

/* o: {insp, itens, blocos, fotos:[{item,k,ord,nome,caminho,legenda,em,size,sha}], sla, notifs, geradoEm, zipNome, codigo} */
function montarXlsx(o){
  const i=o.insp,num=nomes.insp(i),ger=o.geradoEm.toLocaleString("pt-BR");
  const sub=`Inspeção nº ${num} · ${i.restaurante} (${i.unidade}) · Fornecedor: ${i.fornecedor} · Gerado em ${ger}`;
  const k=new Map(o.itens.map((it,ix)=>[it.n,ix+1]));const itemDe=new Map(o.itens.map(it=>[it.n,it]));
  const slaNome=id=>{for(const g of o.sla.grupos)for(const c of g.criterios)if(c.id===id)return `${g.nome} · ${c.nome}`;return ""};
  const fotosDe=n=>o.fotos.filter(f=>f.item===n);
  const abas=[];

  // 1) Identificação
  const a1=new Aba("Identificação",[30,70]);a1.titulo("CHECK SMART · Inspeção sanitária",sub,2);
  a1.linha([{v:"Dados da inspeção",s:S.sub}]);
  const lin=(r,v,t)=>a1.linha([{v:r,s:S.rot},t?{v,t,s:t==="d"?S.data:S.dh}:{v:v??"",s:S.txt}]);
  lin("Número da inspeção",num);lin("Unidade",i.unidade);lin("Restaurante",i.restaurante);lin("Fornecedor responsável",i.fornecedor);
  lin("Data da inspeção",i.data,"d");lin("Horário da inspeção",i.hora);lin("Responsável pela avaliação",i.avaliador);if(i.tipo)lin("Tipo de inspeção",i.tipo);
  lin("Temas avaliados",o.blocos.length===16?"Todos os 16 temas":o.blocos.join("\n"));lin("Perguntas no escopo",o.itens.length);
  lin("Observações gerais",i.obsGerais||"");
  lin("Situação","FINALIZADA");lin("Iniciada no app em",localIso(i.criadaEm),"dh");lin("Finalizada em",localIso(i.finalizadaEm),"dh");lin("Relatório gerado em",localIso(+o.geradoEm),"dh");
  a1.vazia();a1.linha([{v:"Arquivos",s:S.sub}]);
  lin("Arquivo .zip",o.zipNome);lin("Planilha",nomes.xlsx(i));lin("Fotografias no .zip",o.fotos.length);
  lin("Código de verificação (SHA-256)",o.codigo);
  a1.vazia();a1.linha([{v:"Base de referência",s:S.sub}]);
  lin("Checklist","Checklist – Cozinha Industrial | RDC ANVISA 216/2004 + Portaria CVS 3/2026 (arquivo fornecido pela Usiminas)");
  lin("SLA contratual","Planilha SLA – Alimentação (abas SLA e CRITÉRIOS DE AVALIAÇÃO)");
  a1.linha([{v:"O código de verificação é calculado na finalização a partir das respostas e das fotos. Se alguém alterar a inspeção, o código muda.",s:S.nota}],30);a1.merges.push(`A${a1.rows.length}:B${a1.rows.length}`);
  abas.push(a1);

  // 2) Checklist completo
  const H2=["Item nº","Código","Bloco","Item a verificar","Critério / parâmetro","Ref. RDC 216/2004","Ref. CVS 3/2026","Criticidade","Responsável","Resultado","Irregularidade identificada","Observação","Fotos","Avaliado em"];
  const a2=new Aba("Checklist completo",[8,8,24,46,32,12,14,11,13,15,40,32,7,16]);a2.titulo("Checklist completo",sub,H2.length);a2.cab(H2);
  for(const it of o.itens){const r=i.resp[it.n]||{},res=r.r||"";
    a2.linha([{v:pad(k.get(it.n),3),s:S.int},{v:it.n,s:S.int},it.bloco,it.item,it.criterio&&it.criterio!=="—"?it.criterio:"",it.rdc||"",it.cvs||"",{v:it.criticidade,s:it.criticidade==="Alta"?S.alta:S.txt},it.responsavel||"",
      {v:RES[res],s:res==="C"?S.C:res==="NC"?S.NC:res==="NA"?S.NA:S.NAV},res==="NC"?r.irreg||"":"",r.obs||"",{v:fotosDe(it.n).length||"",s:S.int},r.em?{v:localIso(r.em),t:"dh"}:""])}
  a2.fimTabela();abas.push(a2);

  // 3) Não conformidades
  const ncs=o.itens.filter(it=>(i.resp[it.n]||{}).r==="NC");
  const H3=["Nº inspeção","Item nº","Código","Bloco","Descrição do item","Criticidade","Irregularidade identificada","Unidade","Restaurante","Fornecedor","Data da ocorrência","Responsável pela avaliação","Fotografias","Observações","Situação da NC"];
  const a3=new Aba("Não conformidades",[10,8,8,22,40,11,40,12,16,18,16,18,44,30,14]);a3.titulo("Não conformidades",sub,H3.length);a3.cab(H3);
  for(const it of ncs){const r=i.resp[it.n];
    a3.linha([{v:num,s:S.int},{v:pad(k.get(it.n),3),s:S.int},{v:it.n,s:S.int},it.bloco,it.item,{v:it.criticidade,s:it.criticidade==="Alta"?S.alta:S.txt},r.irreg||"",i.unidade,i.restaurante,i.fornecedor,
      r.em?{v:localIso(r.em),t:"dh"}:{v:i.data,t:"d"},i.avaliador,fotosDe(it.n).map(f=>f.nome).join("\n"),r.obs||"",r.situacao||"Aberta"])}
  if(!ncs.length)a3.linha([{v:"Nenhuma não conformidade nesta inspeção.",s:S.nota}]);
  a3.fimTabela();abas.push(a3);

  // 4) Evidências fotográficas
  const H4=["Nº inspeção","Item nº","Código","Descrição do item","Foto nº","Arquivo (clique para abrir)","Pasta no .zip","Legenda","Data e hora da foto","Tamanho (KB)","SHA-256 (confira com o arquivo)"];
  const a4=new Aba("Evidências fotográficas",[10,8,8,40,7,40,26,30,16,10,66]);a4.titulo("Evidências fotográficas",sub+" · Abra a planilha de dentro da pasta extraída do .zip para os links funcionarem",H4.length);a4.cab(H4);
  for(const f of o.fotos){const it=itemDe.get(f.item);
    a4.linha([{v:num,s:S.int},{v:pad(f.k,3),s:S.int},{v:f.item,s:S.int},it?it.item:"",{v:pad(f.ord,2),s:S.int},{v:f.nome,s:S.link,link:f.caminho},f.caminho.replace(/[^/]+$/,""),f.legenda||"",{v:localIso(f.em),t:"dh"},{v:Math.round(f.size/1024),s:S.int},{v:f.sha,s:S.nota}])}
  if(!o.fotos.length)a4.linha([{v:"Nenhuma fotografia registrada.",s:S.nota}]);
  a4.fimTabela();abas.push(a4);

  // 5) Notificações
  const H5=["Nº notificação","Data da ocorrência","Unidade","Restaurante","Fornecedor","Descrição da irregularidade","Critério contratual de SLA","Fotografias","Responsável pelo registro","Status","Competência (base)","Mês de aplicação"];
  const a5=new Aba("Notificações",[14,14,12,16,18,40,34,30,18,12,14,14]);a5.titulo("Notificações contratuais",sub,H5.length);a5.cab(H5);
  for(const n of o.notifs||[])a5.linha([n.numero,{v:n.data,t:"d"},n.unidade,n.restaurante,n.fornecedor,n.descricao,slaNome(n.sla),(n.fotos||[]).join("\n"),n.responsavel,n.status,n.competencia||"",n.aplicacao||""]);
  if(!(o.notifs||[]).length){const r=a5.linha([{v:"Nenhuma notificação contratual vinculada a esta inspeção. Uma não conformidade sanitária não gera notificação nem glosa automaticamente: a notificação depende de enquadramento contratual e validação.",s:S.nota}],30);a5.merges.push(`A${r}:L${r}`)}
  a5.fimTabela();abas.push(a5);

  // 6) Apuração SLA (critérios originais da planilha contratual)
  const a6=new Aba("Apuração SLA",[26,8,40,30,30,30,30,10,10,10,10,12]);a6.titulo("Apuração SLA · Critérios contratuais",sub,11);
  {const rb0=resumoBlocos(o),pg0=rb0.pct(rb0.total);
   a6.linha([{v:"Esta inspeção no SLA",s:S.sub}]);
   a6.linha([{v:"Critério",s:S.rot},{v:"Check lists de qualidade (Qualidade e segurança alimentar)",s:S.bold}]);a6.merges.push(`B${a6.rows.length}:G${a6.rows.length}`);
   a6.linha([{v:"% de conformidade da inspeção",s:S.rot},{v:pg0??"-",s:S.pct}]);
   a6.linha([{v:"Escala da planilha contratual",s:S.rot},{v:"Escala 0: 50% ou menos · Escala 1: 60% · Escala 2: 70% · Escala 3: 80% de conformidade em Auditoria de Qualidade",s:S.txt}]);a6.merges.push(`B${a6.rows.length}:G${a6.rows.length}`);
   const r0=a6.linha([{v:"O checklist entra no SLA só por este critério. As não conformidades do checklist não viram notificação de outros critérios: as demais notificações são registradas diretamente nos itens do SLA (módulo de gestão contratual).",s:S.nota}],30);a6.merges.push(`A${r0}:K${r0}`);a6.vazia()}
  a6.linha([{v:"Critérios e percentuais (copiados da planilha contratual, sem alteração)",s:S.sub}]);
  a6.cab(["Grupo","Peso","Critério","Escala 0 (Ruim)","Escala 1 (Regular)","Escala 2 (Bom)","Escala 3 (Ótimo/Meta)","% escala 3","% escala 2","% escala 1","% escala 0"]);
  for(const g of o.sla.grupos)for(const c of g.criterios){const e=c.escala||[];
    a6.linha([g.nome,{v:g.peso,s:S.pct},c.nome+(c.descricao?"\n"+c.descricao:""),e[0]||"",e[1]||"",e[2]||"",e[3]||"",{v:c.percentual[3]??"",s:S.pct},{v:c.percentual[2]??"",s:S.pct},{v:c.percentual[1]??"",s:S.pct},{v:c.percentual[0]??"",s:S.pct}])}
  a6.fimTabela();a6.filtro=null;
  a6.vazia();a6.linha([{v:"Deflator (tabela de Gestão de Consequência)",s:S.sub}]);
  a6.linha([{v:"Pontuação total",s:S.head},{v:"Deflator",s:S.head}]);
  for(const d of o.sla.deflatorTabela)a6.linha([d.faixa,{v:d.deflator,s:S.pct}]);
  a6.vazia();a6.linha([{v:"Casos críticos (cada \"SIM\" reduz 45 pontos percentuais da pontuação)",s:S.sub}]);
  for(const c of o.sla.casosCriticos)a6.linha([{v:c,s:S.txt}]);
  a6.vazia();{const r=a6.linha([{v:"Regras: as notificações são calculadas sobre o faturamento do mês em que ocorreram, e a aplicação financeira acontece no mês seguinte. A glosa só existe depois da validação da notificação. O faturamento e o demonstrativo mensal ficam no módulo de gestão contratual (Fase 2).",s:S.nota}],42);a6.merges.push(`A${r}:K${r}`)}
  abas.push(a6);

  // 7) Resumo gerencial
  const rb=resumoBlocos(o);const a7=new Aba("Resumo gerencial",[44,12,11,11,11,13,14,14]);a7.titulo("Resumo gerencial",sub,8);
  const t=rb.total,pg=rb.pct(t),fotosN=o.fotos.length;
  a7.linha([{v:"Indicadores da inspeção",s:S.sub}]);
  const kp=(r,v,s)=>a7.linha([{v:r,s:S.rot},{v,s:s??S.int}]);
  kp("Itens do checklist",t.total);kp("Conformes",t.C);kp("Não conformes",t.NC);kp("Não conformes de criticidade Alta",t.alta);kp("Não aplicáveis",t.NA);kp("Não avaliados",t.NAV);
  kp("% de conformidade (C ÷ (C + NC))",pg??"-",S.pct);kp("Fotografias registradas",fotosN);
  const faixa=pg==null?"-":pg>=0.9?"Bom (≥ 90%)":pg>=0.7?"Regular (70% a 89%)":"Insatisfatório (< 70%)";kp("Faixa de referência (sugestão do checklist)",faixa,S.bold);
  a7.vazia();a7.linha([{v:"Conformidade por bloco",s:S.sub}]);
  const hr=a7.linha(["Bloco","Total de itens","C","NC","NA","Não avaliados","% conformidade","NC críticas (Alta)"].map(h=>({v:h,s:S.head})),30);
  for(const b of rb.blocos){const p=rb.pct(b);a7.linha([b.nome,{v:b.total},{v:b.C},{v:b.NC},{v:b.NA},{v:b.NAV},{v:p??"-",s:S.pct},{v:b.alta,s:b.alta?S.alta:S.int}])}
  a7.bars.push(`G${hr+1}:G${hr+rb.blocos.length}`);
  a7.linha([{v:"TOTAL GERAL",s:S.tot},{v:t.total,s:S.totInt},{v:t.C,s:S.totInt},{v:t.NC,s:S.totInt},{v:t.NA,s:S.totInt},{v:t.NAV,s:S.totInt},{v:pg??"-",s:S.totPct},{v:t.alta,s:S.totInt}]);
  a7.vazia();{const r=a7.linha([{v:"% de conformidade = Conformes ÷ (Conformes + Não conformes), como na aba Resumo do checklist original. Não aplicáveis e não avaliados ficam fora da conta.",s:S.nota}],28);a7.merges.push(`A${r}:H${r}`)}
  abas.push(a7);

  return pacote(abas,`Inspeção ${num} · ${i.restaurante}`,i.avaliador,o.geradoEm);
}
function pacote(abas,titulo,autor,geradoEm){
  const NS='xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const sheets=abas.map(a=>a.xml());
  const defs=abas.map((a,ix)=>a.filtro?`<definedName name="_xlnm._FilterDatabase" localSheetId="${ix}" hidden="1">'${xesc(a.nome)}'!$${a.filtro.replace(/(\d+)/g,"$$$1").replace(":",":$")}</definedName>`:"").join("");
  const files=[
    ["[Content_Types].xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${abas.map((a,ix)=>`<Override PartName="/xl/worksheets/sheet${ix+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
    ["_rels/.rels",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ["docProps/core.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xesc(titulo)}</dc:title><dc:creator>${xesc(autor||"Check Smart")}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${geradoEm.toISOString().replace(/\.\d+Z$/,"Z")}</dcterms:created></cp:coreProperties>`],
    ["xl/workbook.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook ${NS}><bookViews><workbookView activeTab="0"/></bookViews><sheets>${abas.map((a,ix)=>`<sheet name="${xesc(a.nome)}" sheetId="${ix+1}" r:id="rId${ix+1}"/>`).join("")}</sheets>${defs?`<definedNames>${defs}</definedNames>`:""}</workbook>`],
    ["xl/_rels/workbook.xml.rels",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${abas.map((a,ix)=>`<Relationship Id="rId${ix+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${ix+1}.xml"/>`).join("")}<Relationship Id="rId${abas.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml",STYLES],
    ...sheets.map((x,ix)=>[`xl/worksheets/sheet${ix+1}.xml`,x]),
    ...abas.map((a,ix)=>[`xl/worksheets/_rels/sheet${ix+1}.xml.rels`,a.rels()]).filter(x=>x[1])
  ].map(([name,data])=>({name,data}));
  return zip(files);
}

/* Notificação contratual: planilha com a notificação e as evidências.
   o: {n (notificação), crit {grupo,peso,nome,descricao,escala,percentual}, fotos [{nome,caminho,legenda,em,size,sha}], geradoEm} */
function montarXlsxNotif(o){
  const n=o.n,c=o.crit||{},ger=o.geradoEm.toLocaleString("pt-BR");
  const sub=`Notificação ${n.numero} · ${n.restaurante} (${n.unidade}) · Fornecedor: ${n.fornecedor} · Gerado em ${ger}`;
  const a1=new Aba("Notificação",[34,90]);a1.titulo("CHECK SMART · Notificação contratual (SLA)",sub,2);
  const lin=(r,v,t)=>a1.linha([{v:r,s:S.rot},t?{v,t,s:t==="d"?S.data:S.dh}:{v:v??"",s:S.txt}]);
  a1.linha([{v:"Dados da notificação",s:S.sub}]);
  lin("Número da notificação",n.numero);lin("Data da ocorrência",n.data,"d");lin("Horário",n.hora);lin("Unidade",n.unidade);lin("Restaurante",n.restaurante);lin("Fornecedor",n.fornecedor);
  lin("Descrição da irregularidade",n.descricao);lin("Responsável pelo registro",n.responsavel);lin("Status","Registrada");
  const ym=x=>x?x.slice(5,7)+"/"+x.slice(0,4):"";lin("Competência (base de cálculo)",ym(n.competencia));lin("Mês de aplicação financeira",ym(n.aplicacao));lin("Fotografias",o.fotos.length);
  lin("Registrada no app em",localIso(n.criadaEm),"dh");lin("Relatório gerado em",localIso(+o.geradoEm),"dh");
  a1.vazia();a1.linha([{v:"Critério contratual de SLA (copiado da planilha contratual)",s:S.sub}]);
  lin("Grupo",c.grupo);lin("Peso do grupo",c.peso!=null?Math.round(c.peso*100)+"%":"");lin("Critério",c.nome);lin("Descrição do critério",c.descricao);
  const e=c.escala||[];["Escala 3 (Ótimo/Meta)","Escala 2 (Bom)","Escala 1 (Regular)","Escala 0 (Ruim)"].forEach((t,k)=>{const esc=3-k;lin(t,(e[esc]||"")+(c.percentual&&c.percentual[esc]!=null?`  ·  ${(c.percentual[esc]*100).toLocaleString("pt-BR",{maximumFractionDigits:2})}%`:""))});
  a1.vazia();{const r=a1.linha([{v:"Regras: a notificação é calculada sobre o faturamento do mês em que ocorreu (competência) e aplicada financeiramente no mês seguinte. Cada notificação registrada conta no critério do SLA do mês (0 notificações = escala 3; 1 = 2; 2 = 1; 3 ou mais = 0).",s:S.nota}],42);a1.merges.push(`A${r}:B${r}`)}
  if((n.historico||[]).length){a1.vazia();a1.linha([{v:"Histórico",s:S.sub}]);for(const h of n.historico)a1.linha([{v:localIso(h.em),t:"dh"},{v:h.ev+(h.det?" · "+h.det:""),s:S.txt}])}
  const a2=new Aba("Evidências fotográficas",[10,44,30,18,10,66]);a2.titulo("Evidências fotográficas",sub+" · Abra a planilha de dentro da pasta extraída do .zip para os links funcionarem",6);
  a2.cab(["Foto nº","Arquivo (clique para abrir)","Legenda","Data e hora da foto","Tamanho (KB)","SHA-256"]);
  o.fotos.forEach((f,k)=>a2.linha([{v:pad(k+1,2),s:S.int},{v:f.nome,s:S.link,link:f.caminho},f.legenda||"",{v:localIso(f.em),t:"dh"},{v:Math.round(f.size/1024),s:S.int},{v:f.sha,s:S.nota}]));
  if(!o.fotos.length)a2.linha([{v:"Nenhuma fotografia.",s:S.nota}]);a2.fimTabela();
  return pacote([a1,a2],`Notificação ${n.numero}`,n.responsavel,o.geradoEm);
}

G.CSRel={sha256Hex,zip,verificarZip,montarXlsx,montarXlsxNotif,nomes,resumoBlocos,slug,pad,dataBr,RES};
})(window);
