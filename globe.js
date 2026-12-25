'use strict';
const $=id=>document.getElementById(id),canvas=$('globe'),ctx=$('layer').getContext('2d'),sky=$('stars').getContext('2d'),rad=Math.PI/180,clamp=(x,l,h)=>Math.min(h,Math.max(l,x)),wrap=x=>((x+540)%360+360)%360-180;
let W,H,X,Y,R,scale,zoom=1,lon=-34,lat=10,auto=true,showPins=true,drag=null,hover=null,selected=null,anim=null,dirty=true,markers=[],feed,paint,deadline=0;
function resize(){
 W=innerWidth;H=innerHeight;scale=Math.min(devicePixelRatio,1880/W);X=W/2;Y=H*.505;R=Math.min(W*(W<=900||W/H<=1.2?.455:.228),H*.354);
 for(const c of [canvas,$('layer'),$('stars')]){c.width=Math.round(W*scale);c.height=Math.round(H*scale)}
 sky.setTransform(scale,0,0,scale,0,0);ctx.setTransform(scale,0,0,scale,0,0);
 let seed=591;function rand(){seed=(seed*16807)%2147483647;return seed/2147483647}
 for(let i=0;i<3400;i++){const a=rand()*W,b=rand()*H,r=rand()**6*1.32+.2;sky.fillStyle='rgba(202,226,255,'+(.13+rand()*.73)+')';sky.fillRect(a,b,r,r);if(i%67===0){sky.fillStyle='#bde9ff88';sky.fillRect(a-2,b,6,.5);sky.fillRect(a,b-2,.5,6)}}
 dirty=true
}
resize();addEventListener('resize',resize);
function point(px,py){
 const x=(px-X)/(R*zoom),y=(Y-py)/(R*zoom),k=1-x*x-y*y;
 if(k< -1e-10)return null;
 const z=Math.sqrt(Math.max(0,k)),s=Math.sin(lat*rad),c=Math.cos(lat*rad);
 return [Math.asin(clamp(y*c+z*s,-1,1))/rad,wrap(lon+Math.atan2(x,z*c-y*s)/rad)]
}
function project(a,b){
 const p=a*rad,l=(b-lon)*rad,f=lat*rad,u=Math.cos(p),v=Math.sin(p),z=u*Math.cos(l);
 if(z*Math.cos(f)+v*Math.sin(f)<=0)return null;
 return [X+R*zoom*u*Math.sin(l),Y-R*zoom*(v*Math.cos(f)-z*Math.sin(f))]
}
function gpu(gl,img){
 const program=gl.createProgram();
 function add(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));gl.attachShader(program,s)}
 add(gl.VERTEX_SHADER,'attribute vec2 p; void main(){gl_Position=vec4(p,0.,1.);}');
 add(gl.FRAGMENT_SHADER,`precision highp float;
 uniform sampler2D earth;uniform vec3 view;uniform vec2 angle;
 void main(){
 vec2 p=(gl_FragCoord.xy-view.xy)/view.z;float d=length(p);
 if(d>1.0){float glow=.64*exp(-44.*(d-1.))+.2*exp(-8.*(d-1.));gl_FragColor=vec4(.13,.65,1.,glow);return;}
 float z=sqrt(max(0.,1.-dot(p,p)));float s=sin(angle.y),c=cos(angle.y);
 vec2 uv=vec2(fract(.5+(angle.x+atan(p.x,z*c-p.y*s))/6.2831853),.5-asin(clamp(p.y*c+z*s,-1.,1.))/3.14159265);
 vec3 rgb=texture2D(earth,uv).rgb;
 float light=dot(vec3(p,z),normalize(vec3(-.65,.46,.93)));
 vec3 color=pow(rgb,vec3(.85))*(.53+.72*max(0.,light))+vec3(.0,.055,.11);
 color+=vec3(.11,.48,.86)*pow(1.-z,3.)+vec3(.38,.71,.97)*pow(d,160.);
 gl_FragColor=vec4(color,1.);}`);
 gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('GL');
 gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 const pos=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
 gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
 for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
 let source=img;if(gl.getParameter(gl.MAX_TEXTURE_SIZE)<img.width){source=document.createElement('canvas');source.width=Math.min(4096,gl.getParameter(gl.MAX_TEXTURE_SIZE));source.height=source.width/2;source.getContext('2d').drawImage(img,0,0,source.width,source.height)}
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,source);
 const v=gl.getUniformLocation(program,'view'),a=gl.getUniformLocation(program,'angle');
 return ()=>{gl.viewport(0,0,canvas.width,canvas.height);gl.uniform3f(v,X*scale,(H-Y)*scale,R*zoom*scale);gl.uniform2f(a,lon*rad,lat*rad);gl.drawArrays(gl.TRIANGLES,0,3)}
}
function cpu(img){
 const tex=document.createElement('canvas');tex.width=2048;tex.height=1024;const t=tex.getContext('2d');t.drawImage(img,0,0,2048,1024);
 const src=t.getImageData(0,0,2048,1024).data,out=document.createElement('canvas');canvas.after(out);out.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none';canvas.style.opacity=0;
 return ()=>{const f=Math.min(1,540/(2*R));out.width=Math.round(W*f);out.height=Math.round(H*f);
 const c=out.getContext('2d'),im=c.createImageData(out.width,out.height);
 for(let j=0;j<out.height;j++)for(let i=0;i<out.width;i++){
 const a=point(i/f,j/f);if(!a)continue;const k=4*(j*out.width+i),ix=4*(Math.min(1023,Math.floor((90-a[0])/180*1024))*2048+Math.floor((a[1]+180)/360*2048));
 for(let b=0;b<3;b++)im.data[k+b]=src[ix+b]*1.1;im.data[k+3]=255}
 c.putImageData(im,0,0)}
}
const img=new Image();let limited=false;
img.onload=()=>{try{const gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:false,antialias:false});if(!gl)throw Error();paint=gpu(gl,img)}catch{limited=true;paint=cpu(img)}dirty=true};img.src='/terra.jpg';
function coord(a,b){return Math.abs(a).toFixed(3)+'° '+(a<0?'S':'N')+'   '+Math.abs(b).toFixed(3)+'° '+(b<0?'O':'L')}
function draw(){
 if(!paint)return;paint();ctx.clearRect(0,0,W,H);
 ctx.strokeStyle='#73d9ff47';ctx.lineWidth=1;ctx.beginPath();ctx.arc(X,Y,R*zoom+9,0,Math.PI*2);ctx.stroke();
 if(zoom<=1.1){ctx.save();ctx.translate(X,Y);for(let n=0;n<180;n++){ctx.rotate(Math.PI/90);ctx.fillStyle=n%5?'#76e0f565':'#88fafaac';ctx.fillRect(0,R*zoom+12,1,n%5?3:8)}ctx.restore()}
 if(showPins&&!selected)for(const [a,b,color] of markers){const p=project(a,b);if(!p)continue;ctx.fillStyle=color;ctx.strokeStyle='#071321';ctx.beginPath();ctx.arc(...p,Math.max(3,W/420),0,Math.PI*2);ctx.fill();ctx.stroke();ctx.strokeStyle=color+'88';ctx.beginPath();ctx.arc(...p,Math.max(6,W/215),0,Math.PI*2);ctx.stroke()}
 const pt=selected?[selected.a,selected.b]:hover?point(...hover):null;
 if(pt){let p=project(...pt);if(p){ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(...p,10,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#fff';ctx.fillRect(p[0]-2,p[1]-2,4,4)}}
 $('coords').textContent=coord(...(pt||[lat,lon]));
}
let last=0;
function loop(t){requestAnimationFrame(loop);if(t-last<(limited?110:32)||document.hidden)return;
 const delta=Math.min(100,t-last);last=t;
 if(anim){const x=clamp((t-anim.t)/1450,0,1),f=x*x*(3-2*x);
 lat=anim.lat+(selected.a-anim.lat)*f;lon=wrap(anim.lon+wrap(selected.b-anim.lon)*f);zoom=anim.z+(Math.max(4,anim.z)-anim.z)*f*f;dirty=true;if(x===1)anim=null}
 else if(auto&&!drag&&!selected){lon=wrap(lon+delta*.0013);dirty=true}
 if(dirty){draw();dirty=false}
}
requestAnimationFrame(loop);
function pause(b){auto=!b;$('pause').textContent=b?'▷ Girar':'Ⅱ Pausar'}
function reset(){if(selected){({lat,lon,zoom}=selected.before);pause(!selected.before.auto)}selected=anim=null;deadline=0;document.body.classList.remove('flying');$('destination').hidden=true;dirty=true}
function show(a,b,name,zone){
 reset();const s=selected={a,b,name,zone,before:{lon,lat,zoom,auto}};pause(true);hover=null;
 anim={lat,lon,z:zoom,t:performance.now()};document.body.classList.add('flying');$('destination').hidden=false;
 $('target').textContent=name||coord(a,b);$('weather').textContent='Consultando o clima…';$('zone').textContent=coord(a,b);$('stay').hidden=false;deadline=Date.now()+7500;clock();
 fetch('/clima/'+a.toFixed(5)+','+b.toFixed(5)).then(r=>r.json()).then(([temp,tz,at])=>{if(selected!==s)return;Object.assign(s,{temp,zone:tz||zone,at});clock()}).catch(()=>{if(selected===s){s.error=true;clock()}})
}
function maps(){if(!selected)return;const {a,b}=selected;deadline=0;location.assign('https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(a.toFixed(6)+','+b.toFixed(6)))}
function clock(){
 const d=new Date();document.querySelector('time').textContent=d.toLocaleTimeString('pt-BR');
 if(!selected)return;let {zone,temp,error,at}=selected;
 const status=temp!=null?temp.toLocaleString('pt-BR')+' °C':error?'Temperatura indisponível':'Consultando…';
 let local='';if(zone)try{local=d.toLocaleString('pt-BR',{timeZone:zone,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'shortOffset'})}catch{}
 $('weather').textContent=[status,local].filter(Boolean).join('  ·  ');
 $('zone').textContent=[zone?.replaceAll('_',' ')||'Fuso indisponível',at?'Open-Meteo · '+at.slice(11,16):'',coord(selected.a,selected.b)].filter(Boolean).join('   /   ');
 $('go').textContent=deadline?'Maps em '+Math.max(0,Math.ceil((deadline-Date.now())/1000))+' s ↗':'Abrir Maps ↗';
 if(deadline&&Date.now()>=deadline)maps()
}
setInterval(clock,500);clock();$('stay').onclick=()=>{deadline=0;$('stay').hidden=true;clock()};$('return').onclick=reset;$('go').onclick=maps;
addEventListener('pageshow',e=>{if(e.persisted)reset()});
$('pause').onclick=()=>pause(auto);
$('home').onclick=()=>{reset();lat=10;lon=-34;zoom=1;pause(false)};
$('pins').onclick=()=>{$('pins').setAttribute('aria-pressed',showPins=!showPins);dirty=true};
function magnify(m){zoom=clamp(zoom*m,.72,12);dirty=true}
$('plus').onclick=()=>magnify(1.3);$('minus').onclick=()=>magnify(1/1.3);
canvas.onwheel=e=>{e.preventDefault();if(!selected)magnify(e.deltaY>0?.88:1.14)};
canvas.onpointerdown=e=>{if(selected||e.button!==0)return;canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,lon,lat,moved:false}}
canvas.onpointermove=e=>{if(selected)return;hover=[e.clientX,e.clientY];dirty=true;if(!drag)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5)drag.moved=true;
 if(drag.moved){lon=wrap(drag.lon-dx/(R*zoom*rad));lat=clamp(drag.lat+dy/(R*zoom*rad),-90,90)}}
canvas.onpointerup=e=>{if(!drag)return;const p=point(e.clientX,e.clientY);if(p&&!drag.moved)show(...p);drag=null};
canvas.onpointercancel=()=>{drag=null};canvas.onpointerleave=()=>{hover=null;dirty=true};
const compact=()=>matchMedia('(max-width:900px),(max-aspect-ratio:6/5)').matches;
function label(){$('focus').textContent=compact()?(document.body.classList.contains('stats')?'Globo':'Dados'):(document.body.classList.contains('focus')?'Painéis':'Só globo')}
$('focus').onclick=()=>{document.body.classList.toggle(compact()?'stats':'focus');label()};label();addEventListener('resize',label);
$('fs').onclick=async()=>{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()};
$('about').onclick=()=>{$('info').hidden=false;if(selected)$('stay').click()};$('close').onclick=()=>$('info').hidden=true;
const input=document.querySelector('input'),results=$('results'),norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim(),countries=new Intl.DisplayNames(['pt-BR'],{type:'region'});
const catalog=places.map(([city,code,a,b,cap,z])=>{let country=code;try{country=countries.of(code)}catch{}return [norm(city),norm(country),city,country,a,b,cap,z]});
function clear(){results.replaceChildren();input.value=''}
function suggest(name,subtitle,a,b,z){const el=document.createElement('button');el.type='button';const note=document.createElement('small');note.textContent=subtitle;el.append(name,note);el.onclick=()=>{clear();input.blur();show(a,b,name,z)};results.append(el)}
input.oninput=()=>{results.replaceChildren();const text=norm(input.value);if(!text)return;
 const match=text.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
 if(match&&Math.abs(+match[1])<=90&&Math.abs(+match[2])<=180){suggest(coord(+match[1],+match[2]),'Coordenadas',+match[1],+match[2]);return}
 const hits=catalog.filter(([city,country,,,,,cap])=>city.startsWith(text)||(cap&&country.startsWith(text)));
 const score=r=>r[6]&&r[1]===text?3:r[0]===text?2:r[6]?1:0;
 for(const [,country,name,region,a,b,cap,z] of hits.sort((i,j)=>score(j)-score(i)).slice(0,7))suggest(name,region+(cap?' · capital':''),a,b,z);
 if(!hits.length){let msg=document.createElement('button');msg.type='button';msg.textContent='Tente outra cidade ou coordenadas';results.append(msg)}};
input.form.onsubmit=e=>{e.preventDefault();results.firstChild?.click()};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.search'))clear()});
addEventListener('keydown',e=>{if(e.key==='Escape'){clear();reset();$('info').hidden=true}});
const categories={'Wildfires':'Incêndios','Sea and Lake Ice':'Gelo','Volcanoes':'Vulcões','Severe Storms':'Tempestades','Floods':'Enchentes','Earthquakes':'Sismos','Landslides':'Deslizamentos','Dust and Haze':'Poeira','Snow':'Neve','Drought':'Secas'};
const format=t=>new Date(t).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
function list(box,items,nat){
 box.replaceChildren();
 for(const [at,title,type,b,a] of items.slice(0,4)){
 const el=document.createElement('button');el.className=nat?'ev nat':'ev';el.innerHTML='<em></em><span><b></b><small></small></span>';
 el.title=title;el.querySelector('b').textContent=title;el.querySelector('em').textContent=nat?'◎':'M '+type.toFixed(1);
 el.querySelector('small').textContent=(nat?(categories[type]||type)+' · ':'')+format(at);el.onclick=()=>show(a,b,title);box.append(el)}
 if(!items.length)box.textContent='Sem registros nesta janela.'
}
function report({usgs:u,nasa:n}){
 const sort=x=>x.items.sort((a,b)=>new Date(b[0])-new Date(a[0]));const qu=sort(u),na=sort(n);
 markers=[...na.map(r=>[r[4],r[3],'#65ffde']),...qu.map(r=>[r[4],r[3],'#ffb446'])];dirty=true;
 $('count').textContent=qu.length;$('peak').textContent=qu.length?Math.max(...qu.map(r=>r[2])).toFixed(1):'—';
 const bins=Array(24).fill(0);for(const [t] of qu)bins[clamp(23-Math.floor((u.at-t)/3600000),0,23)]++;
 $('bars').replaceChildren();bins.forEach((v,i)=>{const bar=document.createElement('i');bar.style.height=(v*100/Math.max(...bins,1))+'%';bar.title=format(u.at-(24-i)*3600000)+' · '+v+' eventos';$('bars').append(bar)});
 list($('quakes'),qu,false);list($('events'),na,true);
 const count=new Map();for(const r of na){const key=categories[r[2]]||r[2];count.set(key,(count.get(key)||0)+1)}
 const cat=[...count].sort((a,b)=>b[1]-a[1]);if(cat.length>5)cat.push(['Outros',cat.splice(4).reduce((s,r)=>s+r[1],0)]);
 let k=0,parts=[];document.querySelector('.legend').replaceChildren();cat.forEach(([name,v],i)=>{let c=['#62eed3','#63aaff','#ffa368','#d7a4ff','#f4de8e'][i];parts.push(c+' '+k+'% '+(k+=100*v/na.length)+'%');const row=document.createElement('div');row.className='key';row.innerHTML='<i></i><span></span><b></b>';row.firstChild.style.background=c;row.children[1].textContent=name;row.lastChild.textContent=v;document.querySelector('.legend').append(row)});
 document.querySelector('.donut').style.background=parts.length?'conic-gradient('+parts.join(',')+')':'#223';document.querySelector('.donut b').textContent=na.length;
 const info=v=>(v.cached?'cópia salva · ':'')+format(v.at);
 $('stamp').textContent='USGS '+info(u)+'   /   NASA '+info(n);$('qt').textContent=info(u);$('et').textContent=info(n)
}
async function update(){try{const r=await fetch('/feeds'),v=await r.json();if(JSON.stringify(v)!==feed){report(v);feed=JSON.stringify(v)}}catch{$('stamp').textContent='Sem conexão local · reabra o aplicativo';feed=null}}
update();setTimeout(update,5000);setInterval(update,60000)
