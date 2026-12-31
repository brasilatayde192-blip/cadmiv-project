'use strict';
window.cadmivEdicao={ativo:new URLSearchParams(location.search).get('editar')==='1',pronto:false,combo:0};
const camposEditaveis=['telefone','email','nascimento','marca','modelo','cor','ano','estado_conservacao','dep1_nome','dep1_parentesco','dep2_nome','dep2_parentesco','responsabilidade','cep','logradouro','numero','bairro','cidade','uf','contato_emergencia','telefone_emergencia','sangue','latex','medicamentos','medico','telefone_medico','autorizar_saude','preferencia_renovacao','versao_preferencia_renovacao'];
async function salvarEdicaoCadastro(b){
 const body={senha_atual:document.getElementById('senha-atual-edicao').value,fotos:{}};
 for(const key of camposEditaveis)if(Object.hasOwn(b,key))body[key]=b[key];
 // Uma pagina aberta anteriormente nao deve substituir uma escolha feita em outro aparelho.
 if(!window.cadmivEdicao.preferenciaAlterada){delete body.preferencia_renovacao;delete body.versao_preferencia_renovacao;}
 for(let i=0;i<window.cadmivEdicao.combo;i++){const f=fotosCadastro.get(i);if(f.busy)throw Error('Aguarde a preparação da foto.');if(f.changed)body.fotos[i]=f.data;}
 fecharTodasCameras();const resultado=await apiCadastro('/api/me',body,'PATCH');
 if(Object.hasOwn(resultado,'preferencia_renovacao'))for(const el of document.querySelectorAll('[name="preferencia_renovacao"]'))el.checked=el.value===resultado.preferencia_renovacao;
 window.cadmivEdicao.preferenciaAlterada=false;
 for(const f of fotosCadastro.values())f.changed=false;
 document.getElementById('senha-atual-edicao').value='';
 mostrarMensagemCadastro('Alterações Salvas com Sucesso! Se você Alterou o Número de Telefone, use o Novo Número no próximo Acesso.',false,true,true);
}
async function abrirCadastroExistente(){
 const form=document.getElementById('form-cadastro'),message=document.getElementById('mensagem-cadastro'),submit=document.getElementById('btn-enviar');submit.disabled=true;form.hidden=true;message.textContent='Carregando seu Cadastro...';
 try{
  const response=await fetch('/api/me',{cache:'no-store'});if(!response.ok)throw Error('Entre na sua Conta para Editar ou Excluir seu Cadastro.');const d=await response.json();
  const modelo=form.querySelector('[name="modelo"]');
  const modelosAntigos={patinete:'Patinete (cadastro anterior)',monociclo:'Monociclo (cadastro anterior)'};
  if(modelosAntigos[d.modelo]&&![...modelo.options].some(o=>o.value===d.modelo))modelo.add(new Option(modelosAntigos[d.modelo],d.modelo));
  const values={autorizar_saude:'nao',...d.privado,...d};
  for(const [key,value] of Object.entries(values))for(const el of form.querySelectorAll('[name="'+key+'"]')){if(el.type==='radio')el.checked=el.value===String(value);else if(el.type==='checkbox')el.checked=!!value;else if(typeof value==='string'||typeof value==='number')el.value=value;}
  const preferencia=d.privado?.preferencia_renovacao?.escolha;
  for(const el of form.querySelectorAll('[name="preferencia_renovacao"]'))el.checked=el.value===preferencia;
  d.dependentes.forEach((dep,i)=>{form.querySelector('[name="dep'+(i+1)+'_nome"]').value=dep.nome;form.querySelector('[name="dep'+(i+1)+'_parentesco"]').value=dep.parentesco;});
  const nascimento=String(d.nascimento).slice(0,10).split('-');document.getElementById('cadmiv_ano').value=nascimento[0];document.getElementById('nasc_mes').value=String(Number(nascimento[1]));document.getElementById('nasc_dia').value=String(Number(nascimento[2]));
  for(const key of ['nome','cpf','chassi','nota_fiscal']){const el=form.querySelector('[name="'+key+'"]');el.readOnly=true;el.setAttribute('aria-readonly','true');}
  for(const el of form.querySelectorAll('[name="tipo_identificacao"]')){el.checked=el.value===d.tipo_identificacao;el.disabled=true;el.required=false;}
  atualizarTipoIdentificacao();
  if(!d.tipo_identificacao){document.getElementById('aviso-identificacao').textContent='O tipo de Identificação não foi informado neste Cadastro Antigo. O número registrado será preservado.';document.getElementById('pergunta-identificacao').textContent='Identificação do Veículo Nº (tipo não informado):';}
  for(const el of form.querySelectorAll('[name="combo"]')){el.checked=el.value===String(d.combo);el.disabled=true;}
  gerenciarCombo();window.cadmivEdicao.combo=Number(d.combo);
  for(const el of form.querySelectorAll('[name="origem_sem_nota"]')){el.checked=el.value===d.origem_sem_nota;el.disabled=true;}
  document.getElementById('sem-nota').open=!!d.origem_sem_nota;
  const nota=form.querySelector('[name="nota_fiscal"]');nota.required=!d.origem_sem_nota;
  const senha=form.querySelector('[name="senha"]');senha.disabled=true;senha.required=false;senha.parentElement.hidden=true;form.querySelector('label[for="senha-confirmacao"]').hidden=true;
  const anterior=document.getElementById('cadastro_anterior');anterior.value='Não';anterior.disabled=true;anterior.setCustomValidity('');
  document.getElementById('data_emissao').value=new Date(d.criado_em).toLocaleDateString('pt-BR');
  document.getElementById('senha-edicao').hidden=false;document.getElementById('senha-atual-edicao').required=true;
  document.getElementById('abrir-exclusao').hidden=false;document.getElementById('acesso-edicao').hidden=true;
  document.querySelector('.container h2').textContent='Alterar meu Cadastro';submit.textContent='Salvar Alterações';
  for(let i=0;i<Number(d.combo);i++){
   const f=fotosCadastro.get(i);try{const r=await fetch('/api/me/foto/'+i,{cache:'no-store'});if(r.status===404)continue;if(!r.ok)throw Error();const url=URL.createObjectURL(await r.blob()),img=f.el.querySelector('[data-preview]');img.src=url;await img.decode();img.hidden=false;f.el.querySelector('[data-vazio]').hidden=true;f.el.querySelector('[data-remover]').hidden=false;URL.revokeObjectURL(url);}catch{f.el.querySelector('[data-aviso]').textContent='A foto existente não carregou. Ela será mantida se você não escolher outra.';}
  }
  window.cadmivEdicao.pronto=true;message.textContent='Confira os Dados e confirme sua Senha ao final para Salvar. O plano contratado permanece o mesmo.';form.hidden=false;submit.disabled=false;
 }catch(e){message.textContent=e.message;const a=document.createElement('a');a.href='login.html';a.textContent='Entrar na minha conta';message.append(document.createElement('br'),a);}
}
document.addEventListener('DOMContentLoaded',()=>{
 if(!window.cadmivEdicao.ativo)return;
 window.cadmivEdicao.preferenciaAlterada=false;
 for(const el of document.querySelectorAll('[name="preferencia_renovacao"]'))el.addEventListener('change',()=>{window.cadmivEdicao.preferenciaAlterada=true;});
 abrirCadastroExistente();
 const dialog=document.getElementById('confirmar-exclusao'),message=document.getElementById('mensagem-exclusao'),button=document.getElementById('executar-exclusao');let deleting=false;
 const senhaExclusao=document.getElementById('senha-exclusao'),olhoExclusao=document.getElementById('olho-senha-exclusao');
 function ocultarSenhaExclusao(){senhaExclusao.type='password';olhoExclusao.textContent='🙈';olhoExclusao.setAttribute('aria-label','Mostrar senha');olhoExclusao.setAttribute('aria-pressed','false');}
 olhoExclusao.addEventListener('click',()=>alternarSenhaCadastro('senha-exclusao',olhoExclusao));
 dialog.addEventListener('close',()=>{ocultarSenhaExclusao();senhaExclusao.value='';});
 document.getElementById('abrir-exclusao').addEventListener('click',()=>{ocultarSenhaExclusao();message.textContent='';document.getElementById('senha-exclusao').value='';document.getElementById('texto-exclusao').value='';dialog.showModal();});
 document.getElementById('cancelar-exclusao').addEventListener('click',()=>{if(!deleting){ocultarSenhaExclusao();senhaExclusao.value='';dialog.close();}});dialog.addEventListener('cancel',e=>{if(deleting)e.preventDefault();else{ocultarSenhaExclusao();senhaExclusao.value='';}});
 button.addEventListener('click',async()=>{
  if(deleting)return;ocultarSenhaExclusao();const body={motivo:document.getElementById('motivo-exclusao').value,senha:document.getElementById('senha-exclusao').value,confirmacao:document.getElementById('texto-exclusao').value};
  if(!body.motivo||!body.senha||body.confirmacao!=='EXCLUIR'){message.textContent='Escolha o Motivo, informe sua Senha e digite EXCLUIR.';return;}
  deleting=true;button.disabled=true;message.textContent='Excluindo seu Cadastro...';
  try{await apiCadastro('/api/me/excluir',body);fecharTodasCameras();dialog.close();const container=document.querySelector('.container');container.replaceChildren();const h=document.createElement('h2');h.textContent='Cadastro Excluído';const p=document.createElement('p');p.textContent='Seus Dados e os do Veículo foram Removidos deste Sistema. O acesso à conta foi Encerrado.';const a=document.createElement('a');a.href='index.html';a.textContent='Voltar ao Início';container.append(h,p,a);}
  catch(e){message.textContent=e.message;}finally{ocultarSenhaExclusao();deleting=false;button.disabled=false;document.getElementById('senha-exclusao').value='';}
 });
});