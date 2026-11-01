import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initBooking, buildBookingMessage } from '../js/booking.js';

function setup(t, {clipboard,validate=true,manualCopy=false,reducedMotion=false}={}) {
  let networkCalls=0;
  const originalFetch=globalThis.fetch;
  globalThis.fetch=()=>{networkCalls++;throw new Error('Network is forbidden in VK mode');};
  t.after(()=>{globalThis.fetch=originalFetch;});
  const nodes=new Map();
  function node(id) {
    const listeners={},classes=new Set();
    return {id,value:'',checked:false,disabled:false,hidden:false,textContent:'',href:'',attributes:{},
      classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c)},
      addEventListener(type,fn){(listeners[type]??=[]).push(fn);},
      async fire(type){const event={prevented:false,preventDefault(){this.prevented=true;}};await Promise.all((listeners[type]||[]).map(fn=>fn(event)));return event;},
      setAttribute(k,v){this.attributes[k]=v;},focus(){this.focused=true;},select(){this.selected=true;},scrollIntoView(options){this.scroll=options;}};
  }
  for(const id of ['booking-form','submit-btn','booking-handoff','booking-handoff-preview','booking-status','booking-handoff-copy','booking-handoff-vk','booking-handoff-telegram','booking-handoff-btn','name','phone','service','date','message','consent','website']) nodes.set(id,node(id));
  const el=id=>nodes.get(id);
  for(const [id,value] of Object.entries({name:'Тест',phone:'+70000000000',service:'tattoo',date:'2026-12-01',message:'Идея'})) el(id).value=value;
  el('consent').checked=true;
  const form=el('booking-form');
  el('submit-btn').disabled=true;
  let clipboardCalls=0,copiedText='',popups=0;
  const document={getElementById:el,execCommand:()=>manualCopy};
  const window={navigator:{clipboard:{writeText:async text=>{clipboardCalls++;copiedText=text;if(clipboard)return clipboard(text);}}},
    matchMedia:()=>({matches:reducedMotion}),open:()=>{popups++;throw new Error('Unexpected popup');}};
  initBooking({document,window,validateForm:()=>validate});
  return {el,form,networkCalls:()=>networkCalls,clipboardCalls:()=>clipboardCalls,copiedText:()=>copiedText,popups:()=>popups};
}

test('VK preparation preserves editable fields and performs no fetch',async t=>{
  const s=setup(t);await s.form.fire('submit');
  assert.equal(s.el('booking-handoff').classList.contains('show'),true);
  assert.equal(s.el('name').value,'Тест');assert.equal(s.el('phone').disabled,false);assert.equal(s.el('submit-btn').disabled,false);
  assert.match(s.el('booking-status').textContent,/не отправлено/);
  assert.match(s.el('booking-status').textContent,/Запись подтвердит мастер/);
  assert.equal(s.networkCalls(),0);assert.equal(s.popups(),0);
});
test('invalid form or missing consent never prepares, copies or sends',async t=>{
  const s=setup(t,{validate:false});await s.form.fire('submit');assert.equal(s.el('booking-handoff').classList.contains('show'),false);
  assert.equal(s.clipboardCalls(),0);assert.equal(s.networkCalls(),0);
});
test('consent is checked independently and honeypot is honoured',async t=>{
  const s=setup(t);s.el('consent').checked=false;await s.form.fire('submit');
  assert.equal(s.el('booking-handoff-preview').value,'');assert.equal(s.networkCalls(),0);
  s.el('consent').checked=true;s.el('website').value='bot';await s.form.fire('submit');assert.equal(s.el('booking-handoff-preview').value,'');
});
test('repeated preparations have identical text and no external side effects',async t=>{
  const s=setup(t);await s.form.fire('submit');const text=s.el('booking-handoff-preview').value;
  await s.form.fire('submit');assert.equal(s.el('booking-handoff-preview').value,text);assert.equal(s.networkCalls(),0);
});
test('copy matches preview; links contain only existing messenger destinations',async t=>{
  const s=setup(t);await s.form.fire('submit');await s.el('booking-handoff-btn').fire('click');
  assert.equal(s.copiedText(),s.el('booking-handoff-preview').value);
  assert.equal(s.el('booking-handoff-vk').href,'https://vk.com/im?sel=-238183715');
  assert.equal(s.el('booking-handoff-telegram').href,'https://t.me/Anj_lika_S');
  assert.equal((await s.el('booking-handoff-vk').fire('click')).prevented,false);
  assert.match(s.el('booking-status').textContent,/не может проверить отправку/);assert.equal(s.networkCalls(),0);assert.equal(s.popups(),0);
});
test('blocked clipboard supports manual copy without popup or loss of fields',async t=>{
  const s=setup(t,{clipboard:async()=>{throw new Error('blocked');}});await s.form.fire('submit');await s.el('booking-handoff-btn').fire('click');
  assert.match(s.el('booking-handoff-copy').textContent,/вручную/);assert.equal(s.el('booking-handoff-preview').selected,true);assert.equal(s.el('name').value,'Тест');assert.equal(s.popups(),0);
});
test('legacy copy success remains supported',async t=>{
  const s=setup(t,{clipboard:async()=>{throw new Error('blocked');},manualCopy:true});await s.form.fire('submit');await s.el('booking-handoff-btn').fire('click');assert.match(s.el('booking-handoff-copy').textContent,/Текст скопирован/);
});
test('parallel copy clicks execute once, later deliberate copying works',async t=>{
  let finish;const s=setup(t,{clipboard:()=>new Promise(resolve=>{finish=resolve;})});await s.form.fire('submit');
  const first=s.el('booking-handoff-btn').fire('click');await s.el('booking-handoff-btn').fire('click');assert.equal(s.clipboardCalls(),1);
  finish();await first;assert.equal(s.el('booking-handoff-btn').disabled,false);
});
test('editing clears stale text and invalidates outstanding clipboard status',async t=>{
  let finish;const s=setup(t,{clipboard:()=>new Promise(resolve=>{finish=resolve;})});await s.form.fire('submit');
  const copying=s.el('booking-handoff-btn').fire('click');s.el('message').value='Изменено';await s.form.fire('input');finish();await copying;
  assert.equal(s.el('booking-handoff-preview').value,'');assert.equal(s.el('booking-handoff').hidden,true);assert.equal(s.el('booking-handoff-copy').textContent,'');
  assert.equal((await s.el('booking-handoff-vk').fire('click')).prevented,true);
  await s.form.fire('submit');assert.match(s.el('booking-handoff-preview').value,/Изменено/);
});
test('revoking consent clears preview and blocks link navigation',async t=>{
  const s=setup(t);await s.form.fire('submit');s.el('consent').checked=false;await s.form.fire('change');
  assert.equal(s.el('booking-handoff-preview').value,'');assert.equal((await s.el('booking-handoff-telegram').fire('click')).prevented,true);assert.equal(s.networkCalls(),0);
});
test('reduced motion is respected and optional fields are omitted when empty',async t=>{
  const s=setup(t,{reducedMotion:true});s.el('date').value='';s.el('message').value='';await s.form.fire('submit');
  assert.equal(s.el('booking-handoff').scroll.behavior,'auto');assert.doesNotMatch(s.el('booking-handoff-preview').value,/Желаемая дата|Комментарий/);
  assert.match(buildBookingMessage({name:'Тест',phone:'+70000000000',service:'sketch'}),/Разработка эскиза/);
});
test('field requirements and consent anchors agree with technical policy',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const policy=readFileSync(new URL('../privacy.html',import.meta.url),'utf8');
  for(const id of ['name','phone','service','consent']) assert.match(html,new RegExp('<(?:input|select)[^>]*id="'+id+'"[^>]*required'));
  for(const id of ['date-display','message']) assert.doesNotMatch(html.match(new RegExp('<(?:input|textarea)[^>]*id="'+id+'"[^>]*>'))[0],/\brequired\b/);
  assert.match(html,/href="privacy.html#consent"/);assert.match(policy,/id="consent"/);
  assert.match(policy,/Обязательные: имя, телефон, выбранная услуга/);assert.match(policy,/Необязательные: желаемая дата и комментарий/);
  assert.match(html,/<button[^>]*id="submit-btn"[^>]*disabled/);
  assert.doesNotMatch(html,/id="booking-success"|Заявка доставлена мастеру/);
});
