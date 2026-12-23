'use strict';
const crypto=require('node:crypto');
const {vigencia,umAnoApos}=require('./vigencia');
const fail=(status,message)=>Object.assign(new Error(message),{status});
async function planos(db){return (await db.query('SELECT id,nome,centavos,renovacao_centavos,atualizado_em FROM cadmiv_planos ORDER BY id')).rows;}

// Interface interna para o futuro adaptador do banco. Nunca exposta como confirmação pública.
// A referência é gerada no servidor e pode ser reservada antes da chamada ao provedor.
async function registrarCobranca(db,{clienteId,provedor,referencia,centavosAceitos,finalidade='adesao',ciclo='adesao'}){
 if(!/^[a-z0-9_-]{1,60}$/.test(provedor)||typeof referencia!=='string'||!referencia||referencia.length>200)throw fail(400,'Referência de cobrança inválida.');
 const c=await db.connect();
 try{
  await c.query('BEGIN');
  const {rows}=await c.query('SELECT v.combo,v.status,v.ativado_em,v.renovado_em,v.validade_ate,c.privado FROM cadmiv_veiculos v JOIN cadmiv_clientes c ON c.id=v.cliente_id WHERE c.id=$1 FOR UPDATE OF v',[clienteId]);
  if(!rows.length)throw fail(404,'Cadastro não localizado.');
  const renovar=finalidade==='renovacao';
  if(!['adesao','renovacao'].includes(finalidade))throw fail(400,'Cobrança inválida.');
  if(renovar){const v=vigencia(rows[0]);if(!['ATIVO','ROUBO','ADORMECIDO'].includes(rows[0].status)||!v.valido_ate||Date.parse(v.valido_ate)>Date.now()+30*86400000||ciclo!==v.valido_ate)throw fail(409,'Renovação disponível somente nos 30 dias anteriores ao Vencimento ou após Vencer.');}
  if(!renovar&&centavosAceitos!==undefined&&rows[0].status!=='PENDENTE')throw fail(409,'O cadastro não precisa de uma Cobrança de Adesão.');
  const existing=await c.query('SELECT * FROM cadmiv_cobrancas WHERE cliente_id=$1 AND finalidade=$2 AND ciclo=$3',[clienteId,finalidade,ciclo]);
  if(existing.rows.length){
   const old=existing.rows[0];
   if(old.provedor!==provedor||old.referencia!==referencia)throw fail(409,'O cadastro já possui uma cobrança.');
   if(centavosAceitos!==undefined&&old.centavos!==centavosAceitos)throw fail(409,'O valor mudou. Confira o valor antes de gerar o Pix.');
   await c.query('COMMIT');return old;
  }
  const price=await c.query((renovar?'SELECT renovacao_centavos AS centavos FROM cadmiv_planos WHERE id=$1 FOR SHARE':'SELECT centavos FROM cadmiv_planos WHERE id=$1 FOR SHARE'),[rows[0].combo]);
  if(!Number.isSafeInteger(price.rows[0].centavos))throw fail(409,'Preço de Renovação ainda não Definido.');
  if(centavosAceitos!==undefined&&price.rows[0].centavos!==centavosAceitos)throw fail(409,'O valor mudou. Confira o valor antes de gerar o Pix.');
  const uf=String(rows[0].privado?.uf||'').toUpperCase();
  const result=await c.query('INSERT INTO cadmiv_cobrancas(id,cliente_id,plano,centavos,uf,provedor,referencia,finalidade,ciclo) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',[crypto.randomUUID(),clienteId,rows[0].combo,price.rows[0].centavos,/^[A-Z]{2}$/.test(uf)?uf:'NI',provedor,referencia,finalidade,ciclo]);
  await c.query('COMMIT');return result.rows[0];
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}

// O adaptador precisa autenticar a notificação E consultar a transação no banco antes de chamar.
// Recibo/foto, clique do cliente, status ATIVO e retorno do navegador não são confirmação.
async function confirmarPagamentoVerificado(db,{provedor,referencia,transacao,centavos,moeda,status,pagoEm}){
 if(status!=='CONFIRMADO'||moeda!=='BRL'||!Number.isSafeInteger(centavos)||centavos<=0||typeof transacao!=='string'||!transacao||transacao.length>200||!Number.isFinite(Date.parse(pagoEm))||Date.parse(pagoEm)>Date.now()+60000)throw fail(400,'Confirmação de pagamento inválida.');
 const c=await db.connect();
 try{
  await c.query('BEGIN');
  const {rows}=await c.query('SELECT * FROM cadmiv_cobrancas WHERE provedor=$1 AND referencia=$2 FOR UPDATE',[provedor,referencia]);
  if(!rows.length)throw fail(404,'Cobrança desconhecida.');
  const charge=rows[0];
  if(charge.centavos!==centavos)throw fail(409,'Valor recebido diferente do Valor da Cobrança.');
  if(Date.parse(pagoEm)<Date.parse(charge.criado_em)-60000)throw fail(409,'Pagamento anterior à Cobrança.');
  const old=await c.query('SELECT * FROM cadmiv_recebimentos WHERE cobranca_id=$1',[charge.id]);
  if(old.rows.length){
   if(old.rows[0].provedor!==provedor||old.rows[0].transacao!==transacao)throw fail(409,'A cobrança já tem outro Recebimento.');
   await c.query('COMMIT');return {registrado:false,duplicado:true};
  }
  await c.query('INSERT INTO cadmiv_recebimentos(cobranca_id,provedor,transacao,pago_em) VALUES($1,$2,$3,$4)',[charge.id,provedor,transacao,pagoEm]);
  if(charge.finalidade==='renovacao'){
   const {rows:[v]}=await c.query('SELECT * FROM cadmiv_veiculos WHERE cliente_id=$1 FOR UPDATE',[charge.cliente_id]);
   if(v&&['ATIVO','ROUBO','ADORMECIDO'].includes(v.status)&&vigencia(v).valido_ate===charge.ciclo){
    const inicio=new Date(Math.max(Date.parse(charge.ciclo),Date.parse(pagoEm))).toISOString();
    await c.query("UPDATE cadmiv_veiculos SET renovado_em=$2,validade_ate=$3,status=CASE WHEN status='ROUBO' THEN 'ROUBO' ELSE 'ATIVO' END WHERE cliente_id=$1",[charge.cliente_id,pagoEm,umAnoApos(inicio)]);
   }
  }else{await c.query("UPDATE cadmiv_veiculos SET status='ATIVO',ativado_em=$2 WHERE cliente_id=$1 AND status='PENDENTE'",[charge.cliente_id,pagoEm]);}
  await c.query('COMMIT');return {registrado:true,duplicado:false};
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
async function resumo(db,agora=new Date(),opcoes={}){
 const partes=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).formatToParts(agora);
 const atual=partes.find(p=>p.type==='year').value+'-'+partes.find(p=>p.type==='month').value;
 const periodo=opcoes.periodo===undefined?atual:opcoes.periodo;
 if(typeof periodo!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)||Number(periodo.slice(0,4))<1900)throw fail(400,'Escolha um mês e um ano Válidos.');
 const numero=opcoes.pagina===undefined?'1':String(opcoes.pagina);
 if(!['string','number','undefined'].includes(typeof opcoes.pagina)||!/^\d{1,6}$/.test(numero)||Number(numero)<1)throw fail(400,'Escolha uma página válida do histórico.');
 const pagina=Number(numero),porPagina=20,inicio=periodo+'-01';
 const {rows}=await db.query(`WITH limites AS (
   SELECT $2::date::timestamp AT TIME ZONE 'America/Sao_Paulo' AS inicio,
     ($2::date+interval '1 month') AT TIME ZONE 'America/Sao_Paulo' AS fim,
     (($1::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date)::timestamp AT TIME ZONE 'America/Sao_Paulo' AS hoje_inicio,
     ((($1::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date)+1)::timestamp AT TIME ZONE 'America/Sao_Paulo' AS hoje_fim
 ), pagos AS (
   SELECT c.id,c.plano,c.uf,c.centavos,c.finalidade,r.pago_em
   FROM cadmiv_recebimentos r JOIN cadmiv_cobrancas c ON c.id=r.cobranca_id CROSS JOIN limites l
   WHERE c.provedor='efi-producao' AND r.provedor='efi-producao' AND r.pago_em>=l.inicio AND r.pago_em<l.fim
 )
 SELECT
 (SELECT count(*)::int FROM cadmiv_recebimentos r JOIN cadmiv_cobrancas c ON c.id=r.cobranca_id CROSS JOIN limites l WHERE c.provedor='efi-producao' AND r.provedor='efi-producao' AND r.pago_em>=l.hoje_inicio AND r.pago_em<l.hoje_fim) AS hoje,
 (SELECT count(*)::int FROM pagos) AS mes,
 (SELECT coalesce(sum(centavos),0)::bigint FROM pagos) AS receita,
 (SELECT coalesce(json_agg(x),'[]') FROM (SELECT plano,count(*)::int AS quantidade,sum(centavos)::bigint AS centavos FROM pagos GROUP BY plano ORDER BY plano) x) AS por_plano,
 (SELECT coalesce(json_agg(x),'[]') FROM (SELECT uf,count(*)::int AS quantidade FROM pagos GROUP BY uf ORDER BY quantidade DESC,uf) x) AS por_uf,
 (SELECT coalesce(json_agg(x ORDER BY x.pago_em DESC,x.id DESC),'[]') FROM (SELECT id,plano,uf,centavos,finalidade,pago_em FROM pagos ORDER BY pago_em DESC,id DESC LIMIT $3 OFFSET $4) x) AS historico,
 (SELECT coalesce(min(extract(year FROM pago_em AT TIME ZONE 'America/Sao_Paulo'))::int,extract(year FROM $1::timestamptz AT TIME ZONE 'America/Sao_Paulo')::int) FROM cadmiv_recebimentos r JOIN cadmiv_cobrancas c ON c.id=r.cobranca_id WHERE c.provedor='efi-producao' AND r.provedor='efi-producao') AS primeiro_ano`,
 [agora.toISOString(),inicio,porPagina,(pagina-1)*porPagina]);
 const r=rows[0];
 return {...r,planos:await planos(db),periodo,periodo_atual:atual,
   historico_pagina:pagina,historico_por_pagina:porPagina,historico_total:r.mes,
   atualizado_em:agora.toISOString(),fuso:'America/Sao_Paulo',pix_disponivel:false};
}
module.exports={planos,registrarCobranca,confirmarPagamentoVerificado,resumo};