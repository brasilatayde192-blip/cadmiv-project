'use strict';
// Aviso na Área do Cliente: Usa a Consulta Autenticada que a página já faz.
// Nenhum Dado Pessoal é Salvo no Aparelho e nenhuma Cobrança é Emitida Aqui.
(()=>{
 const caixa=document.getElementById('aviso-renovacao');if(!caixa)return;
 const data=document.getElementById('aviso-renovacao-data'),prazo=document.getElementById('aviso-renovacao-prazo');
 const DIA=86400000,JANELA=30*DIA;
 let vencimento,baseServidor,baseLocal,timer;
 function texto(el,valor){if(el.textContent!==valor)el.textContent=valor;}
 function esconder(){caixa.hidden=true;data.textContent='';prazo.textContent='';}
 function mostrar(){
  const agora=baseServidor+(performance.now()-baseLocal),restante=vencimento-agora;
  if(restante>JANELA){esconder();return;}
  const vencido=restante<=0;
  const dataFormatada=new Date(vencimento).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
  texto(data,(vencido?'Vencimento do Cartão Digital Cadmiv: ':'O Cartão Digital vence em: ')+dataFormatada+'.');
  const dias=Math.ceil(restante/DIA);
  texto(prazo,vencido?'O Cartão Digital Cadmiv está vencido, Acesse a Renovação para Regularizar a Validade.':dias===1?'Falta até 1 dia para o Vencimento. A Renovação já pode ser Consultada.':'Faltam até: '+dias+' dias para o Vencimento. A Renovação já pode ser Consultada.');
  caixa.hidden=false;
 }
 window.atualizarAvisoRenovacao=dados=>{
  clearInterval(timer);
  if(!dados||!['ATIVO','ROUBO','ADORMECIDO'].includes(dados.status)||!dados.valido_ate||!dados.agora_servidor){esconder();return;}
  vencimento=new Date(dados.valido_ate).getTime();baseServidor=new Date(dados.agora_servidor).getTime();baseLocal=performance.now();
  if(!Number.isFinite(vencimento)||!Number.isFinite(baseServidor)){esconder();return;}
  mostrar();
  // Atualiza apenas o texto pelo tempo decorrido, sem rede ou reconstrução da página.
  timer=setInterval(()=>{if(!document.hidden)mostrar();},60000);
 };
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Number.isFinite(vencimento)&&!caixa.hidden)mostrar();});
 window.addEventListener('pagehide',()=>clearInterval(timer));
})();
