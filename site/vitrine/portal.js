// © 2026 GK Soluções Empresariais LTDA (CNPJ 60.180.675/0001-91) · Todos os direitos reservados. Veja LICENSE e AUTORIA.md.
(()=>{
'use strict';
const {products,plans}=JSON.parse(document.getElementById('catalogo-jarvis').textContent);
const $=id=>document.getElementById(id);
const all=sel=>Array.from(document.querySelectorAll(sel));
const order=[4,5,7,3,0,1,2,6,8,9];
const colors=['#69eacf','#87afff','#bc98ff','#ffb266','#5cf3dc','#79c5ff','#93ecaa','#e3a7ff','#ffbb86','#83d2ff'];
const icon=i=>'<span class="icon" style="--ic:'+colors[i]+'">'+products[i].icon+'</span>';
const focusProducts=order.slice(0,4);
const sectors=['Conferência fiscal','Pesquisa contábil','Gestão de equipes','Lucro por pedido'];
const descriptions=['Produção, custos e estoque da indústria','Vendas, estoque, caixa e notas fiscais','Prazos e documentos dos clientes','Repasses e margem por marketplace','Conferência de IBS e CBS por item','Roteiros e referências contábeis','Indicadores econômicos e câmbio','Avaliação e desenvolvimento de equipes','Exames, treinamentos e EPIs','Orçamentos, agenda e recebimentos'];
const stories=all('.story'), artwork=all('.visual');
$('chapters').innerHTML=focusProducts.map((i,k)=>{
  const p=products[i];
  stories[k].querySelector('.kicker').insertAdjacentHTML('afterbegin',p.icon);
  return '<a class="track" style="--ic:'+colors[i]+'" href="#pratica" data-show="'+i+'">'+icon(i)+'<div><strong><span>Jarvis </span>'+p.name+'</strong><small>'+sectors[k]+'</small></div></a>';
}).join('');
$('logins').innerHTML=order.map(i=>'<a class="flex" href="'+products[i].login+'">'+icon(i)+products[i].name+'</a>').join('');
$('enter').onclick=()=>$('access').showModal();$('close').onclick=()=>$('access').close();
$('access').onclick=e=>{if(e.target!==e.currentTarget)return;const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close()};
function menu(open){$('links').classList.toggle('open',open);$('menu').setAttribute('aria-expanded',open)}
$('menu').onclick=()=>menu(!$('links').classList.contains('open'));
document.addEventListener('click',e=>{if(!$('menu').contains(e.target))menu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('links').classList.contains('open')){menu(false);$('menu').focus()}});

// Quatro cenas, em um único relógio. A aba em segundo plano não consome quadros.
const tracks=all('.track'), stage=$('stage'), sky=$('sky'), ctx=sky.getContext('2d');
const media=matchMedia('(prefers-reduced-motion: reduce)');
const duration=7600;
let paused=media.matches,visible=true,frame=0,previous=0,elapsed=0,idx=-1;
let w=0,h=0,cx,cy,scale;
const palette=[[49,218,248],[87,135,255],[198,102,255],[255,128,40]];
let seed=712;
function rand(){seed=(seed*16807)%2147483647;return seed/2147483647}
const particles=Array.from({length:190},()=>[rand(),rand(),rand(),rand()]);
function resize(){
  if(!ctx)return;
  w=sky.clientWidth;h=sky.clientHeight;
  const ratio=Math.min(1.35,devicePixelRatio||1,1580/Math.max(w,1));
  sky.width=Math.round(w*ratio);sky.height=Math.round(h*ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  const a=sky.getBoundingClientRect(),b=document.querySelector('.art').getBoundingClientRect();
  cx=b.left-a.left+b.width/2;cy=b.top-a.top+b.height/2;scale=b.width;
  render(elapsed);
}
function paint(t,f){
  if(!ctx||!w||!h)return;
  const phone=w<=740;
  const blend=Math.min(1,f*8),rgb=palette[idx].map((v,i)=>Math.round(v*blend+palette[(idx+3)%4][i]*(1-blend)));
  const light=a=>'rgba('+rgb.join(',')+','+a+')';
  ctx.clearRect(0,0,w,h);
  ctx.globalCompositeOperation='lighter';
  const halo=ctx.createRadialGradient(cx,cy,0,cx,cy,scale*.88);
  halo.addColorStop(0,light(.19));halo.addColorStop(.49,light(.073));halo.addColorStop(1,light(0));
  ctx.fillStyle=halo;ctx.fillRect(0,0,w,h);
  const {sin,cos,PI}=Math;
  // Nuvem de partículas em planos de profundidade diferentes.
  for(const [a,b,z,q] of particles){
    const x=((a+t*(.006+.008*z))%1)*w;
    const y=(b*h+sin(t*.54+q*8)*13);
    if(phone?y<cy-scale*.58:(x<cx-scale*.6&&y<h*.78))continue;
    const intensity=(.55+.45*sin(t*1.7+q*21))*z;
    ctx.fillStyle=light(.7*intensity);ctx.fillRect(x,y,.6+z*1.45,.6+z*1.45);
  }
  // Faixa de luz ondulante. Os pontos usam a mesma curva dos fios.
  const n=phone?24:44,segments=phone?52:105;
  const field=(x,v)=>{
    const p=(x-cx)/scale;
    const bend=sin(3.1*p+t*.6+v*.62);
    const up=phone?-.34*p:Math.min(.42,-.37*p);
    const path=.31+.14*bend+up+.11*cos(4*p-t*.78-v*.95);
    const depth=1+.10*v*cos(3*p+t*.55);
    return cy+scale*(path+v*(.09+.088*sin(4*p-.73*t)))/depth
  };
  const gradient=ctx.createLinearGradient(0,0,w,0);
  gradient.addColorStop(0,light(.48));gradient.addColorStop(.26,light(.15));gradient.addColorStop(.7,light(.37));gradient.addColorStop(1,light(.73));
  ctx.strokeStyle=gradient;
  for(let k=0;k<n;k++){
    const v=2*k/(n-1)-1;
    ctx.beginPath();ctx.globalAlpha=.16+.33*(1-Math.abs(v));ctx.lineWidth=k%11===0?1.6:.7;
    for(let j=0;j<=segments;j++){
      const x=j*w/segments,y=field(x,v);
      if(j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)
    }
    ctx.stroke()
  }
  ctx.globalAlpha=1;
  const spark=(x,y,r,opacity)=>{
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,'rgba(235,255,255,'+opacity+')');g.addColorStop(.15,light(opacity*.76));g.addColorStop(1,light(0));
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r)
  };
  for(let k=0;k<(phone?60:140);k++){
    const [a,b,z,q]=particles[k],x=w*((a+t*(.053+.05*q))%1),y=field(x,2*b-1)+(z-.5)*30;
    if(y>h||y<0)continue;
    if(k%17===0)spark(x,y,5+z*6,.8);
    else{ctx.fillStyle=light(.28+.7*z);ctx.fillRect(x,y,1.2+z,1.2+z)}
  }
  // Trajetória orbital projetada sobre o plano inclinado de cada produto.
  for(let j=0;j<3;j++){
    const angle=t*(.68+j*.12)+j*PI*.74,tilt=[-.4,.17,-.18,-.55][idx];
    const r=.58+j*.047;
    for(let k=0;k<62;k++){
      const a=angle-k*.011,depth=1+sin(a)*.12;
      const x=scale*r*cos(a)/depth,y=scale*.38*sin(a)/depth;
      const sx=cx+x*cos(tilt)-y*sin(tilt),sy=cy+x*sin(tilt)+y*cos(tilt);
      if(!k)spark(sx,sy,phone?6:12,.95);
      else{ctx.fillStyle=light(.7*(1-k/62));ctx.fillRect(sx,sy,2,1.4)}
    }
  }
  ctx.globalCompositeOperation='source-over'
}
// Leva a demonstração do Reforma ao XML fictício, mantendo os endereços dos outros produtos.
function demonstracao(p){
  if(p.slug!=='reforma-tributaria')return p.demo;
  return p.demo+'&guia=nota';
}
function render(ms){
  const cur=Math.floor(ms/duration)%4,phase=(ms%duration)/duration;
  if(cur!==idx){
    idx=cur;
    const product=products[focusProducts[idx]];
    $('heroTrial').href=demonstracao(product);
    $('heroTrial').textContent=product.slug==='reforma-tributaria'?'Conferir nota de exemplo':'Testar '+product.name;
    [stories,artwork,tracks].forEach(group=>group.forEach((el,i)=>el.classList.toggle('current',idx===i)));
    stage.style.setProperty('--accent',colors[focusProducts[idx]]);
    stage.style.setProperty('--end',['#73caff','#a9b5ff','#ffb3ee','#ff915f'][idx])
  }
  tracks[idx].style.setProperty('--progress',phase);
  paint(ms/1000,ms<900?1:phase)
}
function tick(now){
  frame=0;
  if(!previous)previous=now;
  if(now-previous>=1000/40){
    elapsed+=now-previous;previous=now;render(elapsed)
  }
  frame=requestAnimationFrame(tick)
}
function sync(){
  cancelAnimationFrame(frame);previous=0;
  if(!paused&&visible&&!held&&!document.hidden&&!$('access').open)frame=requestAnimationFrame(tick);
}
let held=false;
function holdTrial(){
  const a=$('heroTrial');
  held=a.matches(':focus')||a.matches(':hover');sync()
}
for(const type of ['mouseenter','mouseleave','focus','blur'])$('heroTrial').addEventListener(type,holdTrial);
const watch=new IntersectionObserver(([e])=>{visible=e.isIntersecting;sync()},{threshold:.12});
watch.observe(stage);
function playback(stop){
  paused=stop;
  document.body.classList.toggle('running',!stop);
  const label=stop?'Reproduzir apresentação':'Pausar apresentação';
  $('motion').title=label;$('motion').setAttribute('aria-label',label);
  $('motion').innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+(stop?'<path d="M6 4v16l13-8Z" fill="currentColor"/>':'<path d="M8 5v14M16 5v14" stroke-width="3.5"/>')+'</svg>';
  render(elapsed);sync()
}
$('motion').onclick=()=>playback(!paused);
media.addEventListener('change',()=>playback(media.matches));
document.addEventListener('visibilitychange',sync);
$('enter').addEventListener('click',sync);$('access').addEventListener('close',sync);
new ResizeObserver(resize).observe($('show'));
resize();playback(paused);

// O coração usa o mesmo conjunto de produtos e endereços do catálogo.
const wheel=[0,4,5,7,3,1,2,6,8,9];
const profiles=[
  ['O coração do Jarvis.','Do chão de fábrica à entrega, o ERP Core reúne produção, estoque, qualidade e custos. Compare o que você planejou com o que cada lote realmente custou.','Nossa visão para o Core é reunir, em um só lugar, as informações dos outros nove sistemas.'],
  ['Da venda ao caixa.','Registre o pedido, consulte o estoque e emita a nota. Quando o pagamento entrar, confira o recebimento no extrato bancário.','O ponto de venda também funciona sem internet.'],
  ['Cada cliente no prazo.','Organize contabilidade, escrita fiscal e folha por cliente. Veja qual documento falta, quem responde pela tarefa e quando ela vence.','O cliente envia documentos pelo portal e acompanha o protocolo.'],
  ['Quanto ficou para a loja?','Confira o repasse de cada venda no Mercado Livre, na Shopee e no Magalu. Entenda o peso das tarifas e do frete na sua margem.','Compare o resultado por pedido, anúncio e canal.'],
  ['Do erro à correção.','Antes de emitir ou depois de receber uma NF-e, localize divergências de IBS e CBS. Veja os campos identificados em destaque no XML e os itens marcados no DANFE.','O relatório de correção mostra o que precisa de revisão.'],
  ['A norma por trás do lançamento.','Pesquise uma operação em linguagem contábil. Veja o roteiro com débito, crédito e exemplo, junto da referência que fundamenta a escolha.','A busca reconhece sinônimos e leva você ao texto oficial do CPC.'],
  ['O cenário da próxima compra.','Acompanhe dólar, inflação e juros nas fontes oficiais. Simule o impacto de uma mudança de câmbio antes de negociar com o fornecedor.','Crie alertas para os indicadores que afetam os seus custos.'],
  ['O próximo passo de cada pessoa.','Transforme o feedback em um plano de desenvolvimento. Combine metas, defina prazos e acompanhe a evolução da equipe nas conversas individuais.','Reúna avaliações, trilhas de aprendizagem e planos de carreira.'],
  ['Proteção no dia a dia.','Veja quais exames ocupacionais vencem primeiro. Acompanhe os treinamentos obrigatórios e registre a entrega de equipamentos de proteção.','A equipe pode assinar a ficha de EPI pelo celular.'],
  ['Do orçamento ao Pix.','Envie o orçamento por link, agende o serviço e emita o recibo. Veja o que ainda falta receber e como fechou o caixa do mês.','Acompanhe também o DAS e o limite anual de faturamento.']
];
const points=[[50,43],[26,25],[42,30],[58,30],[74,25],[77,44],[66,58],[50,70],[34,58],[23,44]];
const sprites=['0 0','50% 0','100% 0','','','','0 100%','','50% 100%','100% 100%'];
const ids=['core','erp','escritorio','ecommerce','reforma','normas','economia','pessoas','seguranca','mei'];
const pulseSection=$('pratica');
$('nodes').innerHTML=wheel.map((i,k)=>{
  const [x,y]=points[k], name='Jarvis '+products[i].name;
  return '<button class="node node-'+ids[i]+'" style="--x:'+x+'%;--y:'+y+'%;--color:'+colors[i]+';--pos:'+sprites[i]+'" title="'+name+'" aria-label="'+name+'" aria-controls="slides"><span class="orb"></span>'+(i===0?'<b>ERP Core</b>':'')+'</button>'
}).join('');
$('wires').innerHTML=points.slice(1).map(([x,y],n)=>{
  const d='M50 43 C'+(50+(x-50)*.15)+' '+(43+(y-43)*.7)+' '+(50+(x-50)*.75)+' '+(43+(y-43)*.2)+' '+x+' '+y;
  return '<g style="--color:'+colors[wheel[n+1]]+';--d:'+(-n*.18)+'s"><path d="'+d+'"/><path class="charge" pathLength="100" d="'+d+'"/></g>'
}).join('');
$('slides').innerHTML=wheel.map(i=>{
  const name='Jarvis '+products[i].name,[title,summary,detail]=profiles[i];
  return '<article class="slide" style="--color:'+colors[i]+'"><div class="kicker">'+products[i].icon+name+'</div><h2>'+title+'</h2><p>'+summary+'</p><p class="future">'+detail+'</p><a href="'+products[i].href+'">Conhecer o '+name+'</a><a href="#planos" data-price="'+i+'">Ver preços</a></article>'
}).join('');
const nodes=all('.node'),slides=all('.slide'),wires=all('#wires g');
const play=$('play');
let playing=!media.matches,inView=false,progress=0,position=0,since=0,cycle;
function runWheel(){
  clearTimeout(cycle);
  const active=inView&&playing&&!document.hidden&&!$('access').open;
  pulseSection.classList.toggle('beating',active);
  if(!active)return;
  since=performance.now();
  const step=()=>{
    const now=performance.now();
    progress+=(now-since)/(position?8800:12500);
    since=now;
    if(progress>=1){selectProduct(position+1);return}
    $('timeline').style.setProperty('--fraction',progress);
    cycle=setTimeout(step,75)
  };
  step()
}
function selectProduct(n,manual=false){
  position=(n+wheel.length)%wheel.length;
  progress=0;
  pulseSection.style.setProperty('--tone',colors[wheel[position]]);
  pulseSection.classList.toggle('coreNow',position===0);
  nodes.forEach((b,k)=>{
    b.setAttribute('aria-pressed',String(k===position));
    slides[k].hidden=k!==position;
    if(k)wires[k-1].classList.toggle('lit',position===k||position===0)
  });
  $('timeline').style.setProperty('--fraction',0);
  $('count').textContent=(position+1)+' / '+wheel.length;
  if(manual)setPlay(false);else runWheel()
}
function setPlay(value){
  playing=value;
  const label=playing?'Pausar roleta':'Reproduzir roleta';
  play.setAttribute('aria-label',label);play.title=label;
  play.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+(playing?'<path d="M8 5v14M16 5v14" stroke-width="3.5"/>':'<path d="M6 4v16l13-8Z" fill="currentColor"/>')+'</svg>';
  $('slides').setAttribute('aria-live',playing?'off':'polite');runWheel()
}
$('back').onclick=()=>selectProduct(position-1,true);
$('next').onclick=()=>selectProduct(position+1,true);
play.onclick=()=>setPlay(!playing);
nodes.forEach((b,k)=>b.onclick=()=>selectProduct(k,true));
tracks.forEach(b=>b.addEventListener('click',()=>{selectProduct(wheel.indexOf(+b.dataset.show));setPlay(!media.matches)}));
all('a[href="#pratica"]:not(.track)').forEach(a=>a.addEventListener('click',()=>{selectProduct(0);setPlay(!media.matches)}));
pulseSection.addEventListener('keydown',e=>{
  if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
  e.preventDefault();selectProduct(position+(e.key==='ArrowLeft'?-1:1),true);nodes[position].focus({preventScroll:true})
});
let origin;
pulseSection.addEventListener('touchstart',e=>{origin=e.touches[0]},{passive:true});
pulseSection.addEventListener('touchend',e=>{
  if(!origin)return;
  const dx=e.changedTouches[0].clientX-origin.clientX,dy=e.changedTouches[0].clientY-origin.clientY;
  if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.6)selectProduct(position+(dx<0?1:-1),true);
  origin=null
},{passive:true});
$('slides').addEventListener('focusin',()=>setPlay(false));
$('slides').addEventListener('pointerdown',()=>setPlay(false));
media.addEventListener('change',()=>setPlay(!media.matches));
document.addEventListener('visibilitychange',runWheel);
$('access').addEventListener('close',runWheel);$('enter').addEventListener('click',runWheel);
new IntersectionObserver(([e])=>{inView=e.intersectionRatio>=.35;runWheel()},{threshold:[0,.35]}).observe(pulseSection);
setPlay(playing);selectProduct(0);

// A tabela mensal e a anual têm uma única fonte. O total publicado do ano é o valor cobrado.
let selected=4,annual=false,office=false;
const reais=value=>'R$ '+value.toLocaleString('pt-BR',{minimumFractionDigits:Number.isInteger(value)?0:2,maximumFractionDigits:2});
const toNumber=str=>Number(str.replaceAll('.','').replace(',','.'));
$('choose').innerHTML=order.map(i=>'<button style="--ic:'+colors[i]+'" data-id="'+i+'">'+icon(i)+products[i].name+'</button>').join('');
$('mobileProducts').innerHTML=order.map(i=>'<option value="'+i+'">Jarvis '+products[i].name+'</option>').join('');
function updateOffers(keep=false){
  const p=products[selected],both=[4,7,8].includes(selected);
  const available=plans.filter(x=>x.id===selected&&(!both||(x.group==='escritorio')===office));
  const expanded=keep?all('#rates details[open]').map(x=>x.dataset.key):[];
  $('planos').style.setProperty('--tone',colors[selected]);
  $('mobileProducts').value=selected;
  all('#choose button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.id===selected));
  all('#billing button').forEach(b=>b.setAttribute('aria-pressed',annual===(b.dataset.bill==='year')));
  $('audience').hidden=!both;
  all('#audience button').forEach(b=>b.setAttribute('aria-pressed',office===(b.dataset.target==='office')));
  $('prodLogo').innerHTML=icon(selected);$('name').textContent='Jarvis '+p.name;
  $('segment').textContent=descriptions[selected];$('testProduct').href=demonstracao(p);
  $('terms').textContent=annual?'Pagamento único por 12 meses':'Pagamento mensal';
  $('announcement').textContent='Jarvis '+p.name+' · '+(annual?'Anual':'Mensal')+' · '+available.length+' '+(available.length===1?'plano':'planos');
  $('rates').innerHTML=available.map(item=>{
    const total=toNumber(item.annual),saving=toNumber(item.price)*12-total;
    const priceHtml=annual?'<strong>R$ '+item.annual+' <small>/ ano</small></strong><span>≈ '+reais(total/12)+'/mês</span>':'<strong>R$ '+item.price+' <small>/ mês</small></strong>';
    const extra=item.options.length?'<div class="extras"><b>Opcionais à parte</b>'+item.options.map(opt=>'<p>'+opt[annual?1:0].replace('Opcional: ','')+'</p>').join('')+'</div>':'';
    return '<details data-key="'+item.key+'" '+(expanded.includes(item.key)||available.length===1?'open':'')+'><summary><span class="tier">'+item.name+'<small>'+item.volume+'</small></span><span class="value">'+priceHtml+(annual?'<small>Economia de '+reais(saving)+'</small>':'')+'</span></summary><div class="benefits"><p>'+item.info+'</p><ul>'+item.features.map(f=>f.endsWith(':')?'<li class="subhead">'+f.slice(0,-1)+'</li>':'<li>'+f+'</li>').join('')+'</ul>'+extra+'<a class="btn primary" href="'+item.contact+'">Falar sobre o plano '+item.name+'</a></div></details>'
  }).join('');
}
function openPrice(i){selected=i;office=false;updateOffers()}
all('#choose button').forEach(b=>b.onclick=()=>openPrice(+b.dataset.id));
$('mobileProducts').onchange=e=>openPrice(+e.target.value);
all('#billing button').forEach(b=>b.onclick=()=>{annual=b.dataset.bill==='year';updateOffers(true)});
all('#audience button').forEach(b=>b.onclick=()=>{office=b.dataset.target==='office';updateOffers()});
all('[data-price]').forEach(a=>a.onclick=()=>openPrice(+a.dataset.price));
all('a[href="#titular"]').forEach(a=>a.onclick=()=>{$('titular').open=true});
if(location.hash==='#titular')$('titular').open=true;
// Também aceita os links compartilhados antes da unificação dos preços.
function destino() {
  const hash=location.hash.slice(1);
  const antigo={produtos:'pratica',sistemas:'pratica',resolve:'pratica',precos:'planos',faq:'duvidas'};
  if (Object.hasOwn(antigo,hash)) location.replace('#'+antigo[hash]);
  if (hash==='academia') location.replace(products[0].base+'academia/');
  if (hash.startsWith('planos/')) {
    const id=products.findIndex(p=>p.slug===hash.slice(7));
    if (id>=0) openPrice(id);
    $('planos').scrollIntoView({behavior:'instant'});
  }
}
addEventListener('hashchange',destino);
destino();
updateOffers();
const secureObserver=new IntersectionObserver(([e])=>{
  if(e.isIntersecting){$('protecao').classList.add('reached');secureObserver.disconnect()}
},{threshold:.12});
secureObserver.observe($('protecao'));

})();
