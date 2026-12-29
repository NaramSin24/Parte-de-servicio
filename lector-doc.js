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
  /* Los rellenos '<' se leen a veces como letras sueltas (K, L, C, E, S, X) */
  const basura=t=>/^[KLCESX]+$/.test(t);
  s=let_(s).replace(/[KLCE]*K[KLCE]*K[KLCE<]*$/,'').replace(/<+$/,'');
  const i=s.indexOf('<<'),ap=i<0?s:s.slice(0,i),resto=i<0?'':s.slice(i+2);
  const no=resto.split(/<<|K{3,}/)[0].split('<').filter(Boolean); /* tras el nombre solo hay relleno */
  while(no.length>1&&basura(no[no.length-1]))no.pop();
  if(no.length===1&&/^(.)\1*$/.test(no[0])&&basura(no[0]))no.pop();
  const bonito=l=>l.filter(Boolean).map(p=>p[0]+p.slice(1).toLowerCase()).join(' ');
  return [bonito(no),bonito(ap.split('<'))].filter(Boolean).join(' ');
}
/* El nombre no lleva dígito de control: gana la lectura que más se repite (a igualdad, la más corta) */
function votar(lista){
  const n={};for(const x of lista)if(x)n[x]=(n[x]||0)+1;
  return Object.keys(n).sort((a,b)=>n[b]-n[a]||a.length-b.length)[0]||'';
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
      const f=fecha(b.slice(0,6),b[6]);      const esp=/^ESP/.test(let_(a.slice(2,5)));
      let doc='',okDoc=false;
      if(esp){ /* el DNI o NIE va en la zona opcional, detrás del número de soporte */
        for(let p=14;p<=17&&!doc;p++)doc=dniNie(a.slice(p,p+9));
        okDoc=!!doc;
        if(!doc)doc=a.slice(15,24).replace(/<+/g,'');
      }else{doc=a.slice(5,14).replace(/<+$/,'');okDoc=ctrl(a.slice(5,14))===+num(a[14])}
      if(okDoc||f.iso)res.push({tipo:'Documento',doc,nombre:nombre(c),fnac:f.iso,okDoc,okFnac:f.ok});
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
/* Foto → lienzo en gris, con el lado mayor limitado a 'max' */
function aGris(img,max){
  const k=Math.min(1,max/Math.max(img.width,img.height)),w=Math.round(img.width*k),h=Math.round(img.height*k);
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,w,h);
  const d=x.getImageData(0,0,w,h).data,g=new Uint8Array(w*h);
  for(let i=0;i<w*h;i++)g[i]=(d[4*i]*3+d[4*i+1]*6+d[4*i+2])/10;
  return {c,g,w,h,k};
}
/* Tinta = píxel claramente más oscuro que su entorno (aguanta sombras y fondos) */
function umbral(g,w,h,r,t){
  const S=new Float64Array((w+1)*(h+1)),o=new Uint8Array(w*h);
  for(let y=0;y<h;y++){let f=0;for(let x=0;x<w;x++){f+=g[y*w+x];S[(y+1)*(w+1)+x+1]=S[y*(w+1)+x+1]+f}}
  for(let y=0;y<h;y++){const a=Math.max(0,y-r),b=Math.min(h,y+r+1);
    for(let x=0;x<w;x++){const c=Math.max(0,x-r),d=Math.min(w,x+r+1);
      const m=(S[b*(w+1)+d]-S[a*(w+1)+d]-S[b*(w+1)+c]+S[a*(w+1)+c])/((b-a)*(d-c));
      o[y*w+x]=g[y*w+x]<m*t?1:0}}
  return o;
}
/* Une las letras vecinas y devuelve las manchas largas y finas: candidatas a renglón, con su inclinación */
function renglones(bin,w,h,salto){
  const u=new Uint8Array(w*h);
  for(const [dx,dy] of [[1,0],[0,1]]){ /* en horizontal y en vertical, por si la foto está girada */
    const L=dx?w:h,N=dx?h:w;
    for(let j=0;j<N;j++){let ult=-1e9;for(let i=0;i<L;i++){const p=dx?j*w+i:i*w+j;if(bin[p]){if(i-ult<=salto)for(let q=ult+1;q<=i;q++)u[dx?j*w+q:q*w+j]|=dx?1:2;u[p]|=dx?1:2;ult=i}}}
  }
  const res=[];
  for(const bit of [1,2]){
    const visto=new Uint8Array(w*h),pila=new Int32Array(w*h);
    for(let p=0;p<w*h;p++){
      if(!(u[p]&bit)||visto[p])continue;
      let n=0,sx=0,sy=0,sxx=0,syy=0,sxy=0,top=0;const px=[];pila[top++]=p;visto[p]=1;
      while(top){const q=pila[--top],x=q%w,y=q/w|0;n++;sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y;px.push(q);
        for(const v of [x>0?q-1:-1,x<w-1?q+1:-1,q-w,q+w])if(v>=0&&v<w*h&&!visto[v]&&(u[v]&bit)){visto[v]=1;pila[top++]=v}}
      if(n<150)continue;
      const cx=sx/n,cy=sy/n,a=sxx/n-cx*cx,b=sxy/n-cx*cy,c=syy/n-cy*cy,ang=.5*Math.atan2(2*b,a-c);
      const co=Math.cos(ang),si=Math.sin(ang);let u0=1e9,u1=-1e9,v0=1e9,v1=-1e9;
      for(const q of px){const x=q%w-cx,y=(q/w|0)-cy,s=x*co+y*si,t=y*co-x*si;if(s<u0)u0=s;if(s>u1)u1=s;if(t<v0)v0=t;if(t>v1)v1=t}
      const largo=u1-u0,alto=v1-v0;
      if(largo>Math.max(w,h)*.22&&largo/alto>9)res.push({cx:cx+co*(u0+u1)/2,cy:cy+si*(u0+u1)/2,ang,largo,alto});
    }
  }
  return res;
}
/* Agrupa renglones paralelos, de largo parecido y muy juntos (2 o 3): eso es la zona <<< */
function bloques(rs){
  const out=[];
  for(const a of rs){
    const co=Math.cos(a.ang),si=Math.sin(a.ang);
    const g=rs.filter(b=>{let d=Math.abs(a.ang-b.ang);d=Math.min(d,Math.PI-d);const dx=b.cx-a.cx,dy=b.cy-a.cy;
      return d<.07&&b.largo>a.largo*.85&&b.largo<a.largo*1.18&&Math.abs(dx*co+dy*si)<a.largo*.1&&Math.abs(dy*co-dx*si)<a.largo*.2});
    if(g.length<2)continue;
    const v=g.map(b=>(b.cy-a.cy)*co-(b.cx-a.cx)*si),v0=Math.min(...v),v1=Math.max(...v),m=(v0+v1)/2;
    const largo=Math.max(...g.map(b=>b.largo)),alto=v1-v0+a.alto;
    const bl={cx:a.cx-si*m,cy:a.cy+co*m,ang:a.ang,largo,alto,n:Math.min(g.length,3)};
    if(!out.some(o=>Math.hypot(o.cx-bl.cx,o.cy-bl.cy)<largo*.1))out.push(bl);
  }
  return out.sort((x,y)=>y.n*y.largo-x.n*x.largo).slice(0,3);
}
function localizar(img){
  const {g,w,h,k}=aGris(img,1100),res=[];
  for(const [r,t,salto] of [[12,.84,13],[20,.9,9],[9,.8,20]]){
    for(const b of bloques(renglones(umbral(g,w,h,r,t),w,h,salto)))
      if(!res.some(o=>Math.hypot(o.cx-b.cx/k,o.cy-b.cy/k)<o.largo*.08&&Math.abs(o.largo-b.largo/k)<o.largo*.08))
        res.push({cx:b.cx/k,cy:b.cy/k,ang:b.ang,largo:b.largo/k,alto:b.alto/k,n:b.n});
  }
  return res.sort((x,y)=>y.n-x.n||y.largo-x.largo).slice(0,4);
}
/* Recorta el bloque de la foto original, enderezado y ampliado */
function recorte(img,b,giro,ancho,binar){
  const W=b.largo*1.08,H=b.alto+b.largo*.05,k=ancho/W;
  const c=document.createElement('canvas');c.width=ancho;c.height=Math.max(40,Math.round(H*k));
  const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
  x.translate(c.width/2,c.height/2);x.scale(k,k);x.rotate(-b.ang+giro);x.translate(-b.cx,-b.cy);x.drawImage(img,0,0);
  if(binar){const d=x.getImageData(0,0,c.width,c.height),n=c.width*c.height,g=new Uint8Array(n);
    for(let i=0;i<n;i++)g[i]=(d.data[4*i]*3+d.data[4*i+1]*6+d.data[4*i+2])/10;
    const o=umbral(g,c.width,c.height,binar[0],binar[1]);
    for(let i=0;i<n;i++)d.data[4*i]=d.data[4*i+1]=d.data[4*i+2]=o[i]?0:255;
    x.putImageData(d,0,0)}
  return c;
}
/* Último recurso: la foto entera o su mitad baja */
function entera(img,y0,ancho){
  const c=document.createElement('canvas'),k=ancho/img.width;c.width=ancho;c.height=Math.round(img.height*(1-y0)*k);
  c.getContext('2d').drawImage(img,0,img.height*y0,img.width,img.height*(1-y0),0,0,c.width,c.height);return c;
}
const completo=r=>r&&r.okDoc&&r.okFnac&&r.nombre;
async function leerDocumento(file,progreso,ver){
  const img=await createImageBitmap(file,{imageOrientation:'from-image'});
  const w=await getMotor();
  const zonas=localizar(img),pruebas=[];
  for(const [an,bin] of [[1400,null],[1400,[30,.82]],[1100,[22,.86]],[1800,null]])
    for(const z of zonas.slice(0,4))for(const g of [0,Math.PI])pruebas.push(()=>recorte(img,z,g,an,bin));
  for(const [y,an] of [[.5,1600],[0,1800]])pruebas.push(()=>entera(img,y,an));
  let mejor=null,extra=0;const t0=Date.now(),nombres=[];
  for(let i=0;i<pruebas.length;i++){
    if(progreso)progreso(i+1,pruebas.length);
    const c=pruebas[i](),texto=(await w.recognize(c)).data.text,r=parseMRZ(texto);
    if(i===0&&ver)ver(c,zonas.length);
    if(r){nombres.push(r.nombre); /* se queda con lo mejor de cada intento: número y fecha que pasen la comprobación */
      if(!mejor)mejor=r;
      else{if(r.okDoc&&!mejor.okDoc){mejor.doc=r.doc;mejor.okDoc=true}
        if(r.okFnac&&!mejor.okFnac){mejor.fnac=r.fnac;mejor.okFnac=true}
        if(!mejor.fnac)mejor.fnac=r.fnac}
      if(ver)ver(c,zonas.length)}
    /* con número y fecha correctos, unas lecturas más para contrastar el nombre */
    if(completo(mejor)&&(++extra>4||nombres.filter(x=>x===votar(nombres)).length>=3))break;
    if(Date.now()-t0>30000)break;
  }
  img.close&&img.close();
  if(mejor)mejor.nombre=votar(nombres)||mejor.nombre;
  return mejor;
}
window.LectorDoc={leer:leerDocumento,parseMRZ};
})();
