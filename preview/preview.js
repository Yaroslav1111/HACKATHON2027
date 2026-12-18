import {tr, esc, iconButton, hm, dayName} from '/ui.js'

const meta=document.querySelector('meta[name=preview]')
const key='sunshift.preview'
const draftKey='sunshift.draft'
const fields=['day','room','list','filter','queue','weather','time','events','outdoor','humidity','clouds','cloudStart']
let app, pause, toast, saved, next, updating=false
const modal=document.createElement('dialog')
modal.id='ideas'
modal.setAttribute('aria-labelledby','ideaTitle')
document.body.append(modal)
const labels=()=>({map:tr('Карта','Room map'),energy:tr('Энергия','Energy'),schedule:tr('Расписание','Timetable'),maintenance:tr('Заявки','Maintenance')})
const hint=document.createElement('div')
hint.className='previewHint'
hint.hidden=true
hint.setAttribute('role','status')
document.body.append(hint)

function connect(state,stop,message){
  app=state
  pause=stop
  toast=message
  try{
    const previous=JSON.parse(sessionStorage.getItem(key))
    if(previous && Date.now()-previous.at<60000 && previous.page===app.page){
      saved=previous
      for(const field of fields)if(Object.hasOwn(saved,field))app[field]=saved[field]
    }
  }catch{}
}
function ready(play){
  if(!saved || !app.frame)return
  sessionStorage.removeItem(key)
  const {top,playing}=saved
  saved=null
  requestAnimationFrame(()=>scrollTo(0,top))
  if(playing && app.page==='map' && !app.playing)play()
  toast(tr('Изменения на сайте уже видны','Preview updated'))
}
function blocked(){
  return document.querySelector('dialog[open]') || document.activeElement?.matches('input:not([type=range]),select,textarea,[contenteditable]')
}
function reload(){
  if(!next||updating)return
  if(blocked()){
    hint.textContent=tr('Обновлю страницу, когда вы закончите ввод','Update ready when you finish editing')
    hint.hidden=false
    return
  }
  updating=true
  if(app?.frame){
    const snapshot={at:Date.now(),page:app.page,top:scrollY,playing:app.playing}
    for(const field of fields)snapshot[field]=app[field]
    sessionStorage.setItem(key,JSON.stringify(snapshot))
  }
  location.reload()
}
async function check(){
  try{
    const response=await fetch('/api/preview',{cache:'no-store',signal:AbortSignal.timeout(2500)})
    if(!response.ok)throw Error()
    const v=await response.json()
    if(v.version!==meta.content){
      if(next===v.version)reload()
      else next=v.version
    }else{
      hint.hidden=true
      if(v.style!==meta.dataset.style){
        meta.dataset.style=v.style
        for(const link of document.querySelectorAll('link[rel=stylesheet]')){
          const url=new URL(link.href)
          url.searchParams.set('v',v.style)
          link.href=url.href
        }
      }
    }
  }catch{
    hint.textContent=tr('Восстанавливаю связь с предпросмотром…','Reconnecting to preview…')
    hint.hidden=false
  }finally{
    if(!updating)setTimeout(check,640)
  }
}
const context=item=>[labels()[item.page],item.room,dayName(item.day,true)+' '+hm(item.minute)].filter(Boolean).join(' · ')
async function open(){
  pause()
  const details={page:app.page,room:app.room,day:app.day,minute:app.time}
  modal.innerHTML=`<form>
    <div class="dialogTitle"><h2 id="ideaTitle">${tr('Идея для Sunshift','Idea for Sunshift')}</h2>
      ${iconButton('dismissIdea',tr('Закрыть','Close'),'close')}</div>
    <p class="ideaContext">${esc(context(details))}</p>
    <label>${tr('Что улучшить?','What could we improve?')}
      <textarea maxlength="2000" required autofocus rows="4" placeholder="${tr('Например, выделять комнаты с открытым окном','For example, highlight rooms with an open window')}"></textarea>
    </label>
    <small>${tr('Сохранится на этом компьютере. Чтобы обсудить идею сразу, напишите и в чат.','Saved on this computer. For immediate discussion, also write in chat.')}</small>
    <div class="dialogActions"><span role="status"></span><button class="primary" type="submit">${tr('Сохранить идею','Save idea')}</button></div>
    <section class="recent"></section>
  </form>`
  const form=modal.querySelector('form')
  const input=form.querySelector('textarea')
  const feedback=form.querySelector('[role=status]')
  const recent=form.querySelector('.recent')
  const submit=form.querySelector('button[type=submit]')
  input.value=sessionStorage.getItem(draftKey)||''
  input.oninput=()=>{sessionStorage.setItem(draftKey,input.value);feedback.textContent=''}
  form.querySelector('[data-action=dismissIdea]').onclick=()=>modal.close()
  modal.showModal()
  function entries(records){
    recent.innerHTML=records.length?`<h3>${tr('Последние идеи','Recent ideas')}</h3>`+records.map(item=>
      `<article><small>${esc(context(item))}</small><p>${esc(item.body)}</p></article>`).join(''):''
  }
  form.onsubmit=async event=>{
    event.preventDefault()
    if(!input.value.trim()){input.focus();return}
    submit.disabled=true
    input.readOnly=true
    try{
      const result=await fetch('/api/ideas',{method:'POST',headers:{'Content-Type':'application/json','X-Sunshift':'1'},
        body:JSON.stringify({...details,body:input.value.trim()}),signal:AbortSignal.timeout(5000)})
      if(!result.ok)throw Error()
      const item=await result.json()
      sessionStorage.removeItem(draftKey)
      input.value=''
      feedback.textContent=tr('Сохранено','Saved')
      entries([item])
      fetch('/api/ideas').then(r=>r.json()).then(entries).catch(()=>{})
    }catch{feedback.textContent=tr('Не удалось сохранить. Повторите попытку.','Could not save. Please try again.')}
    finally{input.readOnly=false;submit.disabled=false}
  }
  try{entries(await (await fetch('/api/ideas')).json())}catch{}
}
window.sunshiftPreview={connect,open,ready}
check()
