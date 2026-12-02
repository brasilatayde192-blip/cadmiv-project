'use strict';
function ocultarSenhasAdmin(){
 for(const botao of document.querySelectorAll('[data-mostrar-senha]')){document.getElementById(botao.dataset.mostrarSenha).type='password';botao.textContent='🙈';botao.setAttribute('aria-label','Mostrar senha');botao.setAttribute('aria-pressed','false');}
}
for(const botao of document.querySelectorAll('[data-mostrar-senha]'))botao.addEventListener('click',()=>{const campo=document.getElementById(botao.dataset.mostrarSenha),mostrar=campo.type==='password';campo.type=mostrar?'text':'password';botao.textContent=mostrar?'🐵':'🙈';botao.setAttribute('aria-label',mostrar?'Ocultar senha':'Mostrar senha');botao.setAttribute('aria-pressed',String(mostrar));});
for(const form of document.querySelectorAll('form')){form.addEventListener('submit',ocultarSenhasAdmin,true);form.addEventListener('reset',ocultarSenhasAdmin);}

document.getElementById('admin-acesso').addEventListener('submit',async e=>{
 e.preventDefault();const button=e.target.querySelector('button[type=submit]'),senha=document.getElementById('admin-senha'),msg=document.getElementById('admin-estado');if(button.disabled)return;
 if(location.protocol==='file:'){msg.textContent='Para entrar, abra esta página pelo site CADMIV.';return;}
 button.disabled=true;msg.textContent='Conferindo acesso...';
 try{const r=await fetch('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json','X-CADMIV':'1'},body:JSON.stringify({telefone:document.getElementById('admin-telefone').value,senha:senha.value})});const d=await r.json();if(!r.ok)throw Error(d.erro||'Não foi possível entrar.');location.assign('/painel.html');}
 catch(err){msg.textContent=err instanceof TypeError?'Não foi possível conectar ao site.':err.message;}finally{ocultarSenhasAdmin();senha.value='';button.disabled=false;}
});
