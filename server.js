'use strict';
const express = require('express');
const financeiro = require('./financeiro');
const { criarPix } = require('./efi-pix');
const {vigencia}=require('./vigencia');
const QRCode = require('qrcode');
const { createResetMailer,createRenewalMailer,createLoginMailer } = require('./email');
const {iniciarLembretes}=require('./lembretes');
const {instalarPush}=require('./push-renovacao');
const { prepararFoto } = require('./fotos');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { Pool } = require('pg');
const scrypt = promisify(crypto.scrypt);
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const fail = (status, message) => Object.assign(new Error(message), { status });
function normalizeChassi(value) {
  if (typeof value !== 'string' || value.length > 128 || !/^[A-Za-z0-9 .\/\t\r\n-]+$/.test(value)) throw fail(400, 'Identificação inválida: use letras, números, espaços, ponto, barra ou hífen.');
  const result = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!result || result.length > 64) throw fail(400, 'Informe uma identificação de até 64 letras e números.');
  return result;
}
function text(value, label, max = 200, required = true) {
  if (value == null && !required) return '';
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw fail(400, `Confira o Campo ${label}.`);
  return value.trim();
}
function phone(value) {
  const result = text(value, 'telefone', 30).replace(/[ ()+.-]/g, '');
  if (!/^\d{10,13}$/.test(result)) throw fail(400, 'Telefone Inválido. Use sempre o mesmo formato com DDD.');
  return result;
}
function cpf(value) {
  const result = text(value, 'CPF', 14).replace(/[.-]/g, '');
  if (!/^\d{11}$/.test(result) || /^(\d)\1{10}$/.test(result)) throw fail(400, 'CPF inválido.');
  for (let n = 9; n <= 10; n++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Number(result[i]) * (n + 1 - i);
    if ((sum * 10 % 11) % 10 !== Number(result[n])) throw fail(400, 'CPF inválido.');
  }
  return result;
}
function adult(value, now = new Date()) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw fail(400, 'Informe a Data de Nascimento Completa.');
  const date = new Date(value + 'T12:00:00Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value || +value.slice(0,4) < 1900) throw fail(400, 'Data de Nascimento Inválida.');
  const today = now.toISOString().slice(0, 10);
  const age = +today.slice(0,4) - +value.slice(0,4) - (today.slice(5) < value.slice(5) ? 1 : 0);
  if (age < 18) throw fail(400, 'O Titular deve ter pelo menos 18 anos de Idade.');
  return value;
}
const privateKeys = ['cep','logradouro','numero','bairro','cidade','uf','contato_emergencia','telefone_emergencia','sangue','latex','medicamentos','medico','telefone_medico'];
const requiredPrivate = ['cep','logradouro','numero','bairro','cidade','uf','contato_emergencia','telefone_emergencia','latex','medicamentos'];
function validateRegistration(b,{permitirTipoLegado=false}={}) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw fail(400, 'Cadastro inválido.');
  const d = { nome:text(b.nome,'nome'), cpf:cpf(b.cpf), telefone:phone(b.telefone), email:text(b.email,'e-mail',254), nascimento:adult(b.nascimento) };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) throw fail(400,'E-mail inválido.');
  if (typeof b.senha !== 'string' || b.senha.length < 12 || b.senha.length > 128) throw fail(400,'Use uma Senha de 12 a 128 caracteres.');
  d.senha=b.senha; d.marca=text(b.marca,'Marca do Veículo',100); d.modelo=text(b.modelo,'modelo',100);
  if (!['bike_comum','bike_sem_acelerador','bike_com_acelerador','bike_esportiva_alto_custo','bike_triciclo_comum','bike_triciclo_especial','patinete','monociclo','patinete_comum','patinete_eletrico','monociclo_comum','monociclo_eletrico'].includes(d.modelo)) throw fail(400,'Modelo inválido.');
  d.chassi=normalizeChassi(b.chassi); d.cor=text(b.cor,'cor',80); d.origem_sem_nota=b.origem_sem_nota||null;
  d.tipo_identificacao=b.tipo_identificacao??null;
  if(!(permitirTipoLegado&&d.tipo_identificacao===null)&&!['chassi','serie','placa'].includes(d.tipo_identificacao))throw fail(400,'Selecione Chassi, Série ou Placa para identificar o número do veículo.');
  if(d.origem_sem_nota!==null&&!['doacao','presente'].includes(d.origem_sem_nota))throw fail(400,'Selecione doação ou presente.');
  d.nota_fiscal=text(b.nota_fiscal,'nota fiscal',100,!d.origem_sem_nota);
  if(d.origem_sem_nota&&d.nota_fiscal)throw fail(400,'Informe a nota fiscal ou escolha doação/presente, não ambos.'); d.ano=text(b.ano,'ano',4);
  if (!/^\d{4}$/.test(d.ano) || +d.ano < 1900 || +d.ano > new Date().getUTCFullYear()+1) throw fail(400,'Ano de fabricação inválido.');
  if (!['novo','usado'].includes(b.estado_conservacao)) throw fail(400,'Selecione o estado de conservação.');
  d.estado_conservacao=b.estado_conservacao;
  if (b.cadastro_anterior !== 'Não') throw fail(409,'Veículo com Cadastro Anterior: procure o Antigo Proprietário para que faça a  Transferência Legal do Veículo.');
  if (!['1','2','3'].includes(b.combo)) throw fail(400,'Selecione um Plano.');
  d.combo=b.combo; d.privado={};
  for (const key of privateKeys) d.privado[key]=text(b[key],key,300,requiredPrivate.includes(key));
  if(b.autorizar_saude!==undefined&&!['sim','nao'].includes(b.autorizar_saude))throw fail(400,'Escolha: Sim ou Não para a Divulgação dos seus Dados de Saúde.');
  d.privado.autorizar_saude=b.autorizar_saude||'nao';
  d.dependentes=[];
  for(let i=1;i<Number(b.combo);i++) d.dependentes.push({nome:text(b['dep'+i+'_nome'],'nome do dependente'),parentesco:text(b['dep'+i+'_parentesco'],'parentesco',50)});
  if(d.dependentes.length && b.responsabilidade !== true) throw fail(400,'Confirme a Responsabilidade pelos Dependentes.');
  d.responsabilidade=b.responsabilidade===true;
  return d;
}
async function hashPassword(password) {
  const salt=crypto.randomBytes(16).toString('hex');
  return salt+':'+(await scrypt(password,salt,64)).toString('hex');
}
async function verifyPassword(password,stored) {
  if(typeof password!=='string'||password.length>128) return false;
  const [salt,hash]=stored.split(':');
  const actual=await scrypt(password,salt,64),expected=Buffer.from(hash,'hex');
  return actual.length===expected.length && crypto.timingSafeEqual(actual,expected);
}
async function migrate(db) {
  const c=await db.connect();
  try { await c.query('BEGIN'); await c.query('SELECT pg_advisory_xact_lock(72410831)'); await c.query(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8')); await c.query(fs.readFileSync(path.join(__dirname,'financeiro.sql'),'utf8')); await c.query('COMMIT'); }
  catch(e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}
function createApp(db,{production=false,origin='http://localhost:10000',sendResetEmail=null,sendLoginEmail=null,sendRenewalEmail=null,mailFrom=process.env.MAIL_FROM||'',adminClienteId=process.env.CADMIV_ADMIN_CLIENTE_ID||'',adminLogin=process.env.CADMIV_ADMIN_LOGIN||'',adminSenhaHash=process.env.CADMIV_ADMIN_SENHA_HASH||'',adminConsultaHash=process.env.CADMIV_ADMIN_CONSULTA_HASH||'',pix=null,pushEnv=process.env,sendPush=null}={}) {
  const resetTasks=new Set();
  const app=express(); app.locals.resetTasks=resetTasks; app.disable('x-powered-by'); if(production) app.set('trust proxy',1);
  app.use((req,res,next)=>{res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'});next();});
  app.use('/api/me/foto',express.json({limit:'1mb'}));
  app.use('/api/cadastros',express.json({limit:'3mb'}));
  app.use('/api/me',express.json({limit:'3mb'}));
  app.use(express.json({limit:'32kb'}));
  const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
  app.use('/api',(req,res,next)=>{
    if(req.method!=='GET'&&(req.get('X-CADMIV')!=='1'||!req.is('application/json')||(req.get('Origin')&&req.get('Origin')!==origin))) return res.status(403).json({erro:'Origem da Solicitação não Autorizada.'});
    next();
  });
  app.use('/api',wrap(async(req,res,next)=>{
    const sensitive=req.path==='/admin/consultar-cliente'||req.path==='/admin/historico'||req.path==='/admin/login'||req.path==='/login'||req.path.startsWith('/senha/')||req.path==='/login/recuperar'||req.path==='/alerta/desativar'||req.path==='/me/excluir'||(req.path==='/me'&&req.method==='PATCH');
    const key=digest(req.ip+':'+(sensitive?'acesso':'api'));
    const {rows}=await db.query(`INSERT INTO cadmiv_limites(chave,quantidade,expira) VALUES($1,1,now()+interval '10 minutes')
      ON CONFLICT(chave) DO UPDATE SET quantidade=CASE WHEN cadmiv_limites.expira<now() THEN 1 ELSE cadmiv_limites.quantidade+1 END,
      expira=CASE WHEN cadmiv_limites.expira<now() THEN now()+interval '10 minutes' ELSE cadmiv_limites.expira END RETURNING quantidade`,[key]);
    if(rows[0].quantidade>(sensitive?20:150)){res.set('Retry-After','600');return res.status(429).json({erro:'Muitas Tentativas. Aguarde alguns Minutos.'});} next();
  }));
  function cookie(req){return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('cadmiv_session='))?.slice('cadmiv_session='.length)||'';}
  async function current(req){
    const token=cookie(req);if(!/^[a-f0-9]{64}$/.test(token))throw fail(401,'Entre na sua Conta.');
    const {rows}=await db.query('SELECT cliente_id FROM cadmiv_sessoes WHERE token_hash=$1 AND expira>now()',[digest(token)]);
    if(!rows.length)throw fail(401,'Sessão Expirada. Entre Novamente.');return rows[0].cliente_id;
  }
  async function session(c,id){const token=crypto.randomBytes(32).toString('hex');await c.query("INSERT INTO cadmiv_sessoes(token_hash,cliente_id,expira) VALUES($1,$2,now()+interval '8 hours')",[digest(token),id]);return token;}
  instalarPush(app,db,{wrap,current,origin,env:pushEnv,send:sendPush});
  async function situacao(id){const {rows}=await db.query('SELECT status,ativado_em,renovado_em,validade_ate FROM cadmiv_veiculos WHERE cliente_id=$1',[id]);if(!rows.length)throw fail(404,'Cadastro não Localizado.');return {...rows[0],...vigencia(rows[0])};}
  app.get('/api/me/pix',wrap(async(req,res)=>{
    const id=await current(req);
    res.json(pix ? await pix.estado(id,{qr:req.query.qr==='1'}) : {disponivel:false});
  }));
  app.post('/api/me/pix',wrap(async(req,res)=>{
    const id=await current(req);
    if(!pix)throw fail(409,'O Pix ainda não está Disponível.');
    res.json(await pix.emitir(id,req.body?.centavos));
  }));
  app.get('/pagamento-pix.js',(req,res)=>res.sendFile(path.join(__dirname,'pagamento-pix.js')));
  app.get('/api/me/renovacao',wrap(async(req,res)=>{
    const id=await current(req);
    const pagamento=pix?await pix.estado(id,{renovacao:true,qr:true}):{disponivel:false};
    res.json({...await situacao(id),pagamento_disponivel:pagamento.disponivel,pix:pagamento});
  }));
  app.post('/api/me/renovacao',wrap(async(req,res)=>{
    const id=await current(req);
    if(!pix)throw fail(409,'A Renovação por PIX ainda não está Disponível. Nenhuma Cobrança foi Gerada.');
    res.json(await pix.emitir(id,req.body?.centavos,{renovacao:true}));
  }));
  function setCookie(res,token,maxAge=28800000){res.cookie('cadmiv_session',token,{httpOnly:true,secure:production,sameSite:'strict',maxAge,path:'/'});}
  app.get('/healthz',wrap(async(req,res)=>{await db.query('SELECT 1');res.json({status:'ok'});}));
  app.post('/api/chassi/verificar',wrap(async(req,res)=>{const {rows}=await db.query('SELECT 1 FROM cadmiv_veiculos WHERE chassi_normalizado=$1',[normalizeChassi(req.body.chassi)]);res.json({cadastrado:rows.length>0});}));
  app.post('/api/cadastros',wrap(async(req,res)=>{
    if(req.body?.aceito_contato!==true||req.body?.versao_contato!=='2026-10-09')throw fail(400,'Li e aceito o aviso de contato em caso de Furto ou Roubo nos Termos de Uso antes de Cadastrar.');
    const b=validateRegistration(req.body),fotos=req.body.fotos??[],imagens=[];
    b.privado.aceite_contato={aceito:true,versao:'2026-10-09',registrado_em:new Date().toISOString()};
    if(req.body.autorizar_saude!==undefined){b.privado.saude_escolha_em=new Date().toISOString();b.privado.saude_aviso_versao='2026-09-26';}
    if(!Array.isArray(fotos)||fotos.length>Number(b.combo))throw fail(400,'Confira as Fotos do Plano Escolhido.');
    for(const foto of fotos){if(foto===null){imagens.push(null);continue;}try{imagens.push(await prepararFoto(foto));}catch(e){throw fail(400,e.message);}}
    const passwordHash=await hashPassword(b.senha),c=await db.connect();
    try{
      await c.query('BEGIN');
      const id=crypto.randomUUID(),vehicleId=crypto.randomUUID(),codigo=crypto.randomBytes(24).toString('hex');
      await c.query(`INSERT INTO cadmiv_clientes(id,nome,cpf,telefone,email,nascimento,senha_hash,privado,dependentes,responsabilidade) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[id,b.nome,b.cpf,b.telefone,b.email,b.nascimento,passwordHash,JSON.stringify(b.privado),JSON.stringify(b.dependentes),b.responsabilidade]);
      await c.query(`INSERT INTO cadmiv_veiculos(id,cliente_id,codigo,chassi,marca,modelo,cor,nota_fiscal,ano,estado_conservacao,combo) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[vehicleId,id,codigo,b.chassi,b.marca,b.modelo,b.cor,b.nota_fiscal,b.ano,b.estado_conservacao,b.combo]);
      await c.query('UPDATE cadmiv_veiculos SET origem_sem_nota=$1 WHERE id=$2',[b.origem_sem_nota,vehicleId]);
      await c.query('UPDATE cadmiv_veiculos SET tipo_identificacao=$1 WHERE id=$2',[b.tipo_identificacao,vehicleId]);
      for(let i=0;i<imagens.length;i++)if(imagens[i])await c.query('INSERT INTO cadmiv_fotos(cliente_id,posicao,imagem) VALUES($1,$2,$3)',[id,i,imagens[i]]);
      const token=await session(c,id);await c.query('COMMIT');setCookie(res,token);res.status(201).json({codigo,status:'PENDENTE'});
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }));
  app.post('/api/login/recuperar',wrap(async(req,res)=>{
    if(!sendLoginEmail)throw fail(503,'A Recuperação do login por e-mail ainda não está Disponível. Tente novamente mais tarde.');
    const email=text(req.body?.email,'e-mail',254).toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail(400,'Informe um e-mail Válido.');
    const key=digest('recuperacao-login:'+email);
    const {rows:limit}=await db.query(`INSERT INTO cadmiv_limites(chave,quantidade,expira) VALUES($1,1,now()+interval '10 minutes')
      ON CONFLICT(chave) DO UPDATE SET quantidade=CASE WHEN cadmiv_limites.expira<now() THEN 1 ELSE cadmiv_limites.quantidade+1 END,
      expira=CASE WHEN cadmiv_limites.expira<now() THEN now()+interval '10 minutes' ELSE cadmiv_limites.expira END RETURNING quantidade`,[key]);
    res.status(202).json({mensagem:'Se esse e-mail estiver Cadastrado, enviaremos o Telefone usado como login. Confira sua caixa de entrada e a pasta de spam. Se já solicitou, aguarde antes de tentar novamente.'});
    if(limit[0].quantidade>3)return;
    const task=(async()=>{
      const {rows}=await db.query('SELECT telefone FROM cadmiv_clientes WHERE lower(email)=$1 ORDER BY telefone',[email]);
      if(!rows.length)return;
      await sendLoginEmail({to:email,telefones:rows.map(row=>row.telefone),url:new URL('/login.html',origin).href});
    })().catch(()=>console.error('[RECUPERACAO_LOGIN] Falha ao Consultar ou enviar Lembrete.'));
    resetTasks.add(task);task.finally(()=>resetTasks.delete(task));
  }));
  app.post('/api/senha/solicitar',wrap(async(req,res)=>{
    if(!sendResetEmail)throw fail(503,'A Recuperação por e-mail ainda não está Disponível. Tente novamente mais tarde.');
    const telefone=phone(req.body.telefone),email=text(req.body.email,'e-mail',254).toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail(400,'Informe um e-mail Válido.');
    const key=digest('recuperacao:'+telefone);
    const {rows:limit}=await db.query(`INSERT INTO cadmiv_limites(chave,quantidade,expira) VALUES($1,1,now()+interval '10 minutes')
      ON CONFLICT(chave) DO UPDATE SET quantidade=CASE WHEN cadmiv_limites.expira<now() THEN 1 ELSE cadmiv_limites.quantidade+1 END,
      expira=CASE WHEN cadmiv_limites.expira<now() THEN now()+interval '10 minutes' ELSE cadmiv_limites.expira END RETURNING quantidade`,[key]);
    res.status(202).json({mensagem:'Se o Telefone e o e-mail corresponderem ao Cadastro, enviaremos um link. Confira também a pasta de spam. O link vale por 30 minutos.'});
    if(limit[0].quantidade>3)return;
    // O envio ocorre após a Resposta, sem revelar a existência da Conta pelo tempo do provedor.
    let etapaRecuperacao='banco';
    const task=(async()=>{
      const token=crypto.randomBytes(32).toString('hex'),tokenHash=digest(token),c=await db.connect();let recipient;
      try{
        await c.query('BEGIN');const {rows}=await c.query('SELECT id,email FROM cadmiv_clientes WHERE telefone=$1 AND lower(email)=$2 FOR UPDATE',[telefone,email]);
        if(!rows.length){await c.query('COMMIT');return;}
        recipient=rows[0].email;await c.query("INSERT INTO cadmiv_recuperacoes(token_hash,cliente_id,expira) VALUES($1,$2,now()+interval '30 minutes')",[tokenHash,rows[0].id]);await c.query('COMMIT');
      }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
      etapaRecuperacao='montagem_link';
      const url=new URL('/redefinir-senha.html',origin);url.hash='token='+token;
      etapaRecuperacao='envio_resend';
      try{await sendResetEmail({to:recipient,url:url.href});}
      catch(e){
        try{await db.query('DELETE FROM cadmiv_recuperacoes WHERE token_hash=$1',[tokenHash]);}
        catch{console.error('[RECUPERACAO] Falha ao invalidar token após erro de envio.');}
        throw e;
      }
    })().catch(e=>{
      // Somente códigos conhecidos; nunca registrar mensagens livres, tokens ou credenciais.
      const network=['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ECONNRESET','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE'];
      const raw=e?.cause?.code||e?.code;
      const code=network.includes(raw)?raw:(etapaRecuperacao==='banco'&&/^[0-9A-Z]{5}$/.test(raw||'')?raw:'nao_identificado');
      const status=Number.isInteger(e?.emailStatus)&&e.emailStatus>=400&&e.emailStatus<=599?e.emailStatus:'indisponivel';
      const types=['validation_error','missing_api_key','invalid_api_key','restricted_api_key','rate_limit_exceeded','daily_quota_exceeded','monthly_quota_exceeded','application_error','internal_server_error'];
      const type=types.includes(e?.emailType)?e.emailType:(['TimeoutError','AbortError'].includes(e?.name)?e.name:'nao_identificado');
      console.error('[RECUPERACAO] Falha; etapa='+etapaRecuperacao+'; HTTP='+status+'; tipo='+type+'; codigo='+code);
    });
    resetTasks.add(task);task.finally(()=>resetTasks.delete(task));
  }));
  app.post('/api/senha/redefinir',wrap(async(req,res)=>{
    const token=req.body.token,senha=req.body.senha;
    if(typeof token!=='string'||! /^[a-f0-9]{64}$/.test(token))throw fail(400,'Link inválido ou expirado. Solicite outro link.');
    if(typeof senha!=='string'||senha.length<12||senha.length>128)throw fail(400,'Use uma Senha de 12 a 128 caracteres.');
    const passwordHash=await hashPassword(senha),c=await db.connect();
    try{
      await c.query('BEGIN');
      const {rows}=await c.query('SELECT cliente_id FROM cadmiv_recuperacoes WHERE token_hash=$1 AND expira>now()',[digest(token)]);
      if(!rows.length)throw fail(400,'Link inválido ou expirado. Solicite outro link.');
      const id=rows[0].cliente_id;
      await c.query('SELECT id FROM cadmiv_clientes WHERE id=$1 FOR UPDATE',[id]);
      const used=await c.query('DELETE FROM cadmiv_recuperacoes WHERE token_hash=$1 AND expira>now() RETURNING cliente_id',[digest(token)]);
      if(!used.rows.length)throw fail(400,'Link inválido ou expirado. Solicite outro link.');
      await c.query('UPDATE cadmiv_clientes SET senha_hash=$1 WHERE id=$2',[passwordHash,id]);
      await c.query('DELETE FROM cadmiv_recuperacoes WHERE cliente_id=$1',[id]);
      await c.query('DELETE FROM cadmiv_sessoes WHERE cliente_id=$1',[id]);
      await c.query('COMMIT');setCookie(res,'',0);res.json({mensagem:'Senha Alterada. Entre com seu Telefone e a Nova Senha.'});
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }));
  app.post('/api/login',wrap(async(req,res)=>{
    const telefone=phone(req.body.telefone),c=await db.connect();
    try{
      await c.query('BEGIN');
      const {rows}=await c.query('SELECT id,senha_hash FROM cadmiv_clientes WHERE telefone=$1 FOR UPDATE',[telefone]);
      const valid=await verifyPassword(req.body.senha,rows[0]?.senha_hash||'0'.repeat(32)+':'+'0'.repeat(128));
      if(!rows.length||!valid)throw fail(401,'Telefone ou senha incorretos.');
      if(cookie(req))await c.query('DELETE FROM cadmiv_sessoes WHERE token_hash=$1',[digest(cookie(req))]);
      const v=await c.query('SELECT status,ativado_em,renovado_em,validade_ate FROM cadmiv_veiculos WHERE cliente_id=$1',[rows[0].id]);
      const token=await session(c,rows[0].id);await c.query('COMMIT');setCookie(res,token);res.json({ok:true,renovar:vigencia(v.rows[0]).vencido,alerta_ativo:v.rows[0].status==='ROUBO'});
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }));
  app.post('/api/logout',wrap(async(req,res)=>{
    if(typeof req.body?.push_endpoint==='string'&&req.body.push_endpoint.length<=2048){
      await db.query('DELETE FROM cadmiv_push_assinaturas WHERE id=$1 AND cliente_id IN (SELECT cliente_id FROM cadmiv_sessoes WHERE token_hash=$2)',[digest(req.body.push_endpoint),digest(cookie(req))]);
    }
    await db.query('DELETE FROM cadmiv_sessoes WHERE token_hash=$1',[digest(cookie(req))]);setCookie(res,'',0);res.json({ok:true});
  }));
  app.get('/api/me/foto/:posicao',wrap(async(req,res)=>{
    const id=await current(req),posicao=Number(req.params.posicao);
    if(!/^[0-2]$/.test(req.params.posicao))throw fail(400,'Cartão inválido.');
    const {rows}=await db.query('SELECT imagem FROM cadmiv_fotos WHERE cliente_id=$1 AND posicao=$2',[id,posicao]);
    if(!rows.length)return res.status(404).end();
    res.type('image/jpeg').send(Buffer.from(rows[0].imagem));
  }));
  app.post('/api/me/foto',wrap(async(req,res)=>{
    const id=await current(req),posicao=req.body.posicao;
    const {rows}=await db.query('SELECT dependentes FROM cadmiv_clientes WHERE id=$1',[id]);
    if(!Number.isInteger(posicao)||posicao<0||posicao>2||posicao>rows[0].dependentes.length)throw fail(400,'Cartão inválido para este Cadastro.');
    if(req.body.foto===null){await db.query('DELETE FROM cadmiv_fotos WHERE cliente_id=$1 AND posicao=$2',[id,posicao]);return res.json({ok:true});}
    let imagem;try{imagem=await prepararFoto(req.body.foto);}catch(e){throw fail(400,e.message);}
    await db.query('INSERT INTO cadmiv_fotos(cliente_id,posicao,imagem) VALUES($1,$2,$3) ON CONFLICT(cliente_id,posicao) DO UPDATE SET imagem=EXCLUDED.imagem',[id,posicao,imagem]);
    res.json({ok:true});
  }));
  app.get('/api/me/qr',wrap(async(req,res)=>{
    const id=await current(req),s=await situacao(id);
    if(s.vencido)throw fail(403,'Cartão Vencido. Renove antes de Imprimir.');
    if(!s.cartao_disponivel)throw fail(403,'Cartão Indisponível. A Liberação exige Cadastro Ativo após Confirmação do Pagamento.');
    const {rows}=await db.query('SELECT codigo FROM cadmiv_veiculos WHERE cliente_id=$1',[id]);
    if(!rows.length)throw fail(404,'Veículo não Localizado.');
    const url=new URL('/fiscalizacao.html',origin);url.hash='codigo='+rows[0].codigo;
    res.type('image/svg+xml').send(await QRCode.toString(url.href,{type:'svg',margin:4,errorCorrectionLevel:'M'}));
  }));
  app.get('/api/me',wrap(async(req,res)=>{
    const id=await current(req);const {rows}=await db.query(`SELECT c.nome,c.cpf,c.telefone,c.email,c.nascimento,c.responsabilidade,c.privado,c.dependentes,v.nota_fiscal,v.origem_sem_nota,v.tipo_identificacao,v.ativado_em,v.renovado_em,v.validade_ate,v.ano,v.estado_conservacao,v.combo,v.codigo,v.chassi_normalizado AS chassi,v.marca,v.modelo,v.cor,v.status,v.criado_em FROM cadmiv_clientes c JOIN cadmiv_veiculos v ON v.cliente_id=c.id WHERE c.id=$1`,[id]);const agora=new Date();res.json({...rows[0],...vigencia(rows[0],agora),agora_servidor:agora.toISOString()});
  }));
  app.patch('/api/me',wrap(async(req,res)=>{
    const id=await current(req),body=req.body;
    const allowed=['telefone','email','nascimento','marca','modelo','cor','ano','estado_conservacao','dep1_nome','dep1_parentesco','dep2_nome','dep2_parentesco','responsabilidade','senha_atual','fotos','autorizar_saude',...privateKeys];
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k)))throw fail(400,'Nome, CPF, Chassi, Nota Fiscal, plano e situação não podem ser alterados.');
    const c=await db.connect();try{
      await c.query('BEGIN');const {rows}=await c.query('SELECT c.*,v.chassi,v.tipo_identificacao,v.marca,v.modelo,v.cor,v.nota_fiscal,v.origem_sem_nota,v.ano,v.estado_conservacao,v.combo FROM cadmiv_clientes c JOIN cadmiv_veiculos v ON v.cliente_id=c.id WHERE c.id=$1 FOR UPDATE OF c,v',[id]);
      if(!rows.length)throw fail(401,'Entre novamente na sua conta.');const old=rows[0];
      if(!await verifyPassword(body.senha_atual,old.senha_hash))throw fail(401,'Confirme sua Senha Atual para Salvar.');
      const base={...old.privado,nome:old.nome,cpf:old.cpf,telefone:old.telefone,email:old.email,nascimento:String(old.nascimento instanceof Date?old.nascimento.toISOString():old.nascimento).slice(0,10),marca:old.marca,modelo:old.modelo,cor:old.cor,nota_fiscal:old.nota_fiscal,origem_sem_nota:old.origem_sem_nota,ano:String(old.ano),estado_conservacao:old.estado_conservacao,combo:String(old.combo),responsabilidade:old.responsabilidade};
      old.dependentes.forEach((d,i)=>{base['dep'+(i+1)+'_nome']=d.nome;base['dep'+(i+1)+'_parentesco']=d.parentesco;});
      const d=validateRegistration({...base,...body,senha:body.senha_atual,chassi:old.chassi,tipo_identificacao:old.tipo_identificacao,cadastro_anterior:'Não'},{permitirTipoLegado:true});
      for(const key of ['saude_escolha_em','saude_aviso_versao'])if(old.privado[key])d.privado[key]=old.privado[key];
      if(old.privado.aceite_contato)d.privado.aceite_contato=old.privado.aceite_contato;
      if(body.autorizar_saude!==undefined&&(body.autorizar_saude!==old.privado.autorizar_saude||!old.privado.saude_escolha_em)){
        d.privado.saude_escolha_em=new Date().toISOString();d.privado.saude_aviso_versao='2026-09-26';
      }
      const fotos=body.fotos??{};if(!fotos||typeof fotos!=='object'||Array.isArray(fotos)||Object.keys(fotos).some(k=>!(/^[0-2]$/.test(k))||Number(k)>=old.combo))throw fail(400,'Confira as fotos do seu plano.');
      const images=[];for(const [pos,value] of Object.entries(fotos)){try{images.push([Number(pos),value===null?null:await prepararFoto(value)]);}catch(e){throw fail(400,e.message);}}
      await c.query('UPDATE cadmiv_clientes SET telefone=$1,email=$2,nascimento=$3,privado=$4,dependentes=$5,responsabilidade=$6 WHERE id=$7',[d.telefone,d.email,d.nascimento,JSON.stringify(d.privado),JSON.stringify(d.dependentes),d.responsabilidade,id]);
      await c.query('UPDATE cadmiv_veiculos SET marca=$1,modelo=$2,cor=$3,ano=$4,estado_conservacao=$5 WHERE cliente_id=$6',[d.marca,d.modelo,d.cor,d.ano,d.estado_conservacao,id]);
      for(const [pos,image] of images){if(image===null)await c.query('DELETE FROM cadmiv_fotos WHERE cliente_id=$1 AND posicao=$2',[id,pos]);else await c.query('INSERT INTO cadmiv_fotos(cliente_id,posicao,imagem) VALUES($1,$2,$3) ON CONFLICT(cliente_id,posicao) DO UPDATE SET imagem=EXCLUDED.imagem',[id,pos,image]);}
      // Alterar telefone/e-mail invalida links antigos de recuperação.
      if(d.telefone!==old.telefone||d.email!==old.email)await c.query('DELETE FROM cadmiv_recuperacoes WHERE cliente_id=$1',[id]);
      await c.query('COMMIT');res.json({ok:true});
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }));
  app.post('/api/me/excluir',wrap(async(req,res)=>{
    const id=await current(req);if(req.body.confirmacao!=='EXCLUIR'||!['venda','doacao','outro'].includes(req.body.motivo))throw fail(400,'Escolha o motivo e digite EXCLUIR para confirmar.');
    const c=await db.connect();try{
      await c.query('BEGIN');const {rows}=await c.query('SELECT senha_hash FROM cadmiv_clientes WHERE id=$1 FOR UPDATE',[id]);
      if(!rows.length||!await verifyPassword(req.body.senha,rows[0].senha_hash))throw fail(401,'Senha incorreta.');
      await c.query('DELETE FROM cadmiv_veiculos WHERE cliente_id=$1',[id]);
      await c.query('DELETE FROM cadmiv_clientes WHERE id=$1',[id]);
      await c.query('COMMIT');setCookie(res,'',0);res.json({ok:true});
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }));
  app.post('/api/alerta',wrap(async(req,res)=>{
    const id=await current(req);const {rows}=await db.query('SELECT senha_hash FROM cadmiv_clientes WHERE id=$1',[id]);
    if(!await verifyPassword(req.body.senha,rows[0].senha_hash))throw fail(401,'Senha incorreta.');
    const c=await db.connect();
    try{
      await c.query('BEGIN');
      const vehicle=await c.query('SELECT status,ativado_em,renovado_em,validade_ate FROM cadmiv_veiculos WHERE cliente_id=$1 FOR UPDATE',[id]);
      const v=vehicle.rows[0];
      if(!v||!['ATIVO','ROUBO','ADORMECIDO'].includes(v.status))throw fail(409,'O Cadastro não está Ativo para Acionar o Alerta de Furto ou Roubo.');
      if(vigencia(v).vencido)throw fail(409,'Seu Cartão Digital está Vencido. Acesse Fazer Renovação do Cartão Digital na página de Acesso.');
      await c.query("UPDATE cadmiv_veiculos SET status='ROUBO' WHERE cliente_id=$1",[id]);
      await c.query('COMMIT');res.json({status:'ROUBO'});
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }));
  app.post('/api/alerta/desativar',wrap(async(req,res)=>{
    const id=await current(req),c=await db.connect();
    try{
      await c.query('BEGIN');
      const {rows:clientes}=await c.query('SELECT senha_hash FROM cadmiv_clientes WHERE id=$1 FOR UPDATE',[id]);
      if(!clientes.length||!await verifyPassword(req.body?.senha,clientes[0].senha_hash))throw fail(401,'Senha incorreta.');
      const {rows}=await c.query('SELECT status,ativado_em,renovado_em,validade_ate FROM cadmiv_veiculos WHERE cliente_id=$1 FOR UPDATE',[id]);
      const v=rows[0];
      if(!v||v.status!=='ROUBO')throw fail(409,'Não há Alerta de Furto ou Roubo Ativo neste Cadastro.');
      const status=vigencia(v).vencido?'ADORMECIDO':'ATIVO';
      await c.query('UPDATE cadmiv_veiculos SET status=$2 WHERE cliente_id=$1',[id,status]);
      await c.query('COMMIT');res.json({status});
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }));
  app.post('/api/consultar',wrap(async(req,res)=>{
    const porChassi=req.body.chassi!==undefined;
    const result=await db.query('SELECT v.status,v.ativado_em,v.renovado_em,v.validade_ate,v.marca,v.modelo,v.cor,v.tipo_identificacao,v.chassi_normalizado AS chassi,c.telefone,c.privado FROM cadmiv_veiculos v JOIN cadmiv_clientes c ON c.id=v.cliente_id WHERE '+(porChassi?'v.chassi_normalizado':'v.codigo')+'=$1',[porChassi?normalizeChassi(req.body.chassi):text(req.body.codigo,'código',64)]);
    if(!result.rows.length)return res.json({status:'INVALIDO',mensagem:'Veículo não Localizado na base CADMIV.'});
    const messages={PENDENTE:'Cadastro em Andamento — ainda não ativo.',ATIVO:'Cadastro Ativo.',ROUBO:'Alerta de Furto ou Roubo registrado pelo Titular.',DESATIVADO:'Cadastro desativado.',ADORMECIDO:'Cadastro Aguardando Renovação.'};
    const r={...result.rows[0],...vigencia(result.rows[0])},publico={status:r.status,mensagem:messages[r.status],marca:r.marca,modelo:r.modelo,cor:r.cor,chassi:r.chassi,tipo_identificacao:r.tipo_identificacao};
    if(r.status==='ROUBO')publico.telefone=r.telefone;
    // Nunca retornar o objeto privado inteiro. Cadastros antigos permanecem sem divulgação.
    if(r.privado?.autorizar_saude==='sim'&&r.privado.saude_escolha_em&&r.privado.saude_aviso_versao==='2026-09-26'){
      publico.saude={};for(const key of ['sangue','latex','medicamentos','contato_emergencia','telefone_emergencia','medico','telefone_medico'])if(typeof r.privado[key]==='string'&&r.privado[key].trim())publico.saude[key]=r.privado[key];
    }
    res.json(publico);
  }));
  app.get('/',(req,res)=>res.sendFile(path.join(__dirname,'index.html')));
  app.get('/validar',(req,res)=>res.redirect('/validar.html'));
  for(const page of ['index.html','apresentacao.html','fiscalizacao.html','termos.html','termos.js','cadastro.html','login.html','alerta.html','cadastro.js','cadastro-edicao.js','cliente.js','recuperar-senha.html','redefinir-senha.html','senha.js','cartao.js','renovacao.js','aviso-renovacao.js','notificacoes.js','cadmiv-push-sw.js','cadmiv-icone-192.png','cadmiv-icone-512.png'])app.get('/'+page,(req,res)=>res.sendFile(path.join(__dirname,page)));
  app.get('/cadmiv.webmanifest',(req,res)=>res.type('application/manifest+json').sendFile(path.join(__dirname,'cadmiv.webmanifest')));
  for(const page of ['botao.html','cartao.html','validar.html'])app.get('/'+page,wrap(async(req,res)=>{try{const id=await current(req),s=await situacao(id);if(s.vencido&&!(page==='botao.html'&&s.status==='ROUBO'))return res.redirect('/login.html?renovar=1');if(page==='cartao.html'&&!s.cartao_disponivel)return res.redirect('/botao.html');}catch(e){if(e.status===401)return res.redirect('/login.html');throw e;}res.sendFile(path.join(__dirname,page));}));
  const acessoAdmin=require('./admin')(app,db,{wrap,production,verifyPassword,phone,text,login:adminLogin,senhaHash:adminSenhaHash,consultaHash:adminConsultaHash});
  async function admin(req){
    if(acessoAdmin.habilitado)return acessoAdmin.autenticar(req);
    if(!adminClienteId)throw fail(403,'Painel privado: administrador ainda não configurado.');
    if(await current(req)!==adminClienteId)throw fail(403,'Acesso Restrito ao Administrador.');
  }
  app.post('/api/admin/testar-email-renovacao',wrap(async(req,res)=>{
    await admin(req);
    if(!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(adminSenhaHash)||!await verifyPassword(req.body?.senha,adminSenhaHash))throw fail(401,'Confirme sua senha de entrada no painel.');
    if(!sendRenewalEmail||!mailFrom)throw fail(409,'O serviço de e-mail não está configurado.');
    const email=text(req.body?.email,'e-mail',254);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail(400,'Confira o e-mail de destino.');
    const plano=Number(req.body?.plano);if(![1,2,3].includes(plano))throw fail(400,'Selecione um plano.');
    const p=(await financeiro.planos(db)).find(p=>p.id===plano);
    const chave=digest('teste-email-renovacao:'+adminLogin);
    const limite=await db.query(`INSERT INTO cadmiv_limites(chave,quantidade,expira) VALUES($1,1,now()+interval '1 hour') ON CONFLICT(chave) DO UPDATE SET quantidade=CASE WHEN cadmiv_limites.expira<now() THEN 1 ELSE cadmiv_limites.quantidade+1 END,expira=CASE WHEN cadmiv_limites.expira<now() THEN now()+interval '1 hour' ELSE cadmiv_limites.expira END RETURNING quantidade`,[chave]);
    if(limite.rows[0].quantidade>3)throw fail(429,'Limite de Três Testes por Hora. Confira sua caixa de entrada e o spam.');
    const payload=require('./lembretes').montarLembrete({email,renovacao_centavos:p.renovacao_centavos},{tipo:'aviso',valido_ate:new Date(Date.now()+30*86400000).toISOString()},{from:mailFrom,origin,teste:true});
    try{await sendRenewalEmail({payload,key:'teste-renovacao-'+crypto.randomUUID()});}catch(cause){throw Object.assign(fail(502,'Não foi possível confirmar o envio. Confira sua caixa de entrada antes de tentar novamente.'),{code:'CADMIV_EMAIL_ENVIO',emailStatus:cause?.emailStatus,emailType:cause?.emailType,emailFailure:cause?.emailFailure});}
    res.json({mensagem:'O serviço de e-mail aceitou o envio do teste. Confira sua caixa de entrada e o spam; a entrega ainda precisa ser confirmada.'});
  }));
  app.get('/api/planos',wrap(async(req,res)=>res.json({planos:await financeiro.planos(db)})));
  app.get('/api/admin/financeiro',wrap(async(req,res)=>{await admin(req);res.json({...await financeiro.resumo(db),pix_disponivel:Boolean(pix)});}));
  app.put('/api/admin/planos',wrap(async(req,res)=>{
    await admin(req);
    const values=req.body?.centavos;
    if(!Array.isArray(values)||values.length!==3||values.some(n=>!Number.isSafeInteger(n)||n<1||n>100000000))throw fail(400,'Informe os três preços válidos em centavos.');
    const renovacoes=req.body?.renovacao_centavos;
    if(renovacoes!==undefined&&(!Array.isArray(renovacoes)||renovacoes.length!==3||renovacoes.some(n=>n!==null&&(!Number.isSafeInteger(n)||n<1||n>100000000))))throw fail(400,'Confira os três preços de renovação.');
    const c=await db.connect();try{await c.query('BEGIN');for(let i=0;i<3;i++){
      await c.query('UPDATE cadmiv_planos SET centavos=$1,atualizado_em=now() WHERE id=$2',[values[i],i+1]);
      if(renovacoes!==undefined)await c.query('UPDATE cadmiv_planos SET renovacao_centavos=$1 WHERE id=$2',[renovacoes[i],i+1]);
    }await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
    res.json({planos:await financeiro.planos(db)});
  }));
  for(const file of ['painel.html','painel.js','DEMONSTRACAO-RENOVACAO.html'])app.get('/'+file,wrap(async(req,res)=>{await admin(req);res.sendFile(path.join(__dirname,file));}));
  app.get('/precos.js',(req,res)=>res.sendFile(path.join(__dirname,'precos.js')));
  app.use((req,res)=>res.status(404).json({erro:'Página não encontrada.'}));
  app.use((err,req,res,next)=>{
    if(err.code==='23505')return res.status(409).json({erro:err.constraint==='cadmiv_veiculos_chassi_unique'?'Este identificador (chassi, número de série ou placa) já está cadastrado no CADMIV. Não é permitido criar outro Cadastro para este Veículo.':'Já existe Cadastro com estes Dados. Use o Acesso de Cliente Cadastrado.'});
    const status=err.status||503;
    if(status>=500){
      console.error('Falha na operação CADMIV:',err.code||'INTERNAL');
      if(req.path==='/api/admin/testar-email-renovacao'){
        // Somente categorias conhecidas e localização no código; nunca dados do pedido ou mensagem do provedor.
        const fases=['RESPOSTA_RESEND','TEMPO_ESGOTADO','CONEXAO'];
        const tipos=['validation_error','missing_api_key','invalid_api_key','restricted_api_key','rate_limit_exceeded','daily_quota_exceeded','monthly_quota_exceeded','application_error','internal_server_error'];
        const nomes=['TypeError','ReferenceError','RangeError','SyntaxError','Error','AbortError','TimeoutError'];
        const locais=String(err.stack||'').split('\n').slice(1).map(linha=>linha.match(/(?:^|[\\/])(email|lembretes|financeiro|server)\.js:(\d+):(\d+)/)).filter(Boolean).slice(0,5).map(m=>m[1]+'.js:'+m[2]+':'+m[3]);
        console.error('CADMIV teste de e-mail diagnóstico:',
          'Falha='+(fases.includes(err.emailFailure)?err.emailFailure:'OPERACAO_INTERNA'),
          'HTTP='+(Number.isInteger(err.emailStatus)&&err.emailStatus>=100&&err.emailStatus<=599?err.emailStatus:'NA'),
          'Categoria='+(tipos.includes(err.emailType)?err.emailType:'NA'),
          'Tipo='+(nomes.includes(err.name)?err.name:'Erro'),'Local='+locais.join(','));
      }
      if(req.path==='/api/me/pix'||req.path==='/api/me/renovacao'){
        const tipos=['TypeError','ReferenceError','RangeError','SyntaxError','Error','AbortError'];
        const tipo=tipos.includes(err.name)?err.name:'Erro';
        // Somente arquivo e linha dos quadros. Mensagem e resposta podem conter dados privados.
        const locais=String(err.stack||'').split('\n').slice(1)
          .map(linha=>linha.match(/(?:^|[\\/])(efi-pix|financeiro|server)\.js:(\d+):(\d+)/))
          .filter(Boolean).slice(0,5).map(match=>match[1]+'.js:'+match[2]+':'+match[3]);
        console.error('CADMIV Pix diagnóstico:',tipo,'Local='+locais.join(','));
      }
    }
    res.status(status).json({erro:status>=500?(req.path==='/api/admin/testar-email-renovacao'?'Não foi possível confirmar o envio do teste. Confira sua caixa de entrada antes de repetir. O diagnóstico foi registrado nos Logs do Render.':'Serviço temporariamente indisponível. Tente novamente.'):status===413?'Formulário muito Grande.':err.type==='entity.parse.failed'?'JSON inválido.':err.message});
  });return app;
}
async function start(){
  if(!process.env.DATABASE_URL)throw Error('Configure DATABASE_URL antes de iniciar.');
  const production=process.env.NODE_ENV==='production',origin=process.env.APP_ORIGIN||'http://localhost:10000';
  if(production&&(!process.env.APP_ORIGIN||!origin.startsWith('https://')))throw Error('Configure APP_ORIGIN com a URL HTTPS do site.');
  if(process.env.RENEWAL_REMINDERS_ENABLED==='true'&&(!process.env.RESEND_API_KEY||!process.env.MAIL_FROM||!origin.startsWith('https://')))throw Error('Configure RESEND_API_KEY, MAIL_FROM e APP_ORIGIN HTTPS antes de ativar os lembretes.');
  const db=new Pool({connectionString:process.env.DATABASE_URL,max:10,connectionTimeoutMillis:10000,idleTimeoutMillis:30000});
  const pix=criarPix(db);
  db.on('error',e=>console.error('Conexão PostgreSQL interrompida:',e.code||'DATABASE'));
  await migrate(db);
  const stopLembretes=process.env.RENEWAL_REMINDERS_ENABLED==='true'?
    iniciarLembretes(db,{send:createRenewalMailer(),origin,from:process.env.MAIL_FROM}):()=>{};
  const server=createApp(db,{production,origin,sendResetEmail:createResetMailer(),sendLoginEmail:createLoginMailer(),sendRenewalEmail:createRenewalMailer(),pix}).listen(process.env.PORT||10000,'0.0.0.0',()=>console.log('CADMIV iniciado com PostgreSQL.'));
  let consultando=false;
  async function consultarPix(){
    if(consultando)return;
    consultando=true;
    try{await pix.conciliar();}catch{console.error('CADMIV: falha na fila de consultas Pix.');}
    finally{consultando=false;}
  }
  const pixTimer=pix?setInterval(consultarPix,15000):null;
  if(pix)void consultarPix();
  const cleanup=setInterval(()=>db.query('DELETE FROM cadmiv_admin_sessoes WHERE expira<now(); DELETE FROM cadmiv_sessoes WHERE expira<now(); DELETE FROM cadmiv_limites WHERE expira<now(); DELETE FROM cadmiv_recuperacoes WHERE expira<now()').catch(()=>{}),3600000);cleanup.unref();
  const shutdown=()=>{stopLembretes();clearInterval(cleanup);clearInterval(pixTimer);server.close(()=>db.end().finally(()=>process.exit(0)));setTimeout(()=>process.exit(1),10000).unref();};process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
}
if(require.main===module)start().catch(e=>{console.error('CADMIV não iniciou:',e.code||(e.message.startsWith('Configure')?e.message:'verifique banco e configuração'));process.exit(1);});
module.exports={createApp,migrate,normalizeChassi,validateRegistration,adult,hashPassword,verifyPassword};
