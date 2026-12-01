'use strict';
document.getElementById('admin-acesso').addEventListener('submit',async e=>{
 e.preventDefault();const button=e.target.querySelector('button'),senha=document.getElementById('admin-senha'),msg=document.getElementById('admin-estado');if(button.disabled)return;
 if(location.protocol==='file:'){msg.textContent='Para entrar, abra esta página pelo site CADMIV.';return;}
 button.disabled=true;msg.textContent='Conferindo acesso...';
 try{const r=await fetch('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json','X-CADMIV':'1'},body:JSON.stringify({telefone:document.getElementById('admin-telefone').value,senha:senha.value})});const d=await r.json();if(!r.ok)throw Error(d.erro||'Não foi possível entrar.');location.assign('/painel.html');}
 catch(err){msg.textContent=err instanceof TypeError?'Não foi possível conectar ao site.':err.message;}finally{senha.value='';button.disabled=false;}
});
