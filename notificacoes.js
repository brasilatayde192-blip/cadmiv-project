'use strict';
(()=>{
 const caixa=document.getElementById('notificacoes-renovacao');if(!caixa)return;
 const mensagem=document.getElementById('notificacoes-situacao'),ativar=document.getElementById('notificacoes-ativar'),desativar=document.getElementById('notificacoes-desativar'),testar=document.getElementById('notificacoes-testar');
 const autorizar=document.getElementById('notificacao-autorizar'),recusar=document.getElementById('notificacao-recusar');
 let config,assinatura,registro,ocupado=false,pronta=false,autorizada=false;
 function botoes(ativa){autorizada=ativa;if(ativa)autorizar.checked=true;ativar.hidden=ativa||!autorizar.checked||!pronta;desativar.hidden=!ativa;testar.hidden=!ativa;}
 function travar(valor){ocupado=valor;for(const botao of [ativar,desativar,testar])botao.disabled=valor;for(const escolha of [autorizar,recusar])escolha.disabled=valor||!pronta;}
 async function requisitar(caminho,body,method){
  const r=await fetch(caminho,body===undefined?{cache:'no-store'}:{method:method||'POST',headers:{'Content-Type':'application/json','X-CADMIV':'1'},body:JSON.stringify(body)});
  const dados=await r.json();if(!r.ok)throw Error(dados.erro||'Não foi possível concluir a autorização de notificações.');return dados;
 }
 function chavePublica(valor){const base=atob(valor.replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(base,c=>c.charCodeAt(0));}
 async function iniciar(){
  if(!window.isSecureContext||!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)){
   mensagem.textContent='A notificação não está disponível neste navegador. No iPhone, adicione o ícone à Tela de Início e abra a CADMIV por ele. O aviso na Área do Cliente continua disponível.';return;
  }
  try{
   config=await requisitar('/api/me/notificacoes/config');
   if(!config.habilitado){mensagem.textContent='A notificação de renovação ainda está em preparação. O aviso na Área do Cliente continua disponível.';return;}
   registro=await navigator.serviceWorker.getRegistration('/');assinatura=await registro?.pushManager.getSubscription();
   const ativa=Notification.permission==='granted'&&assinatura&&(await requisitar('/api/me/notificacoes/conferir',{endpoint:assinatura.endpoint})).ativa;
   pronta=true;travar(false);botoes(!!ativa);
   mensagem.textContent=ativa?'O envio do aviso está autorizado neste aparelho.':Notification.permission==='denied'?'O celular está bloqueando o recebimento. Libere a permissão nas configurações do navegador para ativar a notificação.':'Selecione uma das opções acima.';
  }catch{pronta=false;travar(false);mensagem.textContent='Não foi possível conferir a notificação. Atualize a página após entrar na conta.';}
 }
 ativar.addEventListener('click',async()=>{
  if(ocupado||!pronta||!autorizar.checked)return;travar(true);
  try{
   // A permissão é pedida somente neste gesto explícito, nunca na abertura da página.
   const permissao=await Notification.requestPermission();
   if(permissao!=='granted'){mensagem.textContent='A permissão não foi concedida. O aviso na Área do Cliente continua disponível.';return;}
   await navigator.serviceWorker.register('/cadmiv-push-sw.js',{scope:'/'});registro=await navigator.serviceWorker.ready;
   assinatura=await registro.pushManager.getSubscription();
   if(assinatura?.options.applicationServerKey){
    const antiga=new Uint8Array(assinatura.options.applicationServerKey),nova=chavePublica(config.chave_publica);
    if(antiga.length!==nova.length||antiga.some((n,i)=>n!==nova[i])){await assinatura.unsubscribe();assinatura=null;}
   }
   assinatura??=await registro.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:chavePublica(config.chave_publica)});
   await requisitar('/api/me/notificacoes',{assinatura:assinatura.toJSON(),consentimento:true,versao:'2026-12-10'});
   botoes(true);mensagem.textContent='O envio do aviso está autorizado neste aparelho. O lembrete informará o vencimento do Cartão Digital.';
  }catch{mensagem.textContent='Não foi possível ativar. Confira a permissão e a conexão. Se este aparelho foi usado por outra conta, desative a autorização nas configurações do navegador e tente novamente.';}
  finally{travar(false);}
 });
 async function desativarEscolha(){
  if(ocupado)return;travar(true);
  try{
   if(assinatura){await requisitar('/api/me/notificacoes',{endpoint:assinatura.endpoint},'DELETE');try{await assinatura.unsubscribe();}catch{}}
   assinatura=null;recusar.checked=true;botoes(false);mensagem.textContent='Você optou por não receber o aviso neste aparelho. O aviso na Área do Cliente continua disponível.';
  }catch{if(autorizada)autorizar.checked=true;mensagem.textContent='Não foi possível confirmar a escolha. Confira a conexão e tente novamente.';}
  finally{travar(false);}
 }
 desativar.addEventListener('click',desativarEscolha);
 autorizar.addEventListener('change',()=>{
  if(ocupado||!pronta)return;botoes(autorizada);
  if(!autorizada)mensagem.textContent='Toque em “Ativar notificação” e permita o recebimento quando o celular perguntar.';
 });
 recusar.addEventListener('change',()=>{
  if(ocupado||!pronta)return;void desativarEscolha();
 });
 testar.addEventListener('click',async()=>{
  if(ocupado||!assinatura)return;travar(true);
  try{const d=await requisitar('/api/me/notificacoes/testar',{endpoint:assinatura.endpoint});mensagem.textContent=d.mensagem;}
  catch(e){mensagem.textContent=e.message;}
  finally{travar(false);}
 });
 void iniciar();
})();
