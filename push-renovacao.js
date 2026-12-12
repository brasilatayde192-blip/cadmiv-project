'use strict';
const crypto=require('node:crypto');
const {lembrete}=require('./lembretes');
const fail=(status,message)=>Object.assign(new Error(message),{status});
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
function endpointValido(value){
 if(typeof value!=='string'||value.length>2048)throw fail(400,'Confira a autorização de notificações deste aparelho.');
 let u;try{u=new URL(value);}catch{throw fail(400,'Endereço de notificação inválido.');}
 const host=u.hostname.toLowerCase();
 const conhecido=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(host)||/^[a-z0-9-]+\.notify\.windows\.com$/.test(host);
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||!conhecido)throw fail(400,'O serviço de notificações deste navegador ainda não é compatível.');
 return u.href;
}
function assinaturaValida(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw fail(400,'Autorização de notificações inválida.');
 const endpoint=endpointValido(value.endpoint),keys=value.keys;
 if(!keys||!/^[-_A-Za-z0-9]{87}$/.test(keys.p256dh||'')||!/^[-_A-Za-z0-9]{22}$/.test(keys.auth||''))throw fail(400,'Chaves de notificação inválidas.');
 try{crypto.ECDH.convertKey(Buffer.from(keys.p256dh,'base64url'),'prime256v1');}catch{throw fail(400,'Chave de notificação inválida.');}
 return {endpoint,keys:{p256dh:keys.p256dh,auth:keys.auth}};
}
function configuracao(env,origin){
 if(env.CADMIV_PUSH_ENABLED!=='true'){
  const valor=env.CADMIV_PUSH_ENABLED;
  const categoria=valor===undefined?'ATIVACAO_AUSENTE':valor===''?'ATIVACAO_VAZIA':typeof valor==='string'&&valor.trim()==='true'?'ATIVACAO_COM_ESPACOS_OU_QUEBRA':valor==='false'?'ATIVACAO_FALSE':'ATIVACAO_VALOR_DIFERENTE';
  console.info('CADMIV push configuracao: '+categoria+'. Nenhum valor de chave foi registrado.');
  return null;
 }
 const publicKey=env.CADMIV_PUSH_PUBLIC_KEY||'',privateKey=env.CADMIV_PUSH_PRIVATE_KEY||'',token=env.CADMIV_PUSH_JOB_TOKEN||'';
 const problema=mensagem=>new Error('Configure as notificacoes. CADMIV push configuracao: '+mensagem);
 if(!/^[-_A-Za-z0-9]{87}$/.test(publicKey))throw problema('CHAVE_PUBLICA_INVALIDA. Confira somente CADMIV_PUSH_PUBLIC_KEY: deve ter 87 caracteres, sem espacos ou quebras de linha.');
 if(!/^[-_A-Za-z0-9]{43}$/.test(privateKey))throw problema('CHAVE_PRIVADA_INVALIDA. Confira somente CADMIV_PUSH_PRIVATE_KEY: deve ter 43 caracteres, sem espacos ou quebras de linha.');
 if(!/^\w{64,128}$/.test(token))throw problema('TOKEN_INVALIDO. Confira somente CADMIV_PUSH_JOB_TOKEN: use o valor original completo, sem espacos ou quebras de linha.');
 const par=crypto.createECDH('prime256v1');
 try{par.setPrivateKey(Buffer.from(privateKey,'base64url'));}
 catch{throw problema('CHAVE_PRIVADA_INVALIDA. CADMIV_PUSH_PRIVATE_KEY nao representa uma chave valida.');}
 if(par.getPublicKey().toString('base64url')!==publicKey)throw problema('PAR_DE_CHAVES_DIVERGENTE. CADMIV_PUSH_PUBLIC_KEY e CADMIV_PUSH_PRIVATE_KEY nao pertencem ao mesmo par original.');
 let url;try{url=new URL(origin);}catch{throw problema('APP_ORIGIN_INVALIDA. Confira o endereco HTTPS do site em APP_ORIGIN.');}
 if(url.protocol!=='https:'||url.username||url.password)throw problema('APP_ORIGIN_INVALIDA. Confira o endereco HTTPS do site em APP_ORIGIN.');
 return {publicKey,privateKey,token,subject:new URL('/',origin).href};
}
function criarTransporte(config,carregar=()=>import('web-push')){
 let biblioteca;
 return async(assinatura,payload,chave)=>{
  biblioteca??=carregar();const lib=await biblioteca;
  await lib.sendNotification(assinatura,JSON.stringify(payload),{
   vapidDetails:{subject:config.subject,publicKey:config.publicKey,privateKey:config.privateKey},
   timeout:10000,TTL:86400,urgency:'normal',topic:digest(chave).slice(0,32)
  });
 };
}
function payloadRenovacao(v,aviso){
 const data=new Date(aviso.valido_ate).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
 return {title:'CADMIV — Renovação do Cartão Digital',body:(aviso.tipo==='vencido'?'O Cartão Digital venceu em ':'O Cartão Digital vence em ')+data+'. Acesse a conta para consultar a renovação.',tag:'cadmiv-renovacao'};
}
const payloadTeste=()=>({title:'CADMIV — Teste de notificação',body:'As notificações deste aparelho estão autorizadas. Este teste não altera cadastro, validade ou pagamento.',tag:'cadmiv-teste'});
async function prepararEnvios(db,agora){
 // Apenas assinaturas sem aviso registrado para o ciclo atual; lote limitado por execução.
 const {rows}=await db.query(`WITH candidatos AS (
  SELECT s.id AS assinatura_id,v.status,v.ativado_em,v.renovado_em,v.validade_ate,
   COALESCE(v.validade_ate,((COALESCE(v.renovado_em,v.ativado_em) AT TIME ZONE 'UTC')+interval '1 year') AT TIME ZONE 'UTC') AS fim
  FROM cadmiv_push_assinaturas s JOIN cadmiv_veiculos v ON v.cliente_id=s.cliente_id
  WHERE v.status IN ('ATIVO','ROUBO','ADORMECIDO'))
 SELECT c.* FROM candidatos c WHERE c.fim IS NOT NULL AND c.fim<=$1::timestamptz+interval '720 hours'
 AND NOT EXISTS(SELECT 1 FROM cadmiv_push_envios e WHERE e.assinatura_id=c.assinatura_id AND e.validade_ate=c.fim AND e.tipo=CASE WHEN c.fim<=$1 THEN 'vencido' ELSE 'aviso' END)
 ORDER BY c.fim,c.assinatura_id LIMIT 200`,[agora]);
 for(const v of rows){
  const aviso=lembrete(v,agora);if(!aviso)continue;
  const chave=digest(v.assinatura_id+'|'+aviso.valido_ate+'|'+aviso.tipo);
  await db.query(`INSERT INTO cadmiv_push_envios(chave,assinatura_id,validade_ate,tipo,criado_em,tentar_em) VALUES($1,$2,$3,$4,$5,$5) ON CONFLICT DO NOTHING`,[chave,v.assinatura_id,aviso.valido_ate,aviso.tipo,agora]);
 }
}
async function executarEnvios(db,{send,now=()=>new Date()}){
 const agora=now(),resumo={aceitos:0,expirados:0,cancelados:0,adiados:0,incertos:0};
 await prepararEnvios(db,agora);
 // Uma interrupção depois do aceite do provedor não deve provocar novo envio cego.
 await db.query("UPDATE cadmiv_push_envios SET estado='INCERTO' WHERE estado='ENVIANDO' AND tentar_em<$1::timestamptz-interval '10 minutes'",[agora]);
 const {rows}=await db.query(`SELECT e.*,s.assinatura,v.status,v.ativado_em,v.renovado_em,v.validade_ate AS validade_atual
 FROM cadmiv_push_envios e JOIN cadmiv_push_assinaturas s ON s.id=e.assinatura_id
 JOIN cadmiv_veiculos v ON v.cliente_id=s.cliente_id
 WHERE e.estado='PENDENTE' AND e.tentar_em<=$1 ORDER BY e.criado_em,e.chave LIMIT 50`,[agora]);
 // Cinco requisições por vez: cada assinatura é reivindicada atomicamente no banco.
 let indice=0;
 async function processar(){
  while(indice<rows.length){
   const e=rows[indice++];let aviso;
   if(e.tipo!=='teste'){
    aviso=lembrete({...e,validade_ate:e.validade_atual},now());
    if(!aviso||aviso.tipo!==e.tipo||new Date(aviso.valido_ate).getTime()!==new Date(e.validade_ate).getTime()){
     await db.query("UPDATE cadmiv_push_envios SET estado='CANCELADO' WHERE chave=$1 AND estado='PENDENTE'",[e.chave]);resumo.cancelados++;continue;
    }
   }
   const claim=await db.query("UPDATE cadmiv_push_envios SET estado='ENVIANDO',tentar_em=$2,tentativas=tentativas+1 WHERE chave=$1 AND estado='PENDENTE' AND tentar_em<=$2 RETURNING chave",[e.chave,now()]);
   if(!claim.rows.length)continue;
   try{
    const assinatura=assinaturaValida(e.assinatura);
    await send(assinatura,e.tipo==='teste'?payloadTeste():payloadRenovacao(e,aviso),e.chave);
    await db.query("UPDATE cadmiv_push_envios SET estado='ENVIADO',enviado_em=$2 WHERE chave=$1",[e.chave,now()]);resumo.aceitos++;
   }catch(error){
    if([404,410].includes(error.statusCode)){
     await db.query('DELETE FROM cadmiv_push_assinaturas WHERE id=$1',[e.assinatura_id]);resumo.expirados++;
    }else if(error.statusCode===429&&e.tentativas<4){
     await db.query("UPDATE cadmiv_push_envios SET estado='PENDENTE',tentar_em=$2::timestamptz+interval '1 hour' WHERE chave=$1",[e.chave,now()]);resumo.adiados++;
    }else{
     await db.query("UPDATE cadmiv_push_envios SET estado='INCERTO' WHERE chave=$1",[e.chave]);resumo.incertos++;
    }
    // Não registrar endpoints, chaves, corpo do provedor ou dados do cliente.
    console.error('CADMIV push: envio pendente de conferência. HTTP='+([400,401,403,404,410,429,500,502,503,504].includes(error.statusCode)?error.statusCode:'NA'));
   }
  }
 }
 await Promise.all(Array.from({length:Math.min(5,rows.length)},processar));
 const contagem=await db.query("SELECT count(*)::int AS n FROM cadmiv_push_envios WHERE estado IN ('INCERTO','ENVIANDO')");
 resumo.pendentes_conferencia=contagem.rows[0].n;
 return resumo;
}
function instalarPush(app,db,{wrap,current,origin,env=process.env,send:enviar}){
 const config=configuracao(env,origin),send=config?(enviar||criarTransporte(config)):null;let executando=false;
 app.get('/api/me/notificacoes/config',wrap(async(req,res)=>{await current(req);res.json({habilitado:!!config,chave_publica:config?.publicKey||null});}));
 app.post('/api/me/notificacoes/conferir',wrap(async(req,res)=>{
  const id=await current(req),endpoint=endpointValido(req.body?.endpoint);
  const {rows}=await db.query('SELECT id FROM cadmiv_push_assinaturas WHERE id=$1 AND cliente_id=$2',[digest(endpoint),id]);res.json({ativa:rows.length>0});
 }));
 app.post('/api/me/notificacoes',wrap(async(req,res)=>{
  const id=await current(req);if(!config)throw fail(409,'As notificações ainda estão em preparação.');
  if(req.body?.consentimento!==true||req.body?.versao!=='2026-12-10')throw fail(400,'Autorize o recebimento de notificações neste aparelho.');
  const assinatura=assinaturaValida(req.body?.assinatura),chave=digest(assinatura.endpoint);
  const {rows}=await db.query(`INSERT INTO cadmiv_push_assinaturas(id,cliente_id,assinatura,consentido_em,versao)
   SELECT $1,$2,$3,now(),'2026-12-10' WHERE (SELECT count(*) FROM cadmiv_push_assinaturas WHERE cliente_id=$2)<10 OR EXISTS(SELECT 1 FROM cadmiv_push_assinaturas WHERE id=$1 AND cliente_id=$2)
   ON CONFLICT(id) DO UPDATE SET assinatura=EXCLUDED.assinatura,consentido_em=now(),versao=EXCLUDED.versao WHERE cadmiv_push_assinaturas.cliente_id=EXCLUDED.cliente_id RETURNING id`,[chave,id,JSON.stringify(assinatura)]);
  if(!rows.length)throw fail(409,'Desative e ative novamente as notificações neste aparelho. É permitido cadastrar até dez aparelhos por conta.');
  res.json({ativa:true});
 }));
 app.delete('/api/me/notificacoes',wrap(async(req,res)=>{
  const id=await current(req),endpoint=endpointValido(req.body?.endpoint);
  await db.query('DELETE FROM cadmiv_push_assinaturas WHERE id=$1 AND cliente_id=$2',[digest(endpoint),id]);res.json({ativa:false});
 }));
 app.post('/api/me/notificacoes/testar',wrap(async(req,res)=>{
  const id=await current(req);if(!config)throw fail(409,'As notificações ainda estão em preparação.');
  const endpoint=endpointValido(req.body?.endpoint),assinatura=digest(endpoint);
  if(!(await db.query('SELECT id FROM cadmiv_push_assinaturas WHERE id=$1 AND cliente_id=$2',[assinatura,id])).rows.length)throw fail(404,'Ative as notificações neste aparelho antes de testar.');
  const limite=await db.query(`INSERT INTO cadmiv_limites(chave,quantidade,expira) VALUES($1,1,now()+interval '1 hour') ON CONFLICT(chave) DO UPDATE SET quantidade=CASE WHEN cadmiv_limites.expira<now() THEN 1 ELSE cadmiv_limites.quantidade+1 END,expira=CASE WHEN cadmiv_limites.expira<now() THEN now()+interval '1 hour' ELSE cadmiv_limites.expira END RETURNING quantidade`,[digest('push-teste:'+id)]);
  if(limite.rows[0].quantidade>3)throw fail(429,'Limite de três testes de notificação por hora.');
  const chave=digest('teste:'+crypto.randomUUID()),agora=new Date();
  await db.query("INSERT INTO cadmiv_push_envios(chave,assinatura_id,tipo,criado_em,tentar_em) VALUES($1,$2,'teste',$3,$3)",[chave,assinatura,agora]);
  res.json({mensagem:'Teste preparado. Aguarde o recebimento do aviso neste aparelho.'});
 }));
 app.post('/api/interno/notificacoes-renovacao',wrap(async(req,res)=>{
  const informado=req.get('Authorization')||'';
  if(!config){
   console.error('CADMIV push diagnostico: NOTIFICACOES_DESATIVADAS. Confira CADMIV_PUSH_ENABLED no servico em execucao.');
   throw fail(401,'Acesso não autorizado.');
  }
  if(!crypto.timingSafeEqual(Buffer.from(digest(informado)),Buffer.from(digest('Bearer '+config.token)))){
   console.error('CADMIV push diagnostico: CHAVE_DIVERGENTE. A chave recebida nao corresponde a CADMIV_PUSH_JOB_TOKEN do servico em execucao.');
   throw fail(401,'Acesso não autorizado.');
  }
  if(executando)return res.status(409).json({erro:'Verificação já em andamento.'});
  executando=true;
  try{const resumo=await executarEnvios(db,{send});res.status(resumo.pendentes_conferencia?503:200).json(resumo);}
  finally{executando=false;}
 }));
}
module.exports={endpointValido,assinaturaValida,configuracao,criarTransporte,payloadRenovacao,executarEnvios,instalarPush};
