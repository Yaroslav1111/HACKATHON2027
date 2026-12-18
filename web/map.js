import {tr,esc,icon,hm,num,unit,status,mode,loc,pill,onOff,dayName,dayOptions,options,button,iconButton} from './ui.js'

import {weatherPanel,climateLabel} from './weather.js'
import {help} from './help.js'

export function sectors(rooms) {
  const groups=[]
  for (const room of rooms) {
    const name=loc(room)
    const last=groups.at(-1)
    if(!last || last.name!==name || last.rooms.length===6)
      groups.push({name,rooms:[],part:last?.name===name?last.part+1:1})
    groups.at(-1).rooms.push(room)
  }
  return groups
}

export function weatherSwitch(s) {
  return `<div class="segment weather" role="group" aria-label="${tr('Погода с 09:15','Weather from 09:15')}">
    ${['sun','cloud'].map((v,i)=>button(v,i?tr('Облачно','Cloudy'):tr('Солнечно','Sunny'),v,'',
     `aria-pressed="${s.weather===v}" title="${tr('Сценарий с 09:15','Scenario from 09:15')}"`)).join('')}</div>`
}

export function summary(s) {
  const f=s.frame
  const estimated=f.rooms.some(r=>r.kwSource==='estimate')
  const kw=n=>`${num(n,2)} <small>${unit()}</small>`
  const entries=[
    ['sun',tr('Солнечная генерация','Solar generation'),kw(f.solar)],
    ['bolt',tr('Потребление','Campus load'),(estimated?'≈ ':'')+kw(f.load)],
    ['grid',tr('Из сети','Grid import'),(estimated?'≈ ':'')+kw(f.grid)],
    ['people',tr('Идут занятия','Classes in session'),`${f.rooms.filter(r=>r.mode==='class').length} <small>${tr('из','of')} ${f.rooms.length}</small>`],
  ]
  return `<div class="summary">${help('summary')}${entries.map(([ic,label,value])=>`<div>${icon(ic)}<div><span>${label}</span><strong>${value}</strong></div></div>`).join('')}</div>`
}

// The architectural layer uses the same six room positions as the HTML buttons.
function architecture() {
  const panes=[0,1,2].map(i=>`<g transform="translate(${300*i},0)">
    <path d="M33 0h92m50 0h92" stroke="#f8fbfc" stroke-width="9"/>
    <path d="M33 0h92m50 0h92M79-4v8m142-8v8" stroke="#829b9c" stroke-width="2"/>
    <path d="M221 194h39" stroke="#fcfdfc" stroke-width="9"/>
    <path d="M260 194v-36" stroke="#607577" stroke-width="3"/>
    <path d="M260 158a36 36 0 0 0-36 36" stroke="#829393" stroke-width="1.5"/>
    <path d="M0 194h221m39 0h40" stroke="#637878" stroke-width="5"/>
    <path d="M0 0v194" stroke="#637878" stroke-width="5"/>
  </g>`).join('')
  const steps=Array.from({length:11},(_,i)=>`<path d="M${14+i*9} 206v48"/>`).join('')
  const plant=`<circle r="12" fill="#e2e8e5" stroke="#a7bcb1"/>
    ${[0,72,144,216,288].map(n=>`<path transform="rotate(${n})" d="M0 1Q-9-7 0-17Q9-7 0 1" fill="#92b6a7" stroke="#f6faf8"/>`).join('')}`
  return `<svg class="walls" aria-hidden="true" viewBox="0 0 900 460" preserveAspectRatio="none" fill="none">
    <rect width="900" height="460" stroke="#536968" stroke-width="8"/>
    ${panes}<g transform="translate(900,460) rotate(180)">${panes}</g>
    <g stroke="#96a9a6" stroke-width="1.6"><rect x="14" y="206" width="90" height="48"/>${steps}
      <path d="M21 230h76m-9-6 9 6-9 6" stroke="#697f7a" stroke-width="2"/>
      <rect x="796" y="206" width="90" height="48"/>
      <path d="M841 206v48m-23-12v-24m-7 7 7-7 7 7m39-7v24m-7-7 7 7 7-7"/>
    </g>
    <path d="M165 230h155m260 0h155" stroke="#b3c4c0" stroke-width="1.6" stroke-dasharray="7 7"/>
    <g transform="translate(135,230)">${plant}</g><g transform="translate(765,230)">${plant}</g>
  </svg>`
}

function device(name, value) {
  const label = name==='fan'?tr('Кондиционер','AC'):tr('Свет','Light')
  return `<span class="device ${value==null?'unknown':value?'enabled':'disabled'}" title="${label} · ${onOff(value)}">${icon(name)}<span class="srOnly">${label} </span><span>${value==null?'?':onOff(value)}</span></span>`
}

// Windows exist only as a demo scenario. Sunshift has no window sensors.
function paneControls(room,compact=false){
  if(!room.windows)return ''
  return room.windows.map((open,i)=>{
    const title=esc(room.id)+' · '+(open?tr('Закрыть окно ','Close window '):tr('Открыть окно ','Open window '))+(i+1)+tr(' (сценарий)',' (scenario)')
    const attrs=`data-id="${esc(room.id)}" data-pane="${i+1}" aria-label="${title}" title="${title}" aria-pressed="${open}"`
    return button('window',compact?String(i+1):'<i></i>',compact?(open?'openWindow':'window'):'',
      (compact?'paneSwitch':'pane')+(open?' opened':''),attrs)
  }).join('')
}

function roomCell(room, selected, live) {
  const kind=mode(room)
  const title=`${room.id}, ${status(kind)}, ${num(room.temp)} °C, ${num(room.kw,2)} ${unit()}, ${tr('кондиционер','AC')} ${onOff(room.ac)}, ${tr('свет','lights')} ${onOff(room.light)}`
  return `<div class="roomSlot${room.windowOpen?' ventilating':''}${room.failure?' stalled':''}"><button class="room ${kind}" data-action="selectRoom" data-id="${esc(room.id)}" title="${esc(title)}" aria-pressed="${selected}">
    <span class="roomHead"><strong>${esc(room.id)}</strong>${pill(!room.online&&room.mode!=='idle'?room.mode:kind)}</span>
    <span class="measures"><b>${num(room.temp)}<small>°C</small></b><span>${icon('bolt')}${room.kwSource==='estimate'?'≈':''}${num(room.kw,2)} ${unit()}</span></span>
    <span class="devices">${room.online?device('fan',room.ac)+device('light',room.light):pill('offline')}
      ${room.failure?`<span class="windowFlag">${icon('warning')}</span>`:room.windowOpen?`<span class="windowFlag">${icon('openWindow')}${room.windows?.filter(Boolean).length||''}</span>`:''}</span>
  </button>${room.windows&&!live?`<div class="panePair">${paneControls(room)}</div>`:''}</div>`
}

function floor(s) {
  const groups=sectors(s.plan.rooms)
  const index=Math.max(0,groups.findIndex(g=>g.rooms.some(r=>r.id===s.room)))
  const sector=groups[index]
  if(!sector) return `<div class="panel empty"><h2>${tr('Добавьте первую аудиторию','Add your first room')}</h2>${button('addRoom',tr('Добавить аудиторию','Add room'),'add','primary')}</div>`
  const groupNames=groups.map(({name,part},i)=>[i,name+(groups.some(g=>g.name===name&&g.part>1)?' / '+part:'')])
  const locations=groups.length===1 ? `<h2>${esc(sector.name)}</h2>` :
    `<select id="sector" aria-label="${tr('Этаж','Floor')}">${options(groupNames,index)}</select>`
  const rows=sector.rooms.map(info=>s.frame.rooms.find(r=>r.id===info.id))
  const add=tr('Добавить аудиторию','Add room')
  const cells=Array.from({length:6},(_,i)=>rows[i]?roomCell(rows[i],rows[i].id===s.room,s.plan.live):
    '<div class="roomSlot">'+button('addRoom',add,'add','room unassigned')+'</div>')
  return `<section class="panel floor">
    <div class="floorTop"><div>${icon('building')}${locations}</div>
    <div class="legend">${['class','prep','idle','manual'].map(k=>pill(k)).join('')}${help('map')}</div></div>
    <div class="blueprint">
      <div class="plan ${rows.some(r=>r.id.length>8)?'longCodes':''}">
        ${cells.slice(0,3).join('')}
        <div class="corridor">${tr('Коридор','Corridor')}</div>
        ${cells.slice(3).join('')}
        ${architecture()}
      </div>
    </div>
    <div class="floorFoot"><span>${icon('info')}${s.plan.live?tr('Условная схема этажа','Illustrative floor plan'):tr('Сценарий: нажмите на окно, чтобы открыть его. Датчиков окон нет','Scenario: click a window to open it. Rooms have no window sensors')}${s.plan.live?'':help('windows')}</span>
    ${button('addRoom',add,'add','link')}</div>
  </section>`
}

function metrics(s,r){
  const source = {remote:tr('Датчик пульта','AC remote'),sensor:tr('Датчик ESP32','ESP32 sensor'),simulated:tr('Пульт · модель','Simulated remote')}
  const power = {meter:tr('Счётчик','Meter'),estimate:tr('По номиналу','Rated estimate'),simulated:tr('Модель нагрузки','Simulated load')}
  return `<div class="readings">
    <div><span>${icon('temp')}${tr('Температура','Temperature')}</span><b>${num(r.temp)} °C</b><small>${source[r.tempSource]||'—'}${r.humidity!=null?`<span class="rh">${icon('drop')}${num(r.humidity,0)}%</span>`:''}</small></div>
    <div><span>${icon('bolt')}${tr('Мощность','Power')}</span><b>${num(r.kw,2)} ${unit()}</b><small>${power[r.kwSource]||'—'}</small></div>
  </div>`
}

function stages(lesson, frame, live) {
  if(!lesson || lesson.day!==frame.day || lesson.start<30) return ''
  const t=frame.minute
  const span=lesson.end-lesson.start
  const position=t<lesson.start?Math.max(0,50-(lesson.start-t)*50/30):50+(t-lesson.start)*50/span
  return `<div class="stages" style="--progress:${position}%">
    ${[[lesson.start-30,tr('Подготовка','Prepare')],[lesson.start,tr('Начало','Start')],[lesson.end,tr('Конец','End')]].map(([time,label])=>
      `<span class="${time<=t?'passed':''}">${live||time===1440?`<b>${hm(time)}</b>`:button('jump',hm(time),'','timeLink',`data-time="${time}" title="${tr('Перейти к ','Go to ')}${hm(time)}"`)}<small>${label}</small></span>`).join('')}
  </div>`
}

// What happened in this room today, so a viewer can follow why the AC stopped.
function story(r,rules){
  if(!r.story?.length)return ''
  const text={
    opened:tr('Открыто окно (сценарий)','Window opened (scenario)'),
    closed:tr('Окно закрыто (сценарий)','Window closed (scenario)'),
    suspect:tr('Температура перестала меняться — ждём подтверждения','Temperature stopped changing: waiting for confirmation'),
    stopped:tr(`Нет изменения ${rules.minutes} мин — кондиционер остановлен`,`No change for ${rules.minutes} min: AC stopped`),
    restarted:tr('Кондиционер перезапущен кнопкой','AC restarted with the button'),
  }
  return `<ol class="story" aria-label="${tr('События в аудитории','Room events')}">${r.story.map(e=>
    `<li class="${e.kind}"><b>${hm(e.minute)}</b><span>${text[e.kind]}</span></li>`).join('')}</ol>`
}

function detail(s) {
  const r=s.frame.rooms.find(v=>v.id===s.room)
  if(!r) return ''
  const f=s.frame
  const lessons=s.plan.lessons.filter(l=>l.room===r.id)
  const current=lessons.find(l=>l.id===r.lesson)
  const next=lessons.find(l=>l.day===f.day && l.start>f.minute)
  const lesson=current||next
  const states=[
    ['fan',tr('Кондиционер','Air conditioning'),r.ac,r.ac&&!s.plan.live?climateLabel(r.hvac):onOff(r.ac),r.requestedAc],
    ['light',tr('Освещение','Lighting'),r.light,onOff(r.light),r.requestedLight],
    ['motion',tr('Движение','Motion'),r.motion,r.motion==null?'—':r.motion?tr('Есть','Detected'):tr('Нет','None')]
  ]
  const auto=['class','prep'].includes(r.mode)
  const manual=r.mode==='manual'
  const forecast=!s.plan.live&&r.nextMinute>f.minute?`${tr('К','By')} ${hm(r.nextMinute)} → ${num(r.nextTemp)} °C.`:''
  const rules=s.plan.rules
  const scenario=!s.plan.live&&r.windowOpen?tr('Окно открыто (сценарий). Датчика нет: Sunshift заметит это только по температуре. ','Window open (scenario). There is no sensor: Sunshift can only notice it through the temperature. '):''
  const message=r.block==='stalled'?tr(
    `Кондиционер остановлен: за ${Math.round(r.failure.seconds/60)} мин температура изменилась на ${num(r.failure.gain,2)} °C (${num(r.failure.initial)} → ${num(r.failure.final)} °C), а нужно ${num(r.failure.minimum)} °C. Вероятно, открыто окно или кондиционер неисправен. Закройте окна и нажмите ${s.plan.live?'кнопку кондиционера в аудитории':'«Перезапустить»'}.`,
    `AC stopped: in ${Math.round(r.failure.seconds/60)} min the temperature moved ${num(r.failure.gain,2)} °C (${num(r.failure.initial)} → ${num(r.failure.final)} °C); ${num(r.failure.minimum)} °C was needed. A window is probably open, or the AC is weak. Close the windows, then press ${s.plan.live?'the AC button in the room':'Restart AC'}.`)
    :r.monitoring?tr(
      `Ждём подтверждения: ${r.monitoring.minutes} мин нет движения к ${r.target}° (${num(r.monitoring.change,2)} °C). В ${hm(r.monitoring.decide)} Sunshift сравнит с ${hm(r.monitoring.since)}: если температура изменилась меньше чем на ${num(rules.gain)} °C, кондиционер остановится.`,
      `Waiting for confirmation: no progress towards ${r.target}° for ${r.monitoring.minutes} min (${num(r.monitoring.change,2)} °C). At ${hm(r.monitoring.decide)} Sunshift compares with ${hm(r.monitoring.since)}: a change under ${num(rules.gain)} °C stops the AC.`)
    :scenario?scenario+forecast
    :r.block==='weather'?tr('Автозапуск на паузе. Уличная температура в заданном диапазоне.','Automatic AC paused. Outside temperature is within the configured range.')
    :manual?tr(`Без движения ${Math.floor(r.idleSeconds/60)} мин. Отключение после 10 минут простоя.`,`Idle for ${Math.floor(r.idleSeconds/60)} min. AC stops after 10 minutes without motion.`)
    :r.mode==='prep'&&current?tr(`До занятия ${(current.start-f.minute+1440)%1440} мин. Подготовка началась за 30 минут до пары.`,`Class starts in ${(current.start-f.minute+1440)%1440} min. Preparation starts 30 minutes early.`)
    :r.mode==='class'&&current?tr(`До конца пары ${current.end-f.minute} мин. Свет останется включённым.`,`Class ends in ${current.end-f.minute} min. Lights stay on until then.`)
    :tr('Вне занятий кондиционер отключится после 10 минут без движения.','Outside class, AC shuts off after 10 minutes without motion.')
  return `<aside class="panel detail">
    <div class="roomTitle"><h2>${esc(r.id)}</h2>${pill(mode(r))}${help('room')}${iconButton('editRoom',tr('Редактировать помещение','Edit room'),'edit',`data-id="${esc(r.id)}"`)}</div>
    ${metrics(s,r)}
    <div class="stateList">${states.map(([ic,label,val,display,command])=>`<div>
      ${icon(ic)}<span>${label}${ic==='fan'&&r.target?` · ${r.target}°`:''}</span>
      <b class="${val?'positive':''}">${display}</b>
      ${s.plan.live && command!=null?`<small>${tr('Команда','Command')} · ${ic==='fan'&&command?climateLabel(r.hvac):onOff(command)}</small>`:''}
    </div>`).join('')}
    ${s.plan.live?'':`<div class="windowRow">${icon(r.windowOpen?'openWindow':'window')}<span>${tr('Окна · сценарий','Windows · scenario')}</span>
      <span class="windowBtns">${paneControls(r,true)}</span>${button('sensors',tr('Сбои','Faults'),'rules','link')}
    </div>`}</div>
    <div class="upcoming"><div>${icon('calendar')}<span>${r.mode==='class'?tr('Сейчас','Now'):tr('Следующее занятие','Next class')}</span>
      ${iconButton(lesson?'editLesson':'addLesson',lesson?tr('Изменить занятие','Edit class'):tr('Добавить занятие','Add class'),lesson?'edit':'add',`data-id="${lesson?.id||''}" data-room="${esc(r.id)}"`)}
    </div>
    ${lesson?`<div class="className"><b>${esc(lesson.title)}</b><span>${lesson.day!==f.day?dayName(lesson.day,true)+' ':''}${hm(lesson.start)}–${hm(lesson.end)}</span></div>${stages(lesson,f,s.plan.live)}`:`<p>${tr('Сегодня больше нет занятий','No more classes today')}</p>`}
    </div>
    <div class="explain ${r.block==='stalled'?'attention':r.monitoring?'watching':''}">${r.online?message:tr('Телеметрия недоступна. Команды приостановлены.','No recent telemetry. Commands are suspended.')}</div>
    ${story(r,rules)}
    ${s.plan.live?`<small>${r.online?tr('Показания получены ','Last reading ')+r.age+tr(' с назад','s ago'):tr('Ожидание показаний','Waiting for readings')}</small>`:
      `<div class="actions">${button('motion',tr('Движение','Motion'),'motion','btn',r.motion?'disabled':'')}${r.block==='stalled'?
        button('on',tr('Перезапустить','Restart AC'),'fan','primary',`title="${tr('Включить кондиционер снова','Turn the AC back on')}"`):auto?
        button('addLesson',tr('Занятие','Class'),'add','btn',`data-room="${esc(r.id)}"`):
        button(manual?'off':'on',manual?tr('Выключить','AC off'):tr('Включить','AC on'),'fan','btn',`title="${tr('Кондиционер','Air conditioning')}"`)}</div>`}
    ${button('backMap',tr('Вернуться к карте','Back to map'),'map','link backMap')}
  </aside>`
}

export function timeBar(s) {
  if(s.plan.live) return ''
  const play = s.playing ? tr('Пауза','Pause') : tr('Запустить время','Play simulation')
  return `<div class="panel transport">
    <div class="playGroup">${button('play','',s.playing?'pause':'play','play',`aria-label="${play}" title="${play}"`)}
    <label><input type="text" inputmode="numeric" id="clock" maxlength="5" value="${hm(s.time)}" aria-label="${tr('Время ЧЧ:ММ','Time HH:MM')}"></label></div>
    <div class="scrub"><input type="range" id="time" min="0" max="1439" value="${s.time}" aria-label="${tr('Время симуляции','Simulation time')}" aria-valuetext="${hm(s.time)}" style="--percent:${100*s.time/1439}%">
    <div>${['00','06','12','18','24'].map(h=>`<span>${h}:00</span>`).join('')}</div></div>
    <div class="steps">${[1,10,30].map(n=>button('step','+'+n+' '+tr('мин','min'),'','btn',`data-n="${n}"`)).join('')}${iconButton('reset',tr('Сбросить симуляцию','Reset simulation'),'reset')}${help('time')}</div>
  </div>`
}

export function mapTitle(s) {
  return `<div class="pageHead"><h1>${tr('Карта аудиторий','Room map')}${help('overview')}</h1>${s.plan.live?'':`<span class="timeCopy">${icon('clock')}<b id="timeCopy">${hm(s.time)}</b></span>`}
    <div class="tools weatherTools">${weatherPanel(s)}${s.plan.live?`<b>${dayName(s.frame.day)}, ${hm(s.frame.minute)}</b>`:
     `<label class="selectDay">${icon('calendar')}<select id="day" aria-label="${tr('День недели','Weekday')}">${dayOptions(s.day)}</select></label>${weatherSwitch(s)}`}${help('weather')}
    </div></div>`
}

export function mapBody(s) {
  return `${summary(s)}<div class="workspace">${floor(s)}${detail(s)}</div>`
}
