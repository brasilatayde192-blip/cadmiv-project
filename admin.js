'use strict';
const crypto=require('node:crypto');
const path=require('node:path');
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const fail=(status,message)=>Object.assign(new Error(message),{status});
module.exports=function instalarAdmin(app,db,{wrap,production,verifyPassword,phone,text,login,senhaHash,consultaHash}){
 const configurado=/^\d{10,13}$/.test(login)&&/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(senhaHash);
 const versao=digest(login+':'+senhaHash+':'+(consultaHash||''));
 const dummy='0'.repeat(32)+':'+ '0'.repeat(128);
 const token=req=>(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('cadmiv_admin='))?.slice(13)||'';
 const setCookie=(res,value,maxAge=1800000)=>res.cookie('cadmiv_admin',value,{httpOnly:true,secure:production,sameSite:'strict',maxAge,path:'/'});
 async function autenticar(req){
  if(!configurado)throw fail(403,'Acesso administrativo ainda não configurado.');
  const t=token(req);if(!/^[a-f0-9]{64}$/.test(t))throw fail(401,'Entre no acesso de administrador.');
  const r=await db.query('SELECT token_hash FROM cadmiv_admin_sessoes WHERE token_hash=$1 AND versao=$2 AND expira>now()',[digest(t),versao]);
  if(!r.rows.length)throw fail(401,'Sessão administrativa expirada. Entre novamente.');
  return login;
 }
 async function autorizarConsulta(req){
  await autenticar(req);
  if(!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(consultaHash||''))throw fail(403,'Configure a senha exclusiva de consulta.');
  const senha=req.body?.senha_consulta;
  if(!await verifyPassword(senha,consultaHash))throw fail(403,'Senha de consulta inválida.');
  if(await verifyPassword(senha,senhaHash))throw fail(403,'A senha de consulta deve ser diferente da senha do painel.');
 }
 async function pedido(c,id){
  if(typeof id!=='string'||! /^[a-f0-9-]{36}$/.test(id))throw fail(400,'Selecione uma solicitação.');
  const r=await c.query('SELECT * FROM cadmiv_admin_pedidos WHERE id=$1 FOR UPDATE',[id]);
  if(!r.rows.length)throw fail(404,'Solicitação não encontrada.');return r.rows[0];
 }
 async function evento(c,id,acao,clienteId=null){await c.query('INSERT INTO cadmiv_admin_historico(pedido_id,administrador,acao,cliente_id) VALUES($1,$2,$3,$4)',[id,login,acao,clienteId]);}
 app.post('/api/admin/login',wrap(async(req,res)=>{
  let telefone='';try{telefone=phone(req.body?.telefone);}catch{}
  const senha=req.body?.senha;
  const valido=await verifyPassword(senha,configurado?senhaHash:dummy);
  if(!configurado||telefone!==login||!valido)throw fail(401,'Login ou senha de administrador inválidos.');
  const t=crypto.randomBytes(32).toString('hex');
  await db.query('INSERT INTO cadmiv_admin_sessoes(token_hash,versao,expira) VALUES($1,$2,now()+interval \'30 minutes\')',[digest(t),versao]);
  setCookie(res,t);res.json({destino:'/painel.html'});
 }));
 app.post('/api/admin/logout',wrap(async(req,res)=>{await db.query('DELETE FROM cadmiv_admin_sessoes WHERE token_hash=$1',[digest(token(req))]);setCookie(res,'',0);res.json({ok:true});}));
 app.get('/api/admin/pedidos',wrap(async(req,res)=>{await autenticar(req);res.json({pedidos:(await db.query('SELECT id,departamento,protocolo,descricao,encerrado,criado_em FROM cadmiv_admin_pedidos ORDER BY criado_em DESC LIMIT 100')).rows});}));
 app.post('/api/admin/pedidos',wrap(async(req,res)=>{
  await autenticar(req);const b=req.body||{},id=crypto.randomUUID();
  const departamento=text(b.departamento,'departamento',200),protocolo=text(b.protocolo,'protocolo',200),descricao=text(b.descricao,'solicitação',5000);
  const c=await db.connect();try{await c.query('BEGIN');await c.query('INSERT INTO cadmiv_admin_pedidos(id,departamento,protocolo,descricao) VALUES($1,$2,$3,$4)',[id,departamento,protocolo,descricao]);await evento(c,id,'CRIAR_SOLICITACAO');await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}res.status(201).json({id});
 }));
 app.patch('/api/admin/pedidos/:id',wrap(async(req,res)=>{
  await autenticar(req);if(typeof req.body?.encerrado!=='boolean')throw fail(400,'Confira a situação da solicitação.');
  const c=await db.connect();try{await c.query('BEGIN');await pedido(c,req.params.id);await c.query('UPDATE cadmiv_admin_pedidos SET encerrado=$2 WHERE id=$1',[req.params.id,req.body.encerrado]);await evento(c,req.params.id,'ATUALIZAR_SITUACAO');await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}res.json({ok:true});
 }));
 app.delete('/api/admin/pedidos/:id',wrap(async(req,res)=>{
  await autenticar(req);if(req.body?.confirmacao!=='EXCLUIR'||!await verifyPassword(req.body?.senha,senhaHash))throw fail(400,'Confirme EXCLUIR e sua senha de administrador.');
  const c=await db.connect();try{await c.query('BEGIN');const p=await pedido(c,req.params.id);if(!p.encerrado&&req.body?.encerrado!==true)throw fail(409,'Marque Averiguações encerradas antes de excluir.');await c.query('DELETE FROM cadmiv_admin_historico WHERE pedido_id=$1',[p.id]);await c.query('DELETE FROM cadmiv_admin_pedidos WHERE id=$1',[p.id]);await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}res.json({ok:true});
 }));
 app.post('/api/admin/consultar-cliente',wrap(async(req,res)=>{
  await autorizarConsulta(req);const telefone=phone(req.body?.telefone),c=await db.connect();let cliente;
  try{
   await c.query('BEGIN');const p=await pedido(c,req.body?.pedido_id);if(p.encerrado)throw fail(409,'Selecione uma solicitação em andamento.');
   // Lista explícita: não retorna senha, sessão, links de recuperação ou informações de saúde.
   const r=await c.query(`SELECT c.id,c.nome,c.cpf,c.telefone,c.email,c.nascimento,c.dependentes,c.criado_em,
    c.privado->>'cep' AS cep,c.privado->>'logradouro' AS logradouro,c.privado->>'numero' AS numero,
    c.privado->>'bairro' AS bairro,c.privado->>'cidade' AS cidade,c.privado->>'uf' AS uf,
    v.marca,v.modelo,v.cor,v.chassi_normalizado AS identificacao,v.tipo_identificacao,v.codigo,v.nota_fiscal,v.ano,v.combo,v.status,v.ativado_em
    FROM cadmiv_clientes c LEFT JOIN cadmiv_veiculos v ON v.cliente_id=c.id WHERE c.telefone=$1`,[telefone]);
   cliente=r.rows[0]||null;await evento(c,p.id,cliente?'CONSULTAR_CLIENTE':'CONSULTA_SEM_RESULTADO',cliente?.id||null);await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}res.json({cliente});
 }));
 app.post('/api/admin/historico',wrap(async(req,res)=>{await autorizarConsulta(req);if(!/^[a-f0-9-]{36}$/.test(req.body?.pedido_id))throw fail(400,'Solicitação inválida.');res.json({historico:(await db.query('SELECT administrador,acao,cliente_id,criado_em FROM cadmiv_admin_historico WHERE pedido_id=$1 ORDER BY criado_em DESC LIMIT 100',[req.body.pedido_id])).rows});}));
 for(const file of ['admin-login.js','admin-login.html'])app.get('/'+file,(req,res)=>res.sendFile(path.join(__dirname,file)));
 app.get('/admin-consultas.js',wrap(async(req,res)=>{await autenticar(req);res.sendFile(path.join(__dirname,'admin-consultas.js'));}));
 return {autenticar,configurado,habilitado:!!(login||senhaHash)};
};
