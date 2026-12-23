'use strict';
// Consulta direta com resultado apresentado em janela reservada ao administrador.
(()=>{
 const el=id=>document.getElementById(id),form=el('consultar-cliente'),janela=el('consulta-janela'),mensagem=el('consulta-estado'),resultado=el('cliente-consultado');
 if(!form||!janela)return;
 const campos={nome:'Nome',cpf:'CPF',telefone:'Telefone',email:'E-mail',nascimento:'Nascimento',logradouro:'Endereço',numero:'Número',bairro:'Bairro',cidade:'Cidade',uf:'UF',cep:'CEP',marca:'Marca',modelo:'Modelo',cor:'Cor',identificacao:'Identificação',tipo_identificacao:'Tipo de identificação',codigo:'Código de autenticidade',nota_fiscal:'Nota fiscal',ano:'Ano',combo:'Plano',status:'Situação',criado_em:'Cadastro criado em',ativado_em:'Ativado em'};
 const senha=el('senha-consulta'),telefone=el('consulta-telefone'),botao=form.querySelector('button[type=submit]');
 let ocupado=false,sequencia=0,controleAtual=null,fechamentoTratado=false;
 function ocultar(){const olho=form.querySelector('[data-mostrar-senha]');senha.type='password';olho.textContent='🙈';olho.setAttribute('aria-label','Mostrar senha');olho.setAttribute('aria-pressed','false');}
 function limpar(){resultado.replaceChildren();}
 function liberar(){botao.disabled=false;telefone.disabled=false;senha.disabled=false;ocupado=false;}
 function encerrar(){sequencia++;if(controleAtual)controleAtual.abort();controleAtual=null;limpar();mensagem.textContent='';senha.value='';ocultar();liberar();}
 function fechar(){fechamentoTratado=true;encerrar();janela.close();}
 janela.addEventListener('close',()=>{if(!fechamentoTratado&&!janela.open)encerrar();});
 janela.addEventListener('cancel',evento=>{evento.preventDefault();fechar();});
 el('fechar-consulta').addEventListener('click',fechar);
 window.addEventListener('pagehide',encerrar);
 form.addEventListener('submit',async evento=>{
  evento.preventDefault();if(ocupado)return;
  ocupado=true;const atual=++sequencia;limpar();ocultar();
  const corpo={telefone:telefone.value.trim(),senha:senha.value};
  botao.disabled=true;telefone.disabled=true;senha.disabled=true;mensagem.textContent='Consultando Cadastro...';
  if(!janela.open){fechamentoTratado=false;janela.showModal();}
  const controle=new AbortController();controleAtual=controle;const tempo=setTimeout(()=>controle.abort(),15000);
  try{
   const resposta=await fetch('/api/admin/consultar-cliente',{method:'POST',headers:{'Content-Type':'application/json','X-CADMIV':'1'},body:JSON.stringify(corpo),signal:controle.signal});
   const dados=await resposta.json();if(atual!==sequencia)return;
   if(!resposta.ok)throw Error(dados.erro||'Não foi possível concluir a consulta.');
   if(!dados.cliente){mensagem.textContent='Nenhum Cadastro localizado com esse Telefone.';return;}
   const lista=document.createElement('dl');
   for(const [chave,nome]of Object.entries(campos)){
    const titulo=document.createElement('dt'),valor=document.createElement('dd');titulo.textContent=nome;let conteudo=dados.cliente[chave];
    if(chave==='modelo'&&typeof nomeModelo==='function')conteudo=nomeModelo(conteudo);
    valor.textContent=conteudo==null||conteudo===''?'Não informado':String(conteudo);lista.append(titulo,valor);
   }
   for(const dependente of dados.cliente.dependentes||[]){const titulo=document.createElement('dt'),valor=document.createElement('dd');titulo.textContent='Dependente';valor.textContent=dependente.nome+' — '+dependente.parentesco;lista.append(titulo,valor);}
   resultado.append(lista);mensagem.textContent='Cadastro consultado. Dados apresentados somente para Leitura.';
  }catch(erro){if(atual===sequencia)mensagem.textContent=erro.name==='AbortError'?'A consulta demorou mais que o esperado. Feche esta janela e tente novamente.':erro.message;}
  finally{clearTimeout(tempo);corpo.senha='';if(atual===sequencia){controleAtual=null;senha.value='';ocultar();liberar();}}
 });
 el('sair-admin').addEventListener('click',async()=>{
  try{
   const resposta=await fetch('/api/admin/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CADMIV':'1'},body:'{}'});
   if(!resposta.ok)throw Error('Não foi possível encerrar o acesso.');encerrar();location.replace('/admin-login.html');
  }catch(erro){mensagem.textContent=erro.message;if(!janela.open){fechamentoTratado=false;janela.showModal();}}
 });
})();

// Controle dos botões de mostrar senha, independente do módulo de consultas.
(()=>{
 const area=()=>document.getElementById('consultas-admin');
 function apresentar(botao,campo,mostrar){
  campo.type=mostrar?'text':'password';
  botao.textContent=mostrar?'🐵':'🙈';
  botao.setAttribute('aria-label',mostrar?'Ocultar senha':'Mostrar senha');
  botao.setAttribute('aria-pressed',String(mostrar));
 }
 function ocultar(){
  for(const botao of area()?.querySelectorAll('[data-mostrar-senha]')||[]){
   const campo=document.getElementById(botao.dataset.mostrarSenha);
   if(campo)apresentar(botao,campo,false);
  }
 }
 document.addEventListener('click',evento=>{
  const botao=evento.target.closest?.('[data-mostrar-senha]');
  if(!botao||botao.disabled||!area()?.contains(botao))return;
  const campo=document.getElementById(botao.dataset.mostrarSenha);
  if(!campo||!['password','text'].includes(campo.type))return;
  evento.preventDefault();
  // Evita que o controle anterior processe o mesmo clique e esconda a senha novamente.
  evento.stopImmediatePropagation();
  apresentar(botao,campo,campo.type==='password');
 },true);
 for(const evento of ['submit','reset'])document.addEventListener(evento,e=>{if(area()?.contains(e.target))ocultar();},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)ocultar();});
 window.addEventListener('pagehide',ocultar);
 ocultar();
})();

const el=id=>document.getElementById(id);
const dinheiro=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(n)/100);
const fuso='America/Sao_Paulo';
const formatoHora=new Intl.DateTimeFormat('pt-BR',{timeZone:fuso,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function atualizarRelogio(){const relogio=el('relogio-brasilia');if(!relogio)return;const agora=new Date();relogio.textContent=formatoHora.format(agora);relogio.dateTime=agora.toISOString();}
atualizarRelogio();setInterval(atualizarRelogio,1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)atualizarRelogio();});
function mesAtual(){const partes=new Intl.DateTimeFormat('pt-BR',{timeZone:fuso,year:'numeric',month:'2-digit'}).formatToParts(new Date());return partes.find(p=>p.type==='year').value+'-'+partes.find(p=>p.type==='month').value;}
let alvo={periodo:mesAtual(),pagina:1},exibido=null,precosInicializados=false,requisicao=0,controle=null,salvando=false;
function selecionar(periodo){const [ano,mes]=periodo.split('-');if(![...el('ano').options].some(o=>o.value===ano))el('ano').add(new Option(ano,ano));el('ano').value=ano;el('mes').value=String(Number(mes));}
for(let ano=2026;ano<=2040;ano++){if(![...el('ano').options].some(opcao=>opcao.value===String(ano)))el('ano').add(new Option(String(ano),String(ano)));}
selecionar(alvo.periodo);
function linhas(id,rows){const body=el(id);body.replaceChildren();for(const cells of rows){const tr=document.createElement('tr');for(const value of cells){const td=document.createElement('td');td.textContent=value;tr.append(td);}body.append(tr);}}
function paginaDisponivel(){el('historico-anterior').disabled=!exibido||exibido.historico_pagina<=1;el('historico-proxima').disabled=!exibido||exibido.historico_pagina*exibido.historico_por_pagina>=exibido.historico_total;}
function mostrar(d){
 const [ano,mes]=d.periodo.split('-').map(Number),data=new Date(Date.UTC(ano,mes-1,15,12)),nome=data.toLocaleDateString('pt-BR',{timeZone:fuso,month:'long'}),titulo=nome[0].toUpperCase()+nome.slice(1)+' de '+ano,dias=new Date(Date.UTC(ano,mes,0)).getUTCDate();
 el('periodo-cabecalho').textContent=titulo;el('periodo-planos').textContent=titulo;el('intervalo').textContent='01 a '+dias+' de '+nome[0].toUpperCase()+nome.slice(1)+' de '+ano;
 el('hoje-total').textContent=d.hoje;el('mes-total').textContent=d.mes;el('receita-total').textContent=dinheiro(d.receita);
 el('total-quantidade').textContent=d.mes;el('total-valor').textContent=dinheiro(d.receita);
 el('pix-aviso').textContent=d.pix_disponivel?'Os recebimentos aparecem após a confirmação do Banco Efí.':'As cobranças Pix estão Desativadas neste servidor.';
 linhas('planos',d.planos.map(p=>{const venda=d.por_plano.find(v=>v.plano===p.id);return[p.nome,dinheiro(p.centavos),venda?.quantidade||0,dinheiro(venda?.centavos||0)];}));
 // A tabela conserva as quantidades e porcentagens da distribuição anterior.
 el('estados').replaceChildren();const tabela=document.createElement('table'),cabecalho=document.createElement('thead'),corpo=document.createElement('tbody');corpo.id='estados-linhas';cabecalho.innerHTML='<tr><th>Estado (UF)</th><th>Recebimentos</th><th>Participação</th></tr>';tabela.append(cabecalho,corpo);const rolagem=document.createElement('div');rolagem.className='table-wrap';rolagem.append(tabela);el('estados').append(rolagem);
 linhas('estados-linhas',d.por_uf.length?d.por_uf.map(u=>[u.uf,u.quantidade,(d.mes?100*u.quantidade/d.mes:0).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%']):[['Sem Recebimentos neste Período','0','—']]);
 linhas('historico',d.historico.length?d.historico.map(h=>[new Date(h.pago_em).toLocaleString('pt-BR',{timeZone:fuso}),[d.planos.find(p=>p.id===h.plano)?.nome||'Plano '+h.plano,h.finalidade==='renovacao'?'Renovação':'Adesão'].join(' · '),h.uf||'Não informado',dinheiro(h.centavos)]):[['Nenhum recebimento neste período.','—','—','—']]);
 el('historico-pagina').textContent=d.historico_total?'Página '+d.historico_pagina+' de '+Math.ceil(d.historico_total/d.historico_por_pagina)+' · '+d.historico_total+' recebimentos':'Nenhum recebimento neste período.';
 if(!precosInicializados){for(const p of d.planos){el('preco'+p.id).value=(p.centavos/100).toFixed(2).replace('.',',');el('renovacao'+p.id).value=p.renovacao_centavos==null?'':(p.renovacao_centavos/100).toFixed(2).replace('.',',');}precosInicializados=true;}
 exibido=d;
 el('estado').textContent='Atualizado em '+new Date(d.atualizado_em).toLocaleString('pt-BR',{timeZone:fuso})+' (Brasília). Período exibido: '+titulo+'.';
}
async function atualizar({substituir=false}={}){
 if(controle&&!substituir)return;
 if(controle)controle.abort();
 const atual=++requisicao,abortador=new AbortController(),consulta={...alvo};controle=abortador;
 el('estado').textContent='Consultando o período solicitado...';el('historico-anterior').disabled=true;el('historico-proxima').disabled=true;
 try{
  const parametros=new URLSearchParams({periodo:consulta.periodo,pagina:String(consulta.pagina)});
  const r=await fetch('/api/admin/financeiro?'+parametros,{cache:'no-store',signal:abortador.signal}),d=await r.json();
  if(atual!==requisicao)return;
  if(!r.ok)throw Error(d.erro||'Não foi possível carregar.');
  // A exclusão de registros em outra sessão pode esvaziar a última página.
  if(d.historico_total>0&&d.historico_pagina>Math.ceil(d.historico_total/d.historico_por_pagina)){alvo.pagina=Math.ceil(d.historico_total/d.historico_por_pagina);controle=null;return atualizar();}
  mostrar(d);
 }catch(e){if(atual===requisicao&&e.name!=='AbortError')el('estado').textContent=e.message+' A Consulta Solicitada não foi Concluída. Os números anteriores, se exibidos, não foram Atualizados; confira o Período acima.';}
 finally{if(atual===requisicao){controle=null;paginaDisponivel();}}
}
el('filtro-periodo').addEventListener('submit',e=>{e.preventDefault();alvo={periodo:el('ano').value+'-'+el('mes').value.padStart(2,'0'),pagina:1};atualizar({substituir:true});});
el('voltar-mes-atual').addEventListener('click',()=>{alvo={periodo:mesAtual(),pagina:1};selecionar(alvo.periodo);atualizar({substituir:true});});
for(const [id,passo]of [['historico-anterior',-1],['historico-proxima',1]])el(id).addEventListener('click',()=>{if(!exibido)return;alvo={periodo:exibido.periodo,pagina:exibido.historico_pagina+passo};atualizar({substituir:true});});
el('precos').addEventListener('submit',async e=>{
 e.preventDefault();if(salvando)return;const message=el('precos-estado'),button=e.target.querySelector('button');
 try{
  function lerPreco(id,opcional=false){const value=el(id).value.trim();if(opcional&&value==='')return null;if(!/^\d{1,7}([,.]\d{1,2})?$/.test(value))throw Error('Use apenas o valor, como 24,99.');const n=Math.round(Number(value.replace(',','.'))*100);if(n<1||n>100000000)throw Error('Confira os preços.');return n;}
  const centavos=[1,2,3].map(i=>lerPreco('preco'+i)),renovacao_centavos=[1,2,3].map(i=>lerPreco('renovacao'+i,true));
  salvando=true;button.disabled=true;
  const r=await fetch('/api/admin/planos',{method:'PUT',headers:{'Content-Type':'application/json','X-CADMIV':'1'},body:JSON.stringify({centavos,renovacao_centavos})}),d=await r.json();
  if(!r.ok)throw Error(d.erro||'Não foi possível Salvar.');
  message.textContent='Preços Atuais e de Renovação Salvos. Cobranças e Recebimentos anteriores Preservados.';await atualizar({substituir:true});
 }catch(e){message.textContent=e.message;}finally{salvando=false;button.disabled=false;}
});
el('atualizar').addEventListener('click',()=>atualizar({substituir:true}));
atualizar();setInterval(()=>{if(!document.hidden)atualizar();},30000);