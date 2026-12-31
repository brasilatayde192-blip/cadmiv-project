'use strict';
const VERSAO_PREFERENCIA='2026-12-30';
const fail=(status,message)=>Object.assign(new Error(message),{status});
function escolhaPreferencia(privado){
 const escolha=privado?.preferencia_renovacao?.escolha;
 return ['sim','nao'].includes(escolha)?escolha:null;
}
function registroPreferencia(escolha,versao){
 if(!['sim','nao'].includes(escolha)||versao!==VERSAO_PREFERENCIA)throw fail(400,'Escolha se deseja receber o aviso de renovação do Cartão Digital.');
 return {escolha,versao:VERSAO_PREFERENCIA,registrado_em:new Date().toISOString()};
}
async function bloquearPreferencia(c,id){
 // Bloqueio transacional: funciona tambem com conexoes que usam pool de transacoes.
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['cadmiv-avisos:'+id]);
}
async function cancelarPushPendentes(c,id){
 await c.query(`UPDATE cadmiv_push_envios e SET estado='CANCELADO' FROM cadmiv_push_assinaturas s
  WHERE s.id=e.assinatura_id AND s.cliente_id=$1 AND e.estado='PENDENTE'`,[id]);
}
async function retomarPushNaoEnviados(c,id){
 // Reautorizar nao repete entregas nem ressuscita testes manuais ou envios incertos.
 await c.query(`UPDATE cadmiv_push_envios e SET estado='PENDENTE',tentar_em=now()
  FROM cadmiv_push_assinaturas s JOIN cadmiv_veiculos v ON v.cliente_id=s.cliente_id
  WHERE s.id=e.assinatura_id AND s.cliente_id=$1 AND e.estado='CANCELADO' AND e.enviado_em IS NULL
  AND v.status IN ('ATIVO','ROUBO','ADORMECIDO')
  AND e.validade_ate=COALESCE(v.validade_ate,((COALESCE(v.renovado_em,v.ativado_em) AT TIME ZONE 'UTC')+interval '1 year') AT TIME ZONE 'UTC')
  AND ((e.tipo='aviso' AND e.validade_ate>now() AND e.validade_ate<=now()+interval '720 hours')
   OR (e.tipo='vencido' AND e.validade_ate<=now()))`,[id]);
}
async function comPreferencia(db,id,executar){
 const c=await db.connect();
 try{
  await c.query('BEGIN');await bloquearPreferencia(c,id);
  const {rows}=await c.query('SELECT id,email,privado FROM cadmiv_clientes WHERE id=$1',[id]);
  if(!rows.length)throw fail(404,'Cadastro não Localizado.');
  const resultado=await executar(c,rows[0]);await c.query('COMMIT');return resultado;
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}
 finally{c.release();}
}
async function salvarPreferencia(db,id,escolha,versao){
 const registro=registroPreferencia(escolha,versao);
 return comPreferencia(db,id,async c=>{
  await c.query("UPDATE cadmiv_clientes SET privado=jsonb_set(privado,'{preferencia_renovacao}',$2::jsonb) WHERE id=$1",[id,JSON.stringify(registro)]);
  if(escolha==='nao')await cancelarPushPendentes(c,id);
  else await retomarPushNaoEnviados(c,id);
  return registro;
 });
}
async function comAvisosPermitidos(db,id,executar){
 return comPreferencia(db,id,async(c,cliente)=>{
  // Cadastros anteriores continuam sem escolha inventada. A recusa explicita sempre bloqueia.
  if(escolhaPreferencia(cliente.privado)==='nao')return {permitido:false};
  return {permitido:true,resultado:await executar(c,cliente)};
 });
}
module.exports={VERSAO_PREFERENCIA,escolhaPreferencia,registroPreferencia,bloquearPreferencia,cancelarPushPendentes,retomarPushNaoEnviados,comPreferencia,salvarPreferencia,comAvisosPermitidos};
