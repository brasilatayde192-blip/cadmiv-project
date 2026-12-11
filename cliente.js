'use strict';
function nomeModelo(value){return ({bike_comum:'Bicicleta Comum',bike_sem_acelerador:'Bicicleta Elétrica sem Acelerador',bike_com_acelerador:'Bicicleta Elétrica com Acelerador',bike_esportiva_alto_custo:'Bicicleta Esportiva de Alto Custo',bike_triciclo_comum:'Triciclo Comum',bike_triciclo_especial:'Triciclo Especial Elétrico com Acelerador',patinete:'Patinete',monociclo:'Monociclo',patinete_comum:'Patinete Comum',patinete_eletrico:'Patinete Elétrico',monociclo_comum:'Monociclo Comum',monociclo_eletrico:'Monociclo Elétrico'})[value]||value;}
function rotuloIdentificacao(tipo){return ({chassi:'Chassi Nº',serie:'Série Nº',placa:'Placa Nº'})[tipo]||'Identificação Nº (tipo não informado)';}
async function api(path,body,method){
 const options=body===undefined?{}:{method:method||'POST',headers:{'Content-Type':'application/json','X-CADMIV':'1'},body:JSON.stringify(body)};
 const r=await fetch(path,options),data=await r.json();if(!r.ok)throw Error(data.erro||'Não foi possível concluir.');return data;
}
function alternar(id,icone){const el=document.getElementById(id),botao=document.getElementById(icone),mostrar=el.type==='password';el.type=mostrar?'text':'password';botao.textContent=mostrar?'🐵':'🙈';botao.setAttribute('aria-label',mostrar?'Ocultar senha':'Mostrar senha');botao.setAttribute('aria-pressed',String(mostrar));}
function alternarVisibilidadeSenha(){alternar('login_senha','icone_olho');}
function alternarOlhoAlerta(){alternar('alerta_senha','icone_olho_alerta');}
async function realizarLogin(renovar=false){
 const box=document.getElementById('alerta-login');
 try{const d=await api('/api/login',{telefone:document.getElementById('login_telefone').value,senha:document.getElementById('login_senha').value});if((d.renovar||renovar)&&(!d.alerta_ativo||renovar)){await carregarRenovacao();return;}location.assign('botao.html');}
 catch(e){box.textContent=e.message;box.style.display='block';}
}
function mostrarSaudeConsulta(saude){
 const caixa=document.getElementById('saude-consulta'),lista=document.getElementById('dados-saude-consulta');if(!caixa||!lista)return;
 caixa.hidden=true;lista.replaceChildren();if(!saude||typeof saude!=='object')return;
 const labels={sangue:'Tipo sanguíneo',latex:'Alergia a látex',medicamentos:'Alergias a medicamentos',contato_emergencia:'Contato de emergência',telefone_emergencia:'Telefone de emergência',medico:'Médico de preferência',telefone_medico:'Telefone do médico'};
 const parentes={pai:'Pai',mae:'Mãe',irmao:'Irmão(a)',tio:'Tio(a)',filho:'Filho(a)',primo:'Primo(a)',cunhado:'Cunhado(a)',enteado:'Enteado(a)',amigo:'Amigo(a)',vizinho:'Vizinho(a)'};
 for(const [key,label] of Object.entries(labels)){
  const value=saude[key];if(typeof value!=='string'||!value.trim())continue;
  const titulo=document.createElement('dt'),valor=document.createElement('dd');titulo.textContent=label;titulo.style.fontWeight='bold';
  valor.textContent=key==='latex'?({sim:'Sim',nao:'Não'}[value]||value):key==='contato_emergencia'?(parentes[value]||value):value;
  valor.style.margin='4px 0 14px';valor.style.overflowWrap='anywhere';lista.append(titulo,valor);
 }
 caixa.hidden=!lista.children.length;
}
function mostrarTelefoneConsulta(telefone){
 const caixa=document.getElementById('contato-titular-consulta'),link=document.getElementById('telefone-titular-consulta');if(!caixa||!link)return;
 caixa.hidden=true;link.textContent='';link.removeAttribute('href');
 if(typeof telefone!=='string'||!/^\d{10,13}$/.test(telefone))return;
 const local=/^55\d{10,11}$/.test(telefone)?telefone.slice(2):telefone;
 link.textContent=local.length<=11?'('+local.slice(0,2)+') '+local.slice(2,-4)+'-'+local.slice(-4):telefone;
 if(local.length<=11)link.href='tel:+55'+local;caixa.hidden=false;
}
let consultaAtual=0;
async function consultarVeiculo(body){
 const vez=++consultaAtual;mostrarSaudeConsulta(null);mostrarTelefoneConsulta(null);
 const result=document.getElementById('resultado_consulta');result.style.display='block';result.className='status-result';result.textContent='Consultando...';
 try{const d=await api('/api/consultar',body);if(vez!==consultaAtual)return;result.textContent=[d.mensagem,d.marca,nomeModelo(d.modelo),d.cor,d.chassi?rotuloIdentificacao(d.tipo_identificacao)+': '+d.chassi:'',d.chassi?'Compare estes dados com o veículo apresentado.':''].filter(Boolean).join(' — ');if(d.status==='ROUBO')result.classList.add('status-alert-furto');mostrarSaudeConsulta(d.saude);if(d.status==='ROUBO')mostrarTelefoneConsulta(d.telefone);}
 catch(e){if(vez===consultaAtual){result.textContent=e.message;mostrarSaudeConsulta(null);}}
}
function consultarChassi(){return consultarVeiculo({chassi:document.getElementById('input_agente').value});}
function avancarFluxo(){location.assign('termos.html');}
function finalizarProcesso(){location.assign('cartao.html');}
function abrirVerificacaoAlerta(){document.getElementById('caixa-validacao').style.display='block';}
async function confirmarBloqueioTotal(){
 try{
  const senha=document.getElementById('alerta_senha').value;
  await api('/api/login',{telefone:document.getElementById('alerta_id').value,senha});
  await api('/api/alerta',{senha});document.getElementById('alerta_senha').value='';alert('Alerta de furto ou roubo salvo no CADMIV.');
 }catch(e){alert(e.message);}
}
let alertaCadastroAtivo=null,alertaEmAndamento=false;
function atualizarBotaoAlerta(d){
 const botao=document.getElementById('btn-ativar-alerta');if(!botao)return;
 alertaCadastroAtivo=d.status==='ROUBO';
 botao.textContent=alertaCadastroAtivo?'🔓 Desativar Botão de Alerta':'🔒 Ativar Botão de Alerta';
 botao.disabled=alertaEmAndamento||(!alertaCadastroAtivo&&(d.status!=='ATIVO'||d.vencido));
 const orientacao=document.getElementById('orientacao-alerta'),situacao=document.getElementById('situacao-alerta');
 if(orientacao)orientacao.textContent=alertaCadastroAtivo?'Digite sua senha de acesso para desativar o Alerta de Furto ou Roubo.':'Digite sua senha de acesso para ativar o Alerta de Furto ou Roubo.';
 if(situacao)situacao.textContent=alertaCadastroAtivo?'Alerta de Furto ou Roubo ativo. Se o veículo foi recuperado, você pode desativar o alerta.':d.status==='PENDENTE'?'O alerta poderá ser ativado após a ativação do cadastro.':d.status==='ATIVO'?'Alerta de Furto ou Roubo desativado.':'Alerta indisponível para a situação atual do cadastro.';
}
async function dispararAlertaCadmiv(){
 if(alertaEmAndamento||alertaCadastroAtivo===null)return;
 const campo=document.getElementById('senha-confirmacao'),botao=document.getElementById('btn-ativar-alerta');
 if(botao.disabled)return;
 if(!campo.value){alert('Digite sua senha de acesso para confirmar.');campo.focus();return;}
 const desativar=alertaCadastroAtivo;alertaEmAndamento=true;botao.disabled=true;
 try{
  const resultado=await api(desativar?'/api/alerta/desativar':'/api/alerta',{senha:campo.value});
  atualizarBotaoAlerta({status:resultado.status,vencido:resultado.status==='ADORMECIDO'});
  alert(desativar?'Alerta de Furto ou Roubo desativado.': 'Alerta de Furto ou Roubo salvo no CADMIV.');
 }catch(e){alert(e.message);}
 finally{campo.value='';alertaEmAndamento=false;botao.disabled=true;}
 try{await carregarCliente();}catch{alertaCadastroAtivo=null;alert('Atualize a página para conferir a situação do alerta.');}
}
function salvarAlteracoes(){location.assign('cadastro.html?editar=1');}
async function sair(){try{
 let assinatura;try{if('serviceWorker' in navigator)assinatura=await (await navigator.serviceWorker.getRegistration('/'))?.pushManager?.getSubscription();}catch{}
 await api('/api/logout',assinatura?{push_endpoint:assinatura.endpoint}:{});
 try{await assinatura?.unsubscribe();}catch{}
 location.assign('login.html');
}catch(e){alert(e.message);}}
async function carregarCliente(){
 const d=await api('/api/me');
 if(typeof atualizarAvisoRenovacao==='function')atualizarAvisoRenovacao({status:d.status,valido_ate:d.valido_ate,agora_servidor:d.agora_servidor});
 if(d.vencido&&!(d.status==='ROUBO'&&document.getElementById('btn-ativar-alerta'))){location.replace('login.html?renovar=1');return;}
 atualizarBotaoAlerta(d);
 const acesso=document.getElementById('acesso-cartoes'),aviso=document.getElementById('aviso-cartoes');
 if(acesso)acesso.hidden=!d.cartao_disponivel;
 if(aviso){aviso.hidden=!!d.cartao_disponivel;if(d.status!=='PENDENTE')aviso.textContent='Cartão indisponível para a situação atual do cadastro.';}
 if(document.getElementById('pessoa-cartao')&&!d.cartao_disponivel){location.replace('botao.html');return;}
 const set=(id,value)=>{const el=document.getElementById(id);if(el){if(el.tagName==='INPUT')el.value=value;else el.textContent=value;}};
 set('cliente_nome',d.nome);set('cliente_telefone',d.telefone);set('cliente_modelo',d.marca+' — '+nomeModelo(d.modelo));
 set('cartao_status','Situação: '+d.status+(d.status==='PENDENTE'?' — NÃO ATIVO':''));
 if(!document.getElementById('pessoa-cartao'))set('cliente_status','Situação: '+d.status+(d.status==='PENDENTE'?' — cadastro salvo, ainda não ativo.':''));
 if(typeof iniciarCartoes==='function')iniciarCartoes(d);
 set('caixa_nome_real',d.nome);set('caixa_marca_real',d.marca);set('caixa_modelo_real',nomeModelo(d.modelo));set('caixa_chassi_real',rotuloIdentificacao(d.tipo_identificacao)+': '+d.chassi);
 const qr=document.getElementById('qr-veiculo'),link=document.getElementById('link-consulta');
 if(qr&&link){qr.src='/api/me/qr';qr.hidden=false;link.href='fiscalizacao.html#codigo='+encodeURIComponent(d.codigo);link.hidden=false;}
 set('caixa_codigo_real','Doc. Nº '+d.codigo.toUpperCase());set('caixa_data_real',(d.renovado_em?'RENOVADO EM: ':'CADASTRADO EM: ')+new Date(d.renovado_em||d.criado_em).toLocaleDateString('pt-BR'));const validade=document.getElementById('validade-cartao');if(validade)validade.textContent=d.valido_ate?'VÁLIDO ATÉ: '+new Date(d.valido_ate).toLocaleDateString('pt-BR'):'';
}
document.addEventListener('DOMContentLoaded',()=>{
 if(location.protocol==='file:'&&document.getElementById('pessoa-cartao'))return;
 if(document.getElementById('resultado_consulta')){
  const codigo=new URLSearchParams(location.hash.slice(1)).get('codigo');
  if(codigo)consultarVeiculo({codigo});
 }
 // Remove vestígios da versão antiga, que usava armazenamento local e dados pessoais na URL.
 for(const key of ['nome','cpf','chassi','codigo','cadmiv_nome','cadmiv_cpf','cadmiv_chassi','cadmiv_codigo'])localStorage.removeItem(key);
 if(location.search && location.pathname.endsWith('cartao.html'))history.replaceState(null,'',location.pathname);
 if(document.getElementById('cliente_nome')||document.getElementById('caixa_nome_real'))carregarCliente().catch(e=>{if(typeof atualizarAvisoRenovacao==='function')atualizarAvisoRenovacao(null);const el=document.getElementById('cliente_status');if(el)el.textContent=e.message;});
});
