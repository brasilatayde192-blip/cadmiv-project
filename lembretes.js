'use strict';
const {vigencia}=require('./vigencia');
const {createHash}=require('node:crypto');
const {comAvisosPermitidos}=require('./preferencia-renovacao');
const DIA=86400000;
function lembrete(v,agora){
 if(!['ATIVO','ROUBO','ADORMECIDO'].includes(v.status))return null;
 const {valido_ate}=vigencia(v,agora);if(!valido_ate)return null;
 const restante=new Date(valido_ate)-agora;
 return restante<=0?{tipo:'vencido',valido_ate}:restante<=30*DIA?{tipo:'aviso',valido_ate}:null;
}
// O banco conserva a chave e o conteúdo para repetir falhas sem duplicar o e-mail.
// Após 23 horas, falhas ambíguas ficam pendentes para conferência, sem novo envio.
async function enviarLembretes(db,{send,origin,from,now=()=>new Date()}){
 if(!send||!from)return;
 const url=new URL('/login.html?renovar=1',origin);
 if(url.protocol!=='https:')throw Error('Configure APP_ORIGIN com HTTPS para os lembretes.');
 const agora=now();
 const {rows}=await db.query("SELECT c.id,c.email,v.status,v.ativado_em,v.renovado_em,v.validade_ate,p.renovacao_centavos FROM cadmiv_clientes c JOIN cadmiv_veiculos v ON v.cliente_id=c.id JOIN cadmiv_planos p ON p.id=v.combo WHERE v.status IN ('ATIVO','ROUBO','ADORMECIDO') AND COALESCE(c.privado->'preferencia_renovacao'->>'escolha','')<>'nao'");
 for(const v of rows){
  const aviso=lembrete(v,agora);if(!aviso)continue;
  const key='renovacao-'+createHash('sha256').update(v.id+'|'+aviso.valido_ate+'|'+aviso.tipo).digest('hex');
  const payload=montarLembrete(v,aviso,{from,origin});
  await db.query('INSERT INTO cadmiv_lembretes(chave,cliente_id,payload,criado_em,tentar_em) VALUES($1,$2,$3,$4,$4) ON CONFLICT DO NOTHING',[key,v.id,JSON.stringify(payload),agora]);
  const claim=await db.query("UPDATE cadmiv_lembretes SET tentar_em=$2::timestamptz+interval '1 hour' WHERE chave=$1 AND enviado_em IS NULL AND tentar_em<=$2 AND criado_em>$2::timestamptz-interval '23 hours' RETURNING payload",[key,agora]);
  if(!claim.rows.length)continue;
  // A reivindicacao ja foi gravada fora da transacao: interrupcoes preservam a protecao de repeticao.
  await comAvisosPermitidos(db,v.id,async(c,cliente)=>{
   const pendente=claim.rows[0].payload;
   if(!Array.isArray(pendente.to)||pendente.to.length!==1||pendente.to[0].toLowerCase()!==cliente.email.toLowerCase()){
    console.error('Lembrete de Renovação Pendente: destinatário alterado; conferir antes de enviar.');return;
   }
   try{await send({payload:pendente,key});}
   catch{console.error('Lembrete de Renovação Pendente: Confira o serviço de e-mail.');return;}
   await c.query('UPDATE cadmiv_lembretes SET enviado_em=$2 WHERE chave=$1',[key,now()]);
  });
 }
}
function iniciarLembretes(db,options){
 let executando=false;
 const run=async()=>{if(executando)return;executando=true;try{await enviarLembretes(db,options);}catch{console.error('Não foi possível verificar Lembretes de Renovação.');}finally{executando=false;}};
 run();const timer=setInterval(run,3600000);timer.unref();return ()=>clearInterval(timer);
}
function montarLembrete(v,aviso,{from,origin,teste=false}){
 const url=new URL('/login.html?renovar=1',origin);
   const data=new Date(aviso.valido_ate).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
  const assinatura='CADMIV\nCadastro Mobilidade Individual Veículo Autopropelido\nwww.cadmiv.com.br';
  const preco=v.renovacao_centavos==null?'O preço da Renovação ainda não foi Definido.':('Valor da Renovação do seu Plano: '+new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v.renovacao_centavos/100)+'. Confira o valor vigente antes de gerar a cobrança.');
  const payload={from,to:[v.email],subject:'CADMIV — Lembrete de Renovação do Cartão Digital',text:
   'Prezado Cliente,\n\n'+(aviso.tipo==='vencido'?'Seu Cartão Digital venceu em ':'Seu Cartão Digital vencerá em:')+data+'.\n\n'+preco+'\n\nSeu Cadastro continua guardado na CADMIV. Acesse sua Conta para consultar a situação e as Orientações de Renovação:\n'+url.href+'\n\nA Renovação será Efetivada após a Confirmação do Pagamento. Se Renovar antes do Vencimento, o novo ano será contado a partir do Vencimento Atual; se já estiver Vencido, a partir do Pagamento. Se o PIX ainda estiver Indisponível, aguarde a Liberação na sua área do Cliente.\n\nA CADMIV,  não  faz  Ligação Telefonica  para  Cliente, Não  solicita  Dados  de Cliente  por : E-mail, Telefone  ou  por  qualquer  outro  meio  de  Comunicação.\n\n'+assinatura};

 if(teste){payload.subject='[TESTE] '+payload.subject;payload.text='MENSAGEM DE TESTE — dados de demonstração. Este envio não altera cadastro, validade ou pagamento.\n\n'+payload.text;}
 // A mensagem mantém seu texto; somente a identificação final recebe apresentação centralizada.
 const escapar=texto=>texto.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
 const corpo=payload.text.slice(0,-('\n\n'+assinatura).length);
 const mensagem=corpo.split('\n\n').map(paragrafo=>'<p style="margin:0 0 16px;">'+escapar(paragrafo).replace(escapar(url.href),'<a href="'+escapar(url.href)+'">'+escapar(url.href)+'</a>').replace(/\n/g,'<br>')+'</p>').join('');
 payload.html='<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"></head><body>'+mensagem+
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;margin-top:24px;"><tr><td align="center" style="text-align:center;font-family:Arial,Helvetica,sans-serif;">'+
  '<p style="margin:0 0 8px;font-size:24px;line-height:1.3;font-weight:bold;">CADMIV</p>'+
  '<p style="margin:0 0 8px;font-size:14px;line-height:1.5;">Cadastro Mobilidade Individual Veículo Autopropelido</p>'+
  '<p style="margin:0;font-size:14px;line-height:1.5;"><a href="https://www.cadmiv.com.br">www.cadmiv.com.br</a></p>'+
  '</td></tr></table></body></html>';
 return payload;
}
module.exports={lembrete,enviarLembretes,iniciarLembretes,montarLembrete};