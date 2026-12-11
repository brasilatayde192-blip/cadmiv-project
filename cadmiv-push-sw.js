'use strict';
// Sem cache de páginas ou dados pessoais. O conteúdo das notificações é criptografado pelo Web Push.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',()=>{});
self.addEventListener('push',event=>{
 let dados={};try{dados=event.data?.json()||{};}catch{}
 const titulo=typeof dados.title==='string'?dados.title.slice(0,100):'CADMIV — Renovação do Cartão Digital';
 const body=typeof dados.body==='string'?dados.body.slice(0,400):'Acesse a conta para consultar a situação do Cartão Digital.';
 event.waitUntil(self.registration.showNotification(titulo,{
  body,icon:'/cadmiv-icone-192.png',tag:dados.tag==='cadmiv-teste'?'cadmiv-teste':'cadmiv-renovacao',renotify:false,
  data:{url:'/login.html?renovar=1'}
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const destino=new URL('/login.html?renovar=1',self.location.origin).href;
 event.waitUntil((async()=>{
  const janelas=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const janela of janelas){
   const url=new URL(janela.url);
   if(url.origin===self.location.origin&&['/login.html','/botao.html'].includes(url.pathname)){
    try{const aberta=await janela.navigate(destino);if(aberta)return aberta.focus();}catch{}
   }
  }
  return self.clients.openWindow(destino);
 })());
});
