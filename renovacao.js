'use strict';
let consultandoRenovacao=false,valorRenovacao=null,emitindoRenovacao=false;
async function carregarRenovacao(){
 if(consultandoRenovacao)return;consultandoRenovacao=true;
 const box=document.getElementById('renovacao'),msg=document.getElementById('mensagem-renovacao');box.hidden=false;
 for(const id of ['renovacao-pendente','renovacao-concluida','renovacao-acesso'])document.getElementById(id).hidden=true;
 try{
  const d=await api('/api/me/renovacao');document.querySelector('.login-container form').hidden=true;document.getElementById('login_senha').value='';document.getElementById('alerta-login').style.display='none';
  const p=d.pix||{};valorRenovacao=p.centavos;
  if(p.disponivel&&p.status!=='PAGO'){
   document.getElementById('renovacao-pendente').hidden=false;
   msg.textContent=d.vencido?'Cartão vencido. Renove para atualizar a validade.':'Renovação disponível nos 30 dias anteriores ao vencimento.';
   document.getElementById('renovacao-valor').textContent='Valor da renovação: '+(p.centavos/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})+(p.status==='EXPIRADO'?'. Cobrança expirada; entre em contato com a CADMIV.':'');
   document.getElementById('gerar-renovacao').hidden=p.status!=='DISPONIVEL';document.getElementById('gerar-renovacao').disabled=emitindoRenovacao;
   document.getElementById('renovacao-qr').hidden=p.status!=='AGUARDANDO'||p.simulado;
   if(p.copia_cola&&!p.simulado){document.getElementById('renovacao-copia').value=p.copia_cola;document.getElementById('renovacao-imagem').src=p.imagem;}
   if(p.status==='AGUARDANDO')msg.textContent='Aguardando a confirmação do pagamento da renovação.';
   if(p.simulado)msg.textContent+=' Ambiente de homologação (teste).';
  }else if(d.renovacao_confirmada){document.getElementById('renovacao-concluida').hidden=false;msg.textContent='Renovação confirmada. Válido até '+new Date(d.valido_ate).toLocaleDateString('pt-BR')+'.';}
  else{msg.textContent=d.status==='DESATIVADO'?'Cadastro desativado.':d.vencido?'A renovação está temporariamente indisponível. Entre em contato com a CADMIV.':'A renovação será disponibilizada nos 30 dias anteriores ao vencimento. Antes disso, utilize sua Área do Cliente.';document.getElementById('renovacao-acesso').hidden=false;}
 }catch(e){msg.textContent=e.message;document.querySelector('.login-container form').hidden=false;}
 finally{consultandoRenovacao=false;}
}
async function gerarRenovacaoPix(){
 if(emitindoRenovacao||!Number.isSafeInteger(valorRenovacao))return;emitindoRenovacao=true;document.getElementById('gerar-renovacao').disabled=true;
 try{await api('/api/me/renovacao',{centavos:valorRenovacao});await carregarRenovacao();}
 catch(e){document.getElementById('mensagem-renovacao').textContent=e.message;}
 finally{emitindoRenovacao=false;document.getElementById('gerar-renovacao').disabled=false;}
}
async function copiarRenovacaoPix(){const campo=document.getElementById('renovacao-copia');try{await navigator.clipboard.writeText(campo.value);}catch{campo.select();} }
document.addEventListener('DOMContentLoaded',()=>{if(new URLSearchParams(location.search).get('renovar')==='1')carregarRenovacao();});
setInterval(()=>{if(!document.hidden&&!document.getElementById('renovacao').hidden)carregarRenovacao();},20000);
