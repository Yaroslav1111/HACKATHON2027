import { $, esc, tr, lang, switchLanguage, num, prepAt, hm, minute, icon, button, dayName } from './ui.js'
import { sectors, mapBody, mapTitle, timeBar } from './map.js'
import { schedulePage, dialogContent, formItem } from './schedule.js'
import { energyPage } from './energy.js'
import { maintenancePage, maintenanceDialog, ruleItem, notifyIssue } from './maintenance.js'
import { defaultWeather, weatherData, weatherDialog, bindWeather } from './weather.js'
import { startTour, offerTour } from './help.js'

// At start the window in A105 is already open: its AC starts preparing at 09:15, the
// temperature barely moves, and Sunshift stops it at 09:45. Reset brings it back.
const demoEvents=()=>[{type:'open',time:550,day:5,room:'A105',pane:1,scripted:true}]
const state = {
  page:route(), list:'lessons', filter:'', plan:null, frame:null, room:'A102',
  time:555, day:5, ...defaultWeather, events:demoEvents(), playing:false, queue:'open', baseline:'habit'
}
let seq=0, timer, toastTimer, backup, busy=false, lastNotice=null
const dialog=$('dialog')
const preview=window.sunshiftPreview
preview?.connect(state, pause, toast)
function route(){
  const hash=location.hash.slice(1)
  return ['schedule','energy','maintenance'].includes(hash)?hash:'map'
}

function errorText(code) {
  const messages={
    changed_ticket:tr('Заявка обновилась. Откройте её заново.','Ticket changed. Reopen it to continue.'),
    still_active:tr('Устраните причину активного сигнала перед закрытием заявки.','Clear the signal before resolving this ticket.'),
    temperature_range:tr('Порог обогрева должен быть ниже порога охлаждения.','Heating threshold must be lower than the cooling threshold.'),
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
  const tabs=[['map','map',tr('Карта','Room map')],['schedule','calendar',tr('Расписание','Timetable')],['energy','chart',tr('Энергия','Energy')],['maintenance','wrench',tr('Заявки','Maintenance')]]
  const count=state.frame?.tickets?.filter(t=>t.status!=='closed').length||0
  const live=state.plan.live
  const connection=!live?tr('Симуляция','Simulation'):state.frame?.online?tr('MQTT подключён','MQTT online'):tr('Нет связи','Disconnected')
  const markup=`<div class="wrap navbar">
    <a href="#map" class="brand"><img alt="" src="/mark.svg" width="38" height="38">Sunshift</a>
    <nav aria-label="${tr('Навигация','Navigation')}">${tabs.map(([key,ic,label])=>
      `<a href="#${key}" ${state.page===key?'aria-current="page"':''}>${icon(ic)}<span>${label}</span>${key==='maintenance'&&count?`<b class="issueCount">${count}</b>`:''}</a>`).join('')}</nav>
    <div class="utilities"><span class="connection ${live?state.frame?.online?'connected':'offline':''}"><i></i>${connection}</span>
    ${preview?button('idea',tr('Идея','Idea'),'light','ideaBtn',`title="${tr('Живой просмотр · Добавить идею','Live preview · Add an idea')}"`):''}
    ${button('tour',`<span>${tr('Тур','Tour')}</span>`,'help','tourBtn',`aria-label="${tr('Показать тур по Sunshift','Show the Sunshift tour')}"`)}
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
    main.innerHTML=state.page==='maintenance'?maintenancePage(state):energyPage(state)
  }
  if(action && !dialog.open && !focused.isConnected){
    Array.from(main.querySelectorAll('[data-action]')).find(b=>b.dataset.action===action&&b.dataset.id===id
      && b.dataset.pane===focused.dataset.pane && b.classList.contains('pane')===focused.classList.contains('pane'))?.focus({preventScroll:true})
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

function checkAlerts(tickets){
  const newWarnings=tickets.filter(t=>t.notice>lastNotice && t.status!=='closed')
  if(lastNotice!=null){
    // A transient peak can clear before the next screen refresh. Its ticket still matters.
    for(const entry of newWarnings.sort((a,b)=>a.notice-b.notice))notifyIssue(entry,newWarnings.length)
  }
  lastNotice=tickets.reduce((n,t)=>Math.max(n,t.notice),lastNotice||0)
}

function simulationData(){
  const {plan,day,time,weather,outdoor,humidity,clouds,cloudStart,events}=state
  return {day,minute:time,weather,outdoor,humidity,clouds,cloudStart,revision:plan.revision,events:events.filter(e=>e.day===day)}
}

async function refresh(onlyMap=false) {
  const request=++seq
  const {plan}=state
  try {
    const next=plan.live?await api('live'):await api('simulate',simulationData())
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
    checkAlerts(next.tickets)
    state.frame=next
    if(plan.live) {
      state.time=next.minute
      if(state.page!=='schedule')state.day=next.day
    }
    $('alert').hidden=true
    if(!onlyMap && state.page==='maintenance')$('ticketAlert').hidden=true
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
    preview?.ready(play)
    offerTour()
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
  if(op==='weather'){
    dialog.innerHTML=weatherDialog(state)
    dialog.showModal()
    bindWeather($('editForm'),data=>api('simulate',{...simulationData(),...data,preview:true}))
    return
  }
  dialog.innerHTML=['sensors','rules','work','resolve'].includes(op)?
    maintenanceDialog(state,op,id):dialogContent(state,op,id,room)
  dialog.showModal()
}

function exportPlan(){
  const data={format:'sunshift-1',rooms:state.plan.rooms,lessons:state.plan.lessons,rules:state.plan.rules}
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  link.download='Sunshift-schedule-'+state.plan.revision+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),2000)
}

async function simulateEvent(type,extra={}){
  if(state.plan.live)return
  if(state.events.length>=500)return toast(errorText('too_many_events'))
  if(dialog.open)dialog.close()
  state.events.push({type,time:state.time,day:state.day,room:state.room,...extra})
  if(state.page!=='map'){location.hash='map';return}
  return refresh(true)
}

async function submit(e){
  e.preventDefault()
  if(busy) return
  const form=e.target, op=form.dataset.op
  if(op==='weather'){
    Object.assign(state,weatherData(form))
    dialog.close()
    return refresh()
  }
  if(op==='sensors')return simulateEvent('load',{value:Number(form.elements.extra.value)})
  const task=op==='work'||op==='resolve'
  const item=task?Object.fromEntries(new FormData(form)):op==='rules'?ruleItem(form):formItem(form,backup)
  const submitButton=form.querySelector('[type=submit]')
  busy=true
  submitButton.disabled=true
  try{
    if(task){
      const tickets=await api('tickets',{...item,id:Number(form.dataset.id),version:Number(form.dataset.version),status:op==='resolve'?'closed':'working'})
      state.frame.tickets=tickets
      dialog.close()
      draw()
      return toast(op==='resolve'?tr('Заявка закрыта','Ticket resolved'):tr('Заявка обновлена','Ticket updated'))
    }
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
      state.events=demoEvents()
      state.filter=''
    }
    validateSelections()
    await refresh()
    dialog.close()
    toast(op==='rules'?tr('Правила сохранены','Rules saved'):tr('Расписание сохранено','Timetable saved'))
  }catch(error){
    const box=$('formError')
    box.textContent=errorText(error.message)
    if(['stale','changed_ticket','still_active'].includes(error.message)) box.insertAdjacentHTML('beforeend',button('reload',tr('Обновить','Reload'),'reset','btn'))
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
    $('prepNotice').textContent=tr('Подготовка с ','Preparation starts at ')+prepAt(minute(e.target.value))
  }
})

async function toggleNotifications(){
  if(localStorage.getItem('sunshift.alerts')==='on'){
    localStorage.removeItem('sunshift.alerts')
    toast(tr('Уведомления только на сайте','In-app notifications only'))
  }else{
    let enabled=false
    try{enabled=window.Notification&&await Notification.requestPermission()==='granted'}catch{}
    if(enabled)localStorage.setItem('sunshift.alerts','on')
    toast(enabled?tr('Уведомления браузера включены','Browser notifications enabled'):
      tr('Уведомления доступны в разделе «Заявки»','Alerts are available in Maintenance'))
  }
  draw()
}

$('ticketAlert').addEventListener('click',()=>{
  $('ticketAlert').hidden=true
  state.queue='open'
  if(state.page==='maintenance')draw()
})

document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action]')
  if(!el || busy) return
  const {action,id,room,n,day,time}=el.dataset
  if(action==='idea')return preview?.open()
  if(action==='tour'){pause();return startTour()}
  if(action==='weather')return openForm('weather')
  if(action==='play')return play()
  if(['sensors','rules','work','resolve'].includes(action))return openForm(action,id)
  if(action==='notify')return toggleNotifications()
  if(action==='baselineHabit'||action==='baselineTimer'){
    state.baseline=action==='baselineHabit'?'habit':'timer'
    return draw()
  }
  if(action==='queueOpen'||action==='queueClosed'){
    state.queue=action==='queueOpen'?'open':'closed'
    return draw()
  }
  if(['window','fault','nightTest','clearLoad'].includes(action)&&!state.plan.live){
    if(id)state.room=id
    const r=state.frame.rooms.find(v=>v.id===state.room)
    if(!r)return
    if(action==='window'){
      if(el.closest('#dialog'))pause()
      const pane=Number(el.dataset.pane||1)
      return simulateEvent(r.windows[pane-1]?'close':'open',{pane})
    }
    if(action==='fault')return simulateEvent(r.fault?'repaired':'fault')
    if(action==='nightTest'){
      state.time=state.plan.rules.nightStart
      return simulateEvent('load',{value:0.25})
    }
    return simulateEvent('load',{value:0})
  }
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
    state.clouds=action==='sun'?0:100
    state.cloudStart=555
    return refresh()
  }
  if(action==='step'){pause();return setTime(state.time+Number(n))}
  if(action==='jump'){pause();return setTime(Number(time))}
  if(action==='reset'){
    pause()
    Object.assign(state,{time:555,day:5,...defaultWeather,events:demoEvents()})
    $('ticketAlert').hidden=true
    toast(tr('Симуляция и демо-заявки сброшены. Расписание сохранено.','Simulation and demo tickets reset. Timetable unchanged.'))
    // Demo tickets belong to the simulated run. Clear them before the first new frame observes the room.
    return api('tickets',{op:'reset'}).catch(()=>{}).then(()=>refresh())
  }
  if(['on','off','motion'].includes(action)){
    pause()
    return simulateEvent(action)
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
  if(state.plan&&!document.querySelector('dialog[open]')&&!busy&&!state.playing)load()
})
setInterval(async()=>{
  if(!state.plan || busy) return
  if(document.hidden || dialog.open){
    if(state.plan.live && localStorage.getItem('sunshift.alerts')==='on'){
      try{checkAlerts(await api('tickets'))}catch{}
    }
    return
  }
  if(state.plan.live && state.page!=='schedule')return refresh(true)
  if(state.playing)return
  try{
    const latest=await api('plan')
    if(!dialog.open&&!busy&&latest.revision!==state.plan.revision)return load()
    if(!state.frame||busy||dialog.open)return
    const tickets=await api('tickets')
    if(!busy&&!dialog.open&&state.frame&&JSON.stringify(tickets)!==JSON.stringify(state.frame.tickets)){
      state.frame.tickets=tickets
      checkAlerts(tickets)
      if(state.page==='maintenance')draw()
      else header()
    }
  }catch(error){fail(error)}
},3000)
load()
