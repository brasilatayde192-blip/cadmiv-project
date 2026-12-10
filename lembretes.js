'use strict';
const {vigencia}=require('./vigencia');
const {createHash}=require('node:crypto');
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
 const {rows}=await db.query("SELECT c.id,c.email,v.status,v.ativado_em,v.renovado_em,v.validade_ate,p.renovacao_centavos FROM cadmiv_clientes c JOIN cadmiv_veiculos v ON v.cliente_id=c.id JOIN cadmiv_planos p ON p.id=v.combo WHERE v.status IN ('ATIVO','ROUBO','ADORMECIDO')");
 for(const v of rows){
  const aviso=lembrete(v,agora);if(!aviso)continue;
  const key='renovacao-'+createHash('sha256').update(v.id+'|'+aviso.valido_ate+'|'+aviso.tipo).digest('hex');
  const payload=montarLembrete(v,aviso,{from,origin});
  await db.query('INSERT INTO cadmiv_lembretes(chave,cliente_id,payload,criado_em,tentar_em) VALUES($1,$2,$3,$4,$4) ON CONFLICT DO NOTHING',[key,v.id,JSON.stringify(payload),agora]);
  const claim=await db.query("UPDATE cadmiv_lembretes SET tentar_em=$2::timestamptz+interval '1 hour' WHERE chave=$1 AND enviado_em IS NULL AND tentar_em<=$2 AND criado_em>$2::timestamptz-interval '23 hours' RETURNING payload",[key,agora]);
  if(!claim.rows.length)continue;
  try{
   await send({payload:claim.rows[0].payload,key});
   await db.query('UPDATE cadmiv_lembretes SET enviado_em=$2 WHERE chave=$1',[key,now()]);
  }catch{console.error('Lembrete de Renovação Pendente: Confira o serviço de e-mail.');}
 }
}
function iniciarLembretes(db,options){
 let executando=false;
 const run=async()=>{if(executando)return;executando=true;try{await enviarLembretes(db,options);}catch{console.error('Não foi possível verificar lembretes de renovação.');}finally{executando=false;}};
 run();const timer=setInterval(run,3600000);timer.unref();return ()=>clearInterval(timer);
}
function montarLembrete(v,aviso,{from,origin,teste=false}){
 const url=new URL('/login.html?renovar=1',origin);
   const data=new Date(aviso.valido_ate).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
  const preco=v.renovacao_centavos==null?'O preço da renovação ainda não foi definido.':('Valor da renovação do seu Plano: '+new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v.renovacao_centavos/100)+'. Confira o valor vigente antes de gerar a cobrança.');
  const payload={from,to:[v.email],subject:'CADMIV — Lembrete de Renovação do Cartão Digital',text:
   'Prezado Cliente,\n\n'+(aviso.tipo==='vencido'?'Seu Cartão Digital venceu em ':'Seu Cartão Digital vencerá em:')+data+'.\n\n'+preco+'\n\nSeu cadastro continua guardado na CADMIV. Acesse sua conta para consultar a situação e as Orientações de Renovação:\n'+url.href+'\n\nA Renovação será efetivada após a Confirmação do Pagamento. Se Renovar antes do Vencimento, o novo ano será contado a partir do Vencimento Atual; se já estiver Vencido, a partir do Pagamento. Se o PIX ainda estiver Indisponível, aguarde a liberação na sua área do Cliente.\n\nA CADMIV não solicita sua Senha por e-mail e nem por Telefone ou qualquer outro meio de comunicação.\n\nCADMIV — Cadastro Mobilidade Individual Veículo Autopropelido'};

 if(teste){payload.subject='[TESTE] '+payload.subject;payload.text='MENSAGEM DE TESTE — dados de demonstração. Este envio não altera cadastro, validade ou pagamento.\n\n'+payload.text;}
 return payload;
}
module.exports={lembrete,enviarLembretes,iniciarLembretes,montarLembrete};
