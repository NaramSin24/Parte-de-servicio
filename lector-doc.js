/* Lector de la zona MRZ (líneas con <<<) de DNI, TIE y pasaporte. Todo se procesa en el móvil: la foto no se envía ni se guarda. */
(function(){
const BASE=new URL('ocr/',document.currentScript.src).href;
const val=c=>c==='<'?0:/\d/.test(c)?+c:c.charCodeAt(0)-55;
const ctrl=s=>[...s].reduce((t,c,i)=>t+val(c)*[7,3,1][i%3],0)%10;
const num=s=>s.replace(/[OQD]/g,'0').replace(/[IL]/g,'1').replace(/Z/g,'2').replace(/S/g,'5').replace(/B/g,'8').replace(/G/g,'6');
const let_=s=>s.replace(/0/g,'O').replace(/1/g,'I').replace(/2/g,'Z').replace(/5/g,'S').replace(/8/g,'B').replace(/6/g,'G');
const LETRAS='TRWAGMYFPDXBNJZSQVHLCKE';
/* Corrige y valida un DNI o NIE leído; devuelve '' si la letra no cuadra */
function dniNie(s){
  const m=s.match(/^([XYZ0-9OQDILSBG][0-9OQDILZSBG]{7})([A-Z0-9])/);if(!m)return '';
  const ini=/^[XYZ]/.test(m[1])?m[1][0]:'';
  const cif=num(m[1].slice(ini?1:0));if(!/^\d+$/.test(cif))return '';
  const l=let_(m[2]),n=+((ini?'XYZ'.indexOf(ini):'')+cif);
  return LETRAS[n%23]===l?ini+cif+l:'';
}
function fecha(s,chk){
  const f=num(s);if(!/^\d{6}$/.test(f))return {iso:'',ok:false};
  const yy=+f.slice(0,2),a=yy>new Date().getFullYear()%100?1900+yy:2000+yy,mm=f.slice(2,4),dd=f.slice(4);
  const d=new Date(a,mm-1,+dd);
  if(d.getMonth()!==mm-1||d.getDate()!==+dd)return {iso:'',ok:false};
  return {iso:`${a}-${mm}-${dd}`,ok:ctrl(f)===+num(chk)};
}
function nombre(s){
  /* los rellenos '<' del final a veces se leen como letras sueltas (K, L, C, E) */
  s=let_(s).replace(/<[<KLCE]{3,}.*$/,'').replace(/<+$/,'');
  const [ap,...no]=s.split('<<');
  const limpia=t=>t.split('<').filter(Boolean).map(p=>p[0]+p.slice(1).toLowerCase()).join(' ');
  return [limpia(no.join('<')),limpia(ap)].filter(Boolean).join(' ');
}
function parseMRZ(texto){
  const L=texto.toUpperCase().split('\n').map(l=>l.replace(/[«‹]/g,'<').replace(/[^A-Z0-9<]/g,'')).filter(l=>l.length>=20);
  const res=[];
  for(let i=0;i<L.length;i++){
    const a=L[i],b=L[i+1]||'',c=L[i+2]||'';
    if(/^P[A-Z<]/.test(a)&&b.length>=28){ /* pasaporte: 2 líneas de 44 */
      const f=fecha(b.slice(13,19),b[19]),doc=b.slice(0,9).replace(/<+$/,'');
      const okDoc=ctrl(b.slice(0,9))===+num(b[9]);
      if(f.iso)res.push({tipo:'Pasaporte',doc,nombre:nombre(a.slice(5)),fnac:f.iso,okDoc,okFnac:f.ok});
    }
    if(/^[IAC1][A-Z0-9<]/.test(a)&&b.length>=18&&c){ /* DNI / TIE / documento de identidad: 3 líneas de 30 */
      const f=fecha(b.slice(0,6),b[6]);if(!f.iso)continue;
      const esp=/^ESP/.test(let_(a.slice(2,5)));
      let doc='',okDoc=false;
      if(esp){ /* el DNI o NIE va en la zona opcional, detrás del número de soporte */
        for(let p=14;p<=17&&!doc;p++)doc=dniNie(a.slice(p,p+9));
        okDoc=!!doc;
        if(!doc)doc=a.slice(15,24).replace(/<+/g,'');
      }else{doc=a.slice(5,14).replace(/<+$/,'');okDoc=ctrl(a.slice(5,14))===+num(a[14])}
      res.push({tipo:'Documento',doc,nombre:nombre(c),fnac:f.iso,okDoc,okFnac:f.ok});
    }
  }
  const nota=r=>(r.okDoc?2:0)+(r.okFnac?2:0)+(r.nombre.includes(' ')?1:0);
  return res.sort((x,y)=>nota(y)-nota(x))[0]||null;
}

function cargaScript(src){return new Promise((ok,ko)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=ko;document.head.appendChild(s)})}
let motor;
function getMotor(){
  return motor||(motor=(async()=>{
    if(!window.Tesseract)await cargaScript(BASE+'tesseract.min.js');
    const w=await Tesseract.createWorker('eng',1,{workerPath:BASE+'worker.min.js',corePath:BASE.replace(/\/$/,''),langPath:BASE.replace(/\/$/,''),workerBlobURL:false});
    await w.setParameters({tessedit_char_whitelist:'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<',tessedit_pageseg_mode:'6'});
    return w;
  })().catch(e=>{motor=null;throw e}));
}
/* Recorta una franja de la foto (desde 'y0', en tanto por uno), girada 'giro' grados y en gris */
function franja(img,giro,y0,ancho){
  const vert=giro%180!==0,W=vert?img.height:img.width,H=vert?img.width:img.height;
  const k=ancho/W,c=document.createElement('canvas');c.width=ancho;c.height=Math.round(H*(1-y0)*k);
  const x=c.getContext('2d');x.filter='grayscale(1) contrast(1.3)';
  x.translate(0,-H*y0*k);x.scale(k,k);x.translate(W/2,H/2);x.rotate(giro*Math.PI/180);x.drawImage(img,-img.width/2,-img.height/2);
  return c;
}
async function leerDocumento(file,progreso){
  const img=await createImageBitmap(file,{imageOrientation:'from-image'});
  const w=await getMotor();
  const giros=img.height>img.width?[0,90,270,180]:[0,180,90,270];
  const pruebas=[];
  for(const g of giros)for(const [y,an] of [[.55,1500],[0,1600],[.4,1200]])pruebas.push([g,y,an]);
  let mejor=null;
  for(let i=0;i<pruebas.length;i++){
    if(progreso)progreso(i+1,pruebas.length);
    const r=parseMRZ((await w.recognize(franja(img,...pruebas[i]))).data.text);
    if(r&&(!mejor||(r.okDoc+r.okFnac)>(mejor.okDoc+mejor.okFnac)))mejor=r;
    if(mejor&&mejor.okDoc&&mejor.okFnac&&mejor.nombre)break;
    if(!mejor&&i>=8)break;
  }
  img.close&&img.close();
  return mejor;
}
window.LectorDoc={leer:leerDocumento,parseMRZ};
})();
