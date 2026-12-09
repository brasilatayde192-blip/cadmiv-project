'use strict';
const dinheiro=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(n)/100);
let carregando=false,precosInicializados=false;
function linhas(id,rows){const body=document.getElementById(id);body.replaceChildren();for(const cells of rows){const tr=document.createElement('tr');for(const value of cells){const td=document.createElement('td');td.textContent=value;tr.append(td);}body.append(tr);}}
async function atualizar(){
 if(carregando)return;carregando=true;
 try{
  const r=await fetch('/api/admin/financeiro',{cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.erro||'Não foi possível carregar.');
  document.getElementById('hoje-total').textContent=d.hoje;
  document.getElementById('mes-total').textContent=d.mes;
  document.getElementById('receita-total').textContent=dinheiro(d.receita);
  document.getElementById('pix-aviso').textContent=d.pix_disponivel
   ?'Os recebimentos aparecem após a confirmação do Banco Efí.'
   :'As cobranças Pix estão desativadas neste servidor.';
  linhas('planos',d.planos.map(p=>{const venda=d.por_plano.find(v=>v.plano===p.id);return [p.nome,dinheiro(p.centavos),venda?.quantidade||0,dinheiro(venda?.centavos||0)];}));
  linhas('estados',d.por_uf.length?d.por_uf.map(u=>[u.uf,u.quantidade,(100*u.quantidade/d.mes).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%']):[['Sem recebimentos neste mês','0','—']]);
  if(!precosInicializados){for(const p of d.planos){document.getElementById('preco'+p.id).value=(p.centavos/100).toFixed(2).replace('.',',');document.getElementById('renovacao'+p.id).value=p.renovacao_centavos==null?'':(p.renovacao_centavos/100).toFixed(2).replace('.',',');}precosInicializados=true;}
  document.getElementById('estado').textContent='Atualizado em '+new Date(d.atualizado_em).toLocaleString('pt-BR',{timeZone:d.fuso})+' (Brasília).';
 }catch(e){document.getElementById('estado').textContent=e.message+' Os números anteriores, se exibidos, não foram atualizados.';}finally{carregando=false;}
}
document.getElementById('precos').addEventListener('submit',async e=>{
 e.preventDefault();const message=document.getElementById('precos-estado'),button=e.target.querySelector('button');
 try{
  function lerPreco(id,opcional=false){const value=document.getElementById(id).value.trim();if(opcional&&value==='')return null;if(!/^\d{1,7}([,.]\d{1,2})?$/.test(value))throw Error('Use apenas o valor, como 24,99.');const n=Math.round(Number(value.replace(',','.'))*100);if(n<1||n>100000000)throw Error('Confira os preços.');return n;}
  const centavos=[1,2,3].map(i=>lerPreco('preco'+i)),renovacao_centavos=[1,2,3].map(i=>lerPreco('renovacao'+i,true));
  button.disabled=true;const r=await fetch('/api/admin/planos',{method:'PUT',headers:{'Content-Type':'application/json','X-CADMIV':'1'},body:JSON.stringify({centavos,renovacao_centavos})});const d=await r.json();if(!r.ok)throw Error(d.erro||'Não foi possível salvar.');message.textContent='Preços atuais e de renovação salvos. Cobranças e recebimentos anteriores preservados.';await atualizar();
 }catch(e){message.textContent=e.message;}finally{button.disabled=false;}
});
document.getElementById('atualizar').addEventListener('click',atualizar);atualizar();setInterval(()=>{if(!document.hidden)atualizar();},30000);

document.getElementById('teste-email-renovacao')?.addEventListener('submit',async e=>{
 e.preventDefault();const botao=e.target.querySelector('button[type=submit]'),senha=document.getElementById('teste-email-senha'),mensagem=document.getElementById('teste-email-estado');if(botao.disabled)return;botao.disabled=true;mensagem.textContent='Enviando teste...';
 try{const r=await fetch('/api/admin/testar-email-renovacao',{method:'POST',headers:{'Content-Type':'application/json','X-CADMIV':'1'},body:JSON.stringify({email:document.getElementById('teste-email-destino').value.trim(),plano:Number(document.getElementById('teste-email-plano').value),senha:senha.value})});const d=await r.json();if(!r.ok)throw Error(d.erro||'Não foi possível enviar.');mensagem.textContent=d.mensagem;}catch(erro){mensagem.textContent=erro.message;}finally{senha.value='';senha.type='password';const olho=e.target.querySelector('[data-mostrar-senha]');olho.textContent='🙈';olho.setAttribute('aria-label','Mostrar senha');olho.setAttribute('aria-pressed','false');botao.disabled=false;}
});
