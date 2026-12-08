'use strict';
let consultandoRenovacao=false,valorRenovacao=null,emitindoRenovacao=false,renovacaoAguardando=false;
async function carregarRenovacao(automatica=false){
 if(consultandoRenovacao)return;consultandoRenovacao=true;
 const box=document.getElementById('renovacao'),msg=document.getElementById('mensagem-renovacao');box.hidden=false;
 let feedback=document.getElementById('renovacao-conferencia');if(!feedback){feedback=document.createElement('p');feedback.id='renovacao-conferencia';feedback.setAttribute('role','status');feedback.style.minHeight='1.5em';msg.after(feedback);}
 if(!automatica)feedback.textContent='Conferindo situação...';
 try{
  const d=await api('/api/me/renovacao');document.querySelector('.login-container form').hidden=true;document.getElementById('login_senha').value='';document.getElementById('alerta-login').style.display='none';
  const p=d.pix||{};valorRenovacao=p.centavos;renovacaoAguardando=p.disponivel&&p.status==='AGUARDANDO';
  const pendente=!!p.disponivel&&p.status!=='PAGO',concluida=!pendente&&!!d.renovacao_confirmada;
  document.getElementById('renovacao-pendente').hidden=!pendente;document.getElementById('renovacao-concluida').hidden=!concluida;document.getElementById('renovacao-acesso').hidden=pendente||concluida;
  if(p.disponivel&&p.status!=='PAGO'){
   document.getElementById('renovacao-pendente').hidden=false;
   msg.textContent=d.vencido?'Cartão vencido. Renove para atualizar a validade.':'renovação disponível nos 30 dias anteriores ao vencimento.';
   document.getElementById('renovacao-valor').textContent='Valor da renovação: '+(p.centavos/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})+(p.status==='EXPIRADO'?'. Cobrança expirada; entre em contato com a CADMIV.':'');
   document.getElementById('gerar-renovacao').hidden=p.status!=='DISPONIVEL';document.getElementById('gerar-renovacao').disabled=emitindoRenovacao;
   document.getElementById('renovacao-qr').hidden=p.status!=='AGUARDANDO'||p.simulado;
   if(p.copia_cola&&!p.simulado){document.getElementById('renovacao-copia').value=p.copia_cola;document.getElementById('renovacao-imagem').src=p.imagem;}
   if(p.status==='AGUARDANDO')msg.textContent='Aguardando a confirmação do pagamento da renovação.';
   if(p.simulado)msg.textContent+=' Ambiente de homologação (teste).';
  }else if(d.renovacao_confirmada){document.getElementById('renovacao-concluida').hidden=false;msg.textContent='Renovação confirmada. Válido até '+new Date(d.valido_ate).toLocaleDateString('pt-BR')+'.';}
  else{msg.textContent=d.status==='DESATIVADO'?'Cadastro desativado.':d.vencido?'A Renovação está temporariamente indisponível. Entre em contato com a CADMIV.':'A renovação será disponibilizada nos 30 dias anteriores ao vencimento. Antes disso, utilize sua Área do Cliente.';document.getElementById('renovacao-acesso').hidden=false;}
  if(!automatica)feedback.textContent='Situação conferida às '+new Date().toLocaleTimeString('pt-BR')+'.';
 }catch(e){renovacaoAguardando=false;feedback.textContent=e.message;}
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
setInterval(()=>{if(renovacaoAguardando&&!document.hidden&&!document.getElementById('renovacao').hidden)carregarRenovacao(true);},20000);
