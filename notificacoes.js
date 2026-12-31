'use strict';
(()=>{
 const caixa=document.getElementById('notificacoes-renovacao');if(!caixa)return;
 const mensagem=document.getElementById('notificacoes-situacao'),ativar=document.getElementById('notificacoes-ativar'),desativar=document.getElementById('notificacoes-desativar');
 const autorizar=document.getElementById('notificacao-autorizar'),recusar=document.getElementById('notificacao-recusar');
 let config,assinatura,registro,ocupado=false,pronta=false,autorizada=false,disponivel=false,preferencia=null;
 function botoes(){
  autorizar.checked=preferencia==='sim'||(preferencia===null&&autorizada);recusar.checked=preferencia==='nao';
  ativar.hidden=!disponivel||preferencia==='nao'||!autorizar.checked||autorizada;
  desativar.hidden=!disponivel||preferencia==='nao'||!autorizada;
 }
 function travar(valor){ocupado=valor;for(const botao of [ativar,desativar])botao.disabled=valor;for(const escolha of [autorizar,recusar])escolha.disabled=valor||!pronta;}
 async function requisitar(caminho,body,method){
  const r=await fetch(caminho,body===undefined?{cache:'no-store'}:{method:method||'POST',headers:{'Content-Type':'application/json','X-CADMIV':'1'},body:JSON.stringify(body)});
  const dados=await r.json();if(!r.ok)throw Error(dados.erro||'Não foi possível concluir a autorização de notificações.');return dados;
 }
 function chavePublica(valor){const base=atob(valor.replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(base,c=>c.charCodeAt(0));}
 function situacao(){
  if(preferencia==='nao')return 'Sua escolha está registrada: não receber avisos de renovação por e-mail nem por notificação nos aparelhos. O aviso na Área do Cliente continua disponível.';
  if(autorizada)return 'O envio do aviso está autorizado neste aparelho. Você pode alterar sua escolha acima.';
  if(!config.habilitado)return (preferencia==='sim'?'Sua escolha de receber os avisos está registrada. ':'')+'A notificação no aparelho ainda está em preparação. O aviso na Área do Cliente continua disponível.';
  if(!disponivel)return (preferencia==='sim'?'Sua escolha de receber os avisos está registrada. ':'')+'Para receber no iPhone, adicione o ícone à Tela de Início e abra a CADMIV por ele. Neste navegador, a notificação no aparelho não está disponível.';
  if(Notification.permission==='denied')return 'Sua preferência está registrada, mas este aparelho bloqueia notificações. Libere a permissão nas configurações do navegador para ativar neste aparelho.';
  if(preferencia==='sim')return 'Sua escolha de receber os avisos está registrada. Toque em “Ativar Notificação neste aparelho” para autorizar o recebimento aqui.';
  return 'Selecione uma das opções acima. A escolha será salva no seu cadastro.';
 }
 async function conferirAparelho(){
  autorizada=false;
  if(!disponivel)return;
  registro=await navigator.serviceWorker.getRegistration('/');assinatura=await registro?.pushManager.getSubscription();
  if(preferencia!=='nao'&&Notification.permission==='granted'&&assinatura)autorizada=!!(await requisitar('/api/me/notificacoes/conferir',{endpoint:assinatura.endpoint})).ativa;
 }
 async function iniciar(){
  try{
   config=await requisitar('/api/me/notificacoes/config');preferencia=['sim','nao'].includes(config.preferencia)?config.preferencia:null;
   disponivel=!!config.habilitado&&window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
   await conferirAparelho();pronta=true;botoes();travar(false);mensagem.textContent=situacao();
  }catch{pronta=false;travar(false);mensagem.textContent='Não foi possível conferir sua escolha. Atualize a página após entrar na conta.';}
 }
 async function escolher(escolha){
  if(ocupado||!pronta)return;travar(true);mensagem.textContent='Salvando sua escolha...';
  try{
   const d=await requisitar('/api/me/notificacoes/preferencia',{escolha,versao:config.versao_preferencia},'PUT');preferencia=d.preferencia;
   // A escolha global é independente da permissão do navegador e do envio por e-mail.
   try{await conferirAparelho();}catch{autorizada=false;}
   botoes();mensagem.textContent=situacao();
  }catch(e){botoes();mensagem.textContent=e.message;}
  finally{travar(false);}
 }
 autorizar.addEventListener('change',()=>{void escolher('sim');});
 recusar.addEventListener('change',()=>{void escolher('nao');});
 ativar.addEventListener('click',async()=>{
  if(ocupado||!pronta||!disponivel||!autorizar.checked||preferencia==='nao')return;travar(true);
  try{
   // Somente o clique neste botão solicita a permissão do aparelho.
   const permissao=await Notification.requestPermission();
   if(permissao!=='granted'){mensagem.textContent='A permissão não foi concedida neste aparelho. Sua escolha sobre os avisos permanece salva.';return;}
   await navigator.serviceWorker.register('/cadmiv-push-sw.js',{scope:'/'});registro=await navigator.serviceWorker.ready;
   assinatura=await registro.pushManager.getSubscription();
   if(assinatura?.options.applicationServerKey){
    const antiga=new Uint8Array(assinatura.options.applicationServerKey),nova=chavePublica(config.chave_publica);
    if(antiga.length!==nova.length||antiga.some((n,i)=>n!==nova[i])){await assinatura.unsubscribe();assinatura=null;}
   }
   assinatura??=await registro.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:chavePublica(config.chave_publica)});
   await requisitar('/api/me/notificacoes',{assinatura:assinatura.toJSON(),consentimento:true,versao:'2026-12-10'});
   autorizada=true;botoes();mensagem.textContent='O envio do aviso está autorizado neste aparelho. O lembrete informará o vencimento do Cartão Digital.';
  }catch{mensagem.textContent='Não foi possível ativar. Confira a permissão, a conexão e sua escolha de receber os avisos.';}
  finally{travar(false);}
 });
 desativar.addEventListener('click',async()=>{
  if(ocupado||!pronta)return;travar(true);
  try{
   if(assinatura){await requisitar('/api/me/notificacoes',{endpoint:assinatura.endpoint},'DELETE');try{await assinatura.unsubscribe();}catch{}}
   assinatura=null;autorizada=false;botoes();
   mensagem.textContent='Notificação desativada neste aparelho. Para recusar também os demais avisos de renovação, marque “Não desejo receber” acima.';
  }catch{mensagem.textContent='Não foi possível desativar neste aparelho. Confira a conexão e tente novamente.';}
  finally{travar(false);}
 });
 void iniciar();
})();
