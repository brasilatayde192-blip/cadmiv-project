'use strict';
// HTTPS é compatível com Render Free; nunca registre a chave ou o link de recuperação.
function createResetMailer(env=process.env,send=fetch) {
 if(!env.RESEND_API_KEY || !env.MAIL_FROM)return null;
 return async({to,url})=>{
  const response=await send('https://api.resend.com/emails',{
   method:'POST',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
   body:JSON.stringify({from:env.MAIL_FROM,to:[to],subject:'CADMIV — crie uma nova senha',
    text:'Recebemos um pedido para criar uma nova Senha no CADMIV.\n\nAbra este link em até 30 minutos:\n'+url+'\n\nO link pode ser usado uma única vez. Se você não fez este pedido, ignore esta mensagem. Sua Senha Atual continua Válida. Não compartilhe este link.'})
  });
  if(!response.ok){
   const error=Error('EMAIL_DELIVERY_FAILED');
   error.emailStatus=response.status;
   try{
    const data=await response.json();
    const names=['validation_error','missing_api_key','invalid_api_key','restricted_api_key','rate_limit_exceeded','daily_quota_exceeded','monthly_quota_exceeded','application_error','internal_server_error'];
    if(names.includes(data.name))error.emailType=data.name;
   }catch{}
   throw error;
  }
 };
}
function createRenewalMailer(env=process.env,send=fetch){
 if(!env.RESEND_API_KEY||!env.MAIL_FROM)return null;
 return async({payload,key})=>{
  let response;
  try{response=await send('https://api.resend.com/emails',{
   method:'POST',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':key},
   body:JSON.stringify(payload)
  });}catch(cause){
   const error=Error('EMAIL_DELIVERY_FAILED');
   error.emailFailure=['TimeoutError','AbortError'].includes(cause?.name)?'TEMPO_ESGOTADO':'CONEXAO';
   throw error;
  }
  if(!response.ok){
   const error=Error('EMAIL_DELIVERY_FAILED');error.emailFailure='RESPOSTA_RESEND';error.emailStatus=response.status;
   try{
    const data=await response.json();
    const names=['validation_error','missing_api_key','invalid_api_key','restricted_api_key','rate_limit_exceeded','daily_quota_exceeded','monthly_quota_exceeded','application_error','internal_server_error'];
    if(names.includes(data.name))error.emailType=data.name;
   }catch{}
   throw error;
  }
 };
}
function createLoginMailer(env=process.env,send=fetch){
 if(!env.RESEND_API_KEY||!env.MAIL_FROM)return null;
 return async({to,telefones,url})=>{
  const response=await send('https://api.resend.com/emails',{
   method:'POST',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
   body:JSON.stringify({from:env.MAIL_FROM,to:[to],subject:'CADMIV — lembrete do seu login',
    text:'No CADMIV, seu login é o telefone cadastrado com DDD.\n\nTelefone(s) associado(s) a este e-mail:\n'+telefones.join('\n')+'\n\nAcesse sua conta: '+url+'\n\nSua senha não foi alterada. Se também esqueceu a senha, use Esqueci Minha Senha na página de acesso. Se não pediu este lembrete, ignore a mensagem. Não compartilhe seus dados de acesso.'})
  });
  if(!response.ok)throw Error('EMAIL_DELIVERY_FAILED');
 };
}
module.exports={createResetMailer,createRenewalMailer,createLoginMailer};
