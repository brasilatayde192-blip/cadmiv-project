'use strict';
const crypto=require('node:crypto');
const path=require('node:path');
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const fail=(status,message)=>Object.assign(new Error(message),{status});
module.exports=function instalarAdmin(app,db,{wrap,production,verifyPassword,phone,text,login,senhaHash,consultaHash}){
 const configurado=/^\d{10,13}$/.test(login)&&/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(senhaHash);
 // Mantém a versão das sessões existentes; não exige trocar configurações ou senhas.
 const versao=digest(login+':'+senhaHash+':'+(consultaHash||''));
 const dummy='0'.repeat(32)+':'+ '0'.repeat(128);
 const token=req=>(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('cadmiv_admin='))?.slice(13)||'';
 const setCookie=(res,value,maxAge=1800000)=>res.cookie('cadmiv_admin',value,{httpOnly:true,secure:production,sameSite:'strict',maxAge,path:'/'});
 async function autenticar(req){
  if(!configurado)throw fail(403,'Acesso administrativo ainda não configurado.');
  const t=token(req);if(!/^[a-f0-9]{64}$/.test(t))throw fail(401,'Entre no acesso de administrador.');
  const r=await db.query('SELECT token_hash FROM public.cadmiv_admin_sessoes WHERE token_hash=$1 AND versao=$2 AND expira>now()',[digest(t),versao]);
  if(!r.rows.length)throw fail(401,'Sessão administrativa expirada. Entre novamente.');
  return login;
 }
 async function autorizarConsulta(req){
  req.cadmivConsultaEtapa='SESSAO';
  await autenticar(req);
  req.cadmivConsultaEtapa='SENHA';
  if(!await verifyPassword(req.body?.senha,senhaHash))throw fail(403,'Senha de Administrador inválida.');
 }
 app.post('/api/admin/login',wrap(async(req,res)=>{
  let telefone='';try{telefone=phone(req.body?.telefone);}catch{}
  const senha=req.body?.senha;
  const valido=await verifyPassword(senha,configurado?senhaHash:dummy);
  if(!configurado||telefone!==login||!valido)throw fail(401,'Login ou senha de administrador inválidos.');
  const t=crypto.randomBytes(32).toString('hex');
  await db.query('INSERT INTO public.cadmiv_admin_sessoes(token_hash,versao,expira) VALUES($1,$2,now()+interval \'30 minutes\')',[digest(t),versao]);
  setCookie(res,t);res.json({destino:'/painel.html'});
 }));
 app.post('/api/admin/logout',wrap(async(req,res)=>{await db.query('DELETE FROM public.cadmiv_admin_sessoes WHERE token_hash=$1',[digest(token(req))]);setCookie(res,'',0);res.json({ok:true});}));

 // Bloqueia o fluxo anterior sem apagar solicitações ou históricos já existentes.
 app.all(['/api/admin/pedidos','/api/admin/pedidos/:id','/api/admin/historico'],wrap(async(req,res)=>{
  await autenticar(req);
  throw fail(410,'Solicitações e histórico de pedidos desativados. Use a Consulta de Cliente por Telefone.');
 }));

 app.post('/api/admin/consultar-cliente',wrap(async(req,res)=>{
  res.set('X-CADMIV-Consulta','janela-v2');
  await autorizarConsulta(req);
  req.cadmivConsultaEtapa='TELEFONE';
  const telefone=phone(req.body?.telefone);
  req.cadmivConsultaEtapa='CADASTRO';
  // Somente leitura e lista explícita de dados cadastrais; não envia senha, saúde ou fotos.
  const r=await db.query(`SELECT c.id,c.nome,c.cpf,c.telefone,c.email,c.nascimento,c.dependentes,c.criado_em,
    c.privado->>'cep' AS cep,c.privado->>'logradouro' AS logradouro,c.privado->>'numero' AS numero,
    c.privado->>'bairro' AS bairro,c.privado->>'cidade' AS cidade,c.privado->>'uf' AS uf,
    v.marca,v.modelo,v.cor,v.chassi_normalizado AS identificacao,v.tipo_identificacao,v.codigo,v.nota_fiscal,v.ano,v.combo,v.status,v.ativado_em
    FROM public.cadmiv_clientes c LEFT JOIN public.cadmiv_veiculos v ON v.cliente_id=c.id WHERE c.telefone=$1`,[telefone]);
  res.json({cliente:r.rows[0]||null});
 }));
 for(const file of ['admin-login.js','admin-login.html'])app.get('/'+file,(req,res)=>res.sendFile(path.join(__dirname,file)));
 app.get('/admin-consultas.js',wrap(async(req,res)=>{await autenticar(req);res.sendFile(path.join(__dirname,'admin-consultas.js'));}));

 // Identifica a falha sem registrar senha, telefone, dados do cliente ou resposta do banco.
 app.use((err,req,res,next)=>{
  if(req.path.replace(/\/+$/,'')==='/api/admin/consultar-cliente'&&(!err.status||err.status>=500)){
   const codigo=/^[A-Z0-9]{5}$/.test(String(err.code||''))?err.code:'INTERNO';
   const etapas=['SESSAO','SENHA','TELEFONE','CADASTRO'];
   const etapa=etapas.includes(req.cadmivConsultaEtapa)?req.cadmivConsultaEtapa:'ANTES_DA_CONSULTA';
   const encontrado=/(?:column|coluna)\s+["']?((?:[a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*)["']?\s+(?:does not exist|não existe)/i.exec(String(err.message||''));
   const nomeCampo=err.column||encontrado?.[1]||'';
   const campo=/^[a-z_][a-z0-9_.]{0,125}$/i.test(nomeCampo)?nomeCampo:'NA';
   const posicao=/^\d{1,8}$/.test(String(err.position||''))?err.position:'NA';
   console.error('CADMIV consulta diagnostico: Versao=janela-v2 Etapa='+etapa+' Codigo='+codigo+' Campo='+campo+' Posicao='+posicao);
  }
  next(err);
 });
 return {autenticar,configurado,habilitado:!!(login||senhaHash)};
};
