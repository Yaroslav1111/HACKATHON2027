import { $, esc, tr, lang, switchLanguage, num, prepAt, hm, minute, icon, button, dayName } from './ui.js'
import { sectors, mapBody, mapTitle, timeBar } from './map.js'
import { schedulePage, dialogContent, formItem } from './schedule.js'
import { energyPage } from './energy.js'

const state = {
  page:route(), list:'lessons', filter:'', plan:null, frame:null, room:'A102',
  time:555, day:5, weather:'sun', events:[], playing:false
}
let seq=0, timer, toastTimer, backup, busy=false
const dialog=$('dialog')
function route(){
  const hash=location.hash.slice(1)
  return ['schedule','energy'].includes(hash)?hash:'map'
}

function errorText(code) {
  const messages={
    overlap:tr('В это время в аудитории уже идёт занятие. Выберите другое время или помещение.','The room is booked at this time. Choose a different time or room.'),
    stale:tr('Расписание изменилось в другом окне. Обновите данные и повторите правку.','The timetable changed in another window. Reload and try your edit again.'),
    duplicate:tr('Такой код аудитории уже есть.','This room ID is already in use.'),
    interval:tr('Занятие должно закончиться позже начала.','End time must be after start time.'),
    has_lessons:tr('Сначала удалите или перенесите занятия этой аудитории.','Move or remove the classes in this room first.'),
    room_id:tr('Нужен уникальный код. Используйте латинские буквы и цифры.','Choose a unique ID using Latin letters and digits.'),
    invalid:tr('Проверьте значения полей или формат файла.','Check the field values or file format.'),
    limit:tr('Лимит базы — 500 аудиторий и 20 000 занятий.','The limit is 500 rooms and 20,000 classes.'),
    too_many_events:tr('Сбросьте симуляцию, чтобы добавить новые события.','Reset the simulation to add more events.'),
    missing:tr('Запись не найдена. Обновите страницу.','Record not found. Reload the page.'),
    database:tr('База недоступна. Проверьте права записи и повторите попытку.','Database unavailable. Check write permissions and retry.'),
    mode:tr('Режим сервера изменился. Обновите страницу.','Server mode changed. Reload the page.'),
  }
  return messages[code]||tr('Нет связи с сервером. Проверьте, запущен ли Sunshift.','The server is unavailable. Check that Sunshift is running.')
}

async function api(endpoint,data) {
  const config = {signal:AbortSignal.timeout(15000)}
  if(data) Object.assign(config,{method:'POST',headers:{'Content-Type':'application/json','X-Sunshift':'1'},body:JSON.stringify(data)})
  const res=await fetch('/api/'+endpoint,config)
  const value=await res.json()
  if(!res.ok) throw Error(value.error)
  return value
}

function toast(message){
  clearTimeout(toastTimer)
  $('notice').textContent=message
  $('notice').classList.add('seen')
  toastTimer=setTimeout(()=>$('notice').classList.remove('seen'),2600)
}

function fail(error){
  pause()
  const box=$('alert')
  box.innerHTML=esc(errorText(error.message))+button('reload',tr('Обновить','Reload'),'reset','btn')
  box.hidden=false
  if(state.plan?.live || !state.frame) $('main').innerHTML=''
}

function header(){
  document.documentElement.lang=lang
  const tabs=[['map','map',tr('Карта','Room map')],['schedule','calendar',tr('Расписание','Timetable')],['energy','chart',tr('Энергия','Energy')]]
  const live=state.plan.live
  const connection=!live?tr('Симуляция','Simulation'):state.frame?.online?tr('MQTT подключён','MQTT online'):tr('Нет связи','Disconnected')
  const markup=`<div class="wrap navbar">
    <a href="#map" class="brand"><img alt="" src="/mark.svg" width="38" height="38">Sunshift</a>
    <nav aria-label="${tr('Навигация','Navigation')}">${tabs.map(([key,ic,label])=>
      `<a href="#${key}" ${state.page===key?'aria-current="page"':''}>${icon(ic)}${label}</a>`).join('')}</nav>
    <div class="utilities"><span class="connection ${live?state.frame?.online?'connected':'offline':''}"><i></i>${connection}</span>
    ${button('language',tr('EN','RU'),'globe','language',`aria-label="${tr('EN · Switch to English','RU · Переключить на русский')}"`)}</div>
  </div>`
  if($('header').dataset.match!==markup){
    $('header').innerHTML=markup
    $('header').dataset.match=markup
  }
  document.title='Sunshift · '+tabs.find(t=>t[0]===state.page)[2]
}

function draw(onlyMap=false){
  header()
  const main=$('main')
  const focused=document.activeElement
  const action=focused?.dataset.action
  const id=focused?.dataset.id
  const keep=onlyMap && state.page==='map' && $('mapBody')
  if(keep) {
    $('mapBody').innerHTML=mapBody(state)
    if(state.plan.live) $('mapHead').innerHTML=mapTitle(state)
    else {
      if(focused!==$('time')) $('time').value=state.time
      if(focused!==$('clock')) $('clock').value=hm(state.time)
      syncTime()
    }
  }else if(state.page==='map'){
    main.innerHTML=`<div id="mapHead">${mapTitle(state)}</div><div id="mapBody">${mapBody(state)}</div>${timeBar(state)}`
  }else if(state.page==='schedule'){
    main.innerHTML=schedulePage(state)
  }else{
    main.innerHTML=energyPage(state)
  }
  if(action && !dialog.open && !focused.isConnected){
    Array.from(main.querySelectorAll('[data-action]')).find(b=>b.dataset.action===action&&b.dataset.id===id)?.focus({preventScroll:true})
  }
}

function syncTime(){
  if(!$('time'))return
  if($('timeCopy'))$('timeCopy').textContent=hm(state.time)
  $('time').style.setProperty('--percent',100*state.time/1439+'%')
  $('time').setAttribute('aria-valuetext',hm(state.time))
}

function validateSelections(){
  const ids=new Set(state.plan.rooms.map(r=>r.id))
  if(!ids.has(state.room)) state.room=state.plan.rooms[0]?.id||''
  if(!ids.has(state.filter)) state.filter=''
  state.events=state.events.filter(e=>ids.has(e.room))
}

async function refresh(onlyMap=false) {
  const request=++seq
  const {plan,day,time,weather,events}=state
  try {
    const next=plan.live?await api('live'):await api('simulate',{
      day,minute:time,weather,revision:plan.revision,events:events.filter(e=>e.day===day)
    })
    if(request!==seq) return
    if(next.revision!==plan.revision) return load()
    const previous=state.frame
    if(previous?.revision===next.revision && previous.day===next.day && previous.minute<next.minute && state.page==='map'){
      const old=previous.rooms.find(r=>r.id===state.room)
      const current=next.rooms.find(r=>r.id===state.room)
      if(current?.mode==='idle' && current.ac===false && old?.mode==='manual'
          && old.idleSeconds + (next.minute-previous.minute)*60>600){
        toast(current.id+tr(' · Кондиционер выключен после 10 минут без движения',' · AC switched off after 10 minutes without motion'))
      }
    }
    state.frame=next
    if(plan.live) {
      state.time=next.minute
      if(state.page!=='schedule')state.day=next.day
    }
    $('alert').hidden=true
    draw(onlyMap)
  }catch(error){
    if(request!==seq) return
    if(error.message==='stale' && !dialog.open) {
      toast(tr('Расписание обновлено из другой вкладки','Timetable updated from another tab'))
      return load()
    }
    fail(error)
  }
}

async function load(){
  const request=++seq
  try {
    const plan=await api('plan')
    if(request!==seq) return
    state.plan=plan
    validateSelections()
    await refresh()
  } catch(error) {if(request===seq) fail(error)}
}

function pause(){
  state.playing=false
  clearInterval(timer)
  const btn=document.querySelector('.play')
  if(btn){
    btn.innerHTML=icon('play')
    btn.title=tr('Запустить время','Play simulation')
    btn.setAttribute('aria-label',btn.title)
  }
}

function setTime(t){
  state.time=Math.max(0,Math.min(1439,t))
  if($('time')) $('time').value=state.time
  if($('clock')) $('clock').value=hm(state.time)
  syncTime()
  return refresh(true)
}

function play(){
  if(state.playing) return pause()
  state.playing=true
  if(state.time===1439) setTime(0)
  const btn=document.querySelector('.play')
  btn.innerHTML=icon('pause')
  btn.title=tr('Пауза','Pause')
  btn.setAttribute('aria-label',btn.title)
  timer=setInterval(()=>{
    if(state.time===1439)pause()
    else setTime(state.time+1)
  },650)
}

function openForm(op,id,room){
  pause()
  dialog.innerHTML=dialogContent(state,op,id,room)
  dialog.showModal()
}

function exportPlan(){
  const data={format:'sunshift-1',rooms:state.plan.rooms,lessons:state.plan.lessons}
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  link.download='Sunshift-schedule-'+state.plan.revision+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),2000)
}

async function submit(e){
  e.preventDefault()
  if(busy) return
  const form=e.target, op=form.dataset.op
  const item=formItem(form,backup)
  const submitButton=form.querySelector('[type=submit]')
  busy=true
  submitButton.disabled=true
  try{
    const updated=await api('plan',{revision:Number(form.dataset.revision),op,item})
    state.plan=updated
    if(op==='editRoom'||op==='addRoom'){
      if(op==='editRoom')state.events.forEach(ev=>{if(ev.room===item.original)ev.room=item.id})
      state.room=item.id
      if(state.page==='schedule') state.list='rooms'
    }
    if(op==='addLesson'||op==='editLesson'){
      state.room=item.room
      if(state.page==='schedule'){
        state.list='lessons'
        state.day=item.day
        if(state.filter)state.filter=item.room
      }
    }
    if(op==='restore'){
      state.events=[]
      state.filter=''
    }
    validateSelections()
    await refresh()
    dialog.close()
    toast(tr('Расписание сохранено','Timetable saved'))
  }catch(error){
    const box=$('formError')
    box.textContent=errorText(error.message)
    if(error.message==='stale') box.insertAdjacentHTML('beforeend',button('reload',tr('Обновить','Reload'),'reset','btn'))
    box.hidden=false
  }finally{
    busy=false
    submitButton.disabled=false
  }
}

dialog.addEventListener('submit',submit)
dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()})
dialog.addEventListener('input',e=>{
  if(e.target.name==='start' && e.target.value){
    $('prepNotice').textContent=tr('Подготовка с ','Preheating from ')+prepAt(minute(e.target.value))
  }
})

document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action]')
  if(!el || busy) return
  const {action,id,room,n,day,time}=el.dataset
  if(action==='play')return play()
  if(action==='close')return dialog.close()
  if(action==='reload'){dialog.close();return load()}
  if(action==='backMap'){document.querySelector('.floor')?.scrollIntoView({block:'center'});return}
  if(action==='language'){pause();switchLanguage();return draw()}
  if(/^(edit|delete|add)(Room|Lesson)$/.test(action))return openForm(action,id,room)
  if(action==='selectRoom'){
    state.room=id
    draw(true)
    if(innerWidth<920) document.querySelector('.detail')?.scrollIntoView({block:'nearest'})
    return
  }
  if(action==='locate'){
    state.room=id
    if(!state.plan.live && time)state.time=Number(time)
    location.hash='map'
    return
  }
  if(action==='sun'||action==='cloud'){
    state.weather=action
    return refresh()
  }
  if(action==='step'){pause();return setTime(state.time+Number(n))}
  if(action==='jump'){pause();return setTime(Number(time))}
  if(action==='reset'){
    pause()
    Object.assign(state,{time:555,day:5,weather:'sun',events:[]})
    toast(tr('Симуляция сброшена. Расписание сохранено.','Simulation reset. Timetable unchanged.'))
    return refresh()
  }
  if(['on','off','motion'].includes(action)){
    pause()
    if(state.events.length>=500)return toast(errorText('too_many_events'))
    state.events.push({type:action,time:state.time,day:state.day,room:state.room})
    return refresh(true)
  }
  if(action==='scheduleDay'){state.day=Number(day);return draw()}
  if(action==='showRooms'||action==='showLessons'){
    state.list=action==='showRooms'?'rooms':'lessons'
    return draw()
  }
  if(action==='backup')return exportPlan()
  if(action==='restore')$('backupFile').click()
})

document.addEventListener('input',e=>{
  if(e.target.id==='time'){
    pause()
    setTime(Number(e.target.value))
  }
})

document.addEventListener('change',async e=>{
  const {id,value}=e.target
  if(id==='clock'){
    pause()
    const clock=value.replace(/^(\d{1,2}):?(\d\d)$/,'$1:$2').padStart(5,'0')
    if(/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) setTime(minute(clock))
    else {
      e.target.value=hm(state.time)
      toast(tr('Введите время от 00:00 до 23:59','Enter a time from 00:00 to 23:59'))
    }
  }
  if(id==='day'){pause();state.day=Number(value);refresh()}
  if(id==='roomFilter'){state.filter=value;draw()}
  if(id==='sector'){
    state.room=sectors(state.plan.rooms)[Number(value)].rooms[0].id
    draw(true)
  }
  if(id==='backupFile' && e.target.files[0]){
    try{
      const file=e.target.files[0]
      if(file.size>4000000) throw Error()
      backup=JSON.parse(await file.text())
      if(backup?.format!=='sunshift-1'||!Array.isArray(backup.rooms)||!Array.isArray(backup.lessons)) throw Error()
      openForm('restore')
    } catch{toast(errorText('invalid'))}
    e.target.value=''
  }
})

document.addEventListener('keydown',e=>{
  if(e.target.id==='clock' && e.key==='Enter')e.target.blur()
})
document.addEventListener('focusin',e=>{
  if(e.target.id==='clock'){pause();e.target.select()}
})
window.addEventListener('hashchange',()=>{
  pause()
  state.page=route()
  if(!state.plan)return
  refresh()
  window.scrollTo(0,0)
})
window.addEventListener('focus',()=>{
  if(state.plan&&!dialog.open&&!busy&&!state.playing)load()
})
setInterval(async()=>{
  if(!state.plan || document.hidden || busy || dialog.open) return
  if(state.plan.live && state.page!=='schedule')return refresh(true)
  if(state.playing)return
  try{
    const latest=await api('plan')
    if(!dialog.open&&!busy&&latest.revision!==state.plan.revision)load()
  }catch(error){fail(error)}
},3000)
load()
