import {tr,esc,hm,num,unit,dayName,button,iconButton,icon,minute} from './ui.js'
import {help} from './help.js'

export function alertTitle(ticket){
  const e=ticket.evidence
  if(ticket.kind==='heating')return e.hvac==='cool'?tr('Температура не снижается','Cooling had no effect'):tr('Температура не растёт','Heating had no effect')
  if(e.high&&e.night)return tr('Высокая мощность ночью','High power at night')
  return e.high?tr('Превышена мощность','High power draw'):tr('Ночной расход','Overnight consumption')
}
const states=()=>({new:tr('Новая','New'),working:tr('В работе','In progress'),closed:tr('Закрыта','Resolved')})
function proof(t) {
  const e=t.evidence
  if(t.kind==='heating')return tr(
    `${num(e.initial)} → ${num(e.final)} °C за ${Math.round(e.seconds/60)} мин при нужных ${num(e.minimum)} °C. Кондиционер остановлен. Вероятно, открыто окно. Если окна закрыты, проверьте кондиционер.`,
    `${num(e.initial)} → ${num(e.final)} °C in ${Math.round(e.seconds/60)} min, ${num(e.minimum)} °C needed. AC stopped. A window is probably open. If the windows are closed, inspect the AC.`)
  const limits=[]
  if(e.high)limits.push(tr(`порог ${num(e.limit,2)} кВт`,`limit ${num(e.limit,2)} kW`))
  if(e.night)limits.push(tr(`ночной порог ${num(e.nightLimit,3)} кВт (${hm(e.nightStart)}–${hm(e.nightEnd)})`,
    `night limit ${num(e.nightLimit,3)} kW (${hm(e.nightStart)}–${hm(e.nightEnd)})`))
  const extra=e.highMinute!=null?tr('Превышение ','Peak alert ')+dayName(e.highDay,true)+' '+hm(e.highMinute):
    e.nightMinute!=null?tr('Ночной сигнал ','Night alert ')+dayName(e.nightDay,true)+' '+hm(e.nightMinute):''
  return tr('Пиковая мощность ','Peak draw ')+num(e.peak,3)+' '+unit()+' · '+limits.join(' · ')+(extra?' · '+extra:'')
}
function ticketRow(s,t){
  const closed=t.status==='closed'
  const severity=closed?'resolved':t.evidence.high?'urgent':'attention'
  const attrs=`data-id="${t.id}"`
  return `<article class="ticket ${severity}" id="ticket-${t.id}">
    <div class="ticketSymbol">${icon(closed?'check':t.kind==='power'?'bolt':'temp')}</div>
    <div class="ticketText">
      <div class="ticketMeta"><strong>#${String(t.id).padStart(3,'0')}</strong>
        ${s.plan.rooms.some(r=>r.id===t.room)?button('locate',esc(t.room),'map','link',`data-id="${esc(t.room)}"`):esc(t.room)}
        <span>${s.plan.live?esc(t.opened.slice(0,10)):dayName(t.day,true)} · ${hm(t.minute)}</span>
        <span class="ticketState">${states()[t.status]}</span>
      </div>
      <h3>${alertTitle(t)}</h3>
      <p>${proof(t)}</p>
      ${t.technician?`<p><b>${esc(t.technician)}</b>${t.note?' · '+esc(t.note):''}</p>`:''}
    </div>
    <div class="ticketActions">
      ${closed?'':`<small class="${t.active?'activeSignal':'positive'}">${t.active?tr('Сигнал активен','Active signal'):tr('Сигнал снят','Signal cleared')}</small>
      ${button('work',t.status==='new'?tr('Взять в работу','Assign'):tr('Изменить','Edit'),'edit','btn',attrs)}
      ${!t.active?button('resolve',tr('Закрыть','Resolve'),'check','primary',attrs):''}`}
    </div>
  </article>`
}
export function maintenancePage(s){
  const records=s.frame.tickets
  const open=records.filter(t=>t.status!=='closed')
  const shown=s.queue==='open'?open:records.filter(t=>t.status==='closed')
  const rules=s.plan.rules
  const enabled=window.Notification?.permission==='granted'&&localStorage.getItem('sunshift.alerts')==='on'
  return `<div class="pageHead">
    <h1>${tr('Техобслуживание','Maintenance')}${help('maintenance')}</h1>
    <div class="tools">
      ${button('notify',enabled?tr('Уведомления вкл.','Notifications on'):tr('Уведомления','Notifications'),'bell','btn')}
      ${button('rules',tr('Пороги и правила','Thresholds'),'rules','primary')}
    </div>
  </div>
  <section class="panel maintenance">
    <div class="rosterHeader">
      <div class="segment">
        ${button('queueOpen',tr('Открытые','Open')+' · '+open.length,'','',`aria-pressed="${s.queue==='open'}"`)}
        ${button('queueClosed',tr('Закрытые','Resolved'),'','',`aria-pressed="${s.queue==='closed'}"`)}
      </div>
      <small>${s.plan.live? tr('Уведомления через MQTT','Alerts via MQTT'):tr('Демо · Без отправки в CIU','Simulation · No messages to CIU')}</small>
    </div>
    ${shown.length?shown.map(t=>ticketRow(s,t)).join(''):`<div class="empty">
      ${icon(s.queue==='open'?'check':'calendar')}<h2>${s.queue==='open'?tr('Нет открытых заявок','No open tickets'):tr('Нет закрытых заявок','No resolved tickets')}</h2>
      ${s.plan.live||!s.room?'':button('sensors',tr('Проверить датчики','Test sensors')+' · '+esc(s.room),'signal','btn')}
    </div>`}
  </section>
  <div class="policyNote">
    <p>${icon('bolt')}${tr('Заявка при мощности выше ','Report draw above ')}${num(rules.limit,2)} ${unit()} · ${hm(rules.nightStart)}–${hm(rules.nightEnd)} ${tr('выше','above')} ${num(rules.nightLimit,3)} ${unit()}</p>
    <p>${icon('temp')}${tr('Минимальное изменение температуры','Minimum temperature change')} · ${num(rules.gain)} °C ${tr('за','in')} ${rules.minutes} ${tr('мин','min')}</p>
    <p>${icon('info')}${tr('Высокая мощность требует проверки. По ней нельзя установить причину неисправности.','Unexpected power draw requires inspection. It does not identify the cause.')}</p>
  </div>`
}

function field(name,title,value,attrs){
  return `<label>${title}<input name="${name}" required value="${esc(value)}" ${attrs}></label>`
}
function rulesContent(r) {
  const decimal='type="number" step="0.1"'
  return `<h3>${tr('Наружная температура','Outdoor temperature')}</h3>
    <div class="two">
      ${field('heatBelow',tr('Обогрев ниже, °C','Heat below, °C'),r.heatBelow,decimal+' min="-20" max="35"')}
      ${field('coolAt',tr('Охлаждение от, °C','Cool from, °C'),r.coolAt,decimal+' min="5" max="50"')}
    </div>
    <h3>${tr('Окно или слабый кондиционер','Open window or weak AC')}</h3>
    <div class="two">
      ${field('minutes',tr('Период, мин','Period, min'),r.minutes,'type="number" min="1" max="120"')}
      ${field('gain',tr('Изменение, °C','Min. change, °C'),r.gain,decimal+' min="0.1" max="5"')}
    </div>
    <small>${tr('Датчиков на окнах нет. Если за этот период температура изменится меньше заданного, кондиционер остановится до нажатия кнопки. Проверка действует, если до цели не менее 1 °C.','There are no window sensors. If the temperature moves less than this during the period, the AC stops until someone presses its button. Checked only when at least 1 °C from the target.')}</small>
    <h3>${tr('Пороги мощности','Power thresholds')}</h3>
    <div class="two">
      ${field('limit',tr('Всегда выше, кВт','Always above, kW'),r.limit,'type="number" step="0.01" min="0.01" max="1000"')}
      ${field('nightLimit',tr('Ночью выше, кВт','At night above, kW'),r.nightLimit,'type="number" step="0.001" min="0" max="1000"')}
      ${field('nightStart',tr('Начало ночи','Night starts'),hm(r.nightStart),'type="time"')}
      ${field('nightEnd',tr('Конец ночи','Night ends'),hm(r.nightEnd),'type="time"')}
    </div>
    <small>${tr('Правила действуют для всех помещений.','Rules apply to every room.')}</small>`
}
function testContent(s){
  const r=s.frame.rooms.find(room=>room.id===s.room)
  const rules=s.plan.rules
  const canTest=r.hvac!=='off'||r.fault
  return `<p>${tr('Проверка в симуляции. Реальные команды не отправляются.','Simulation only. No commands will be sent to equipment.')}</p>
    <div class="two">${r.windows.map((open,i)=>button('window',
        (open?tr('Закрыть окно ','Close window '):tr('Открыть окно ','Open window '))+(i+1),open?'openWindow':'window','btn',`data-pane="${i+1}"`)).join('')}</div>
    <small>${tr(`Сценарий: Sunshift не видит окна. Он заметит, что температура не меняется, и остановит кондиционер через ${rules.minutes} мин.`,
      `Scenario: Sunshift cannot see windows. It notices the temperature not changing and stops the AC after ${rules.minutes} min.`)}</small>
    ${button('fault',r.fault?tr('Восстановить нагрев или охлаждение','Restore HVAC performance'):tr('Слабая работа кондиционера','Simulate weak AC'),'temp','btn',canTest?'':'disabled')}
    <small>${r.fault?tr('После проверки работа возобновится по расписанию.','Once checked, scheduled control resumes.'):canTest?
      tr(`Добавьте ${rules.minutes} минут, пока кондиционер работает, чтобы проверить остановку.`,
       `Advance ${rules.minutes} minutes while AC is enabled to test the cut-off.`):
      tr('Выберите аудиторию с работающим кондиционером.','Choose a room with running AC.')}</small>
    ${field('extra',tr('Дополнительная нагрузка, кВт','Additional load, kW'),r.extra||5.6,'type="number" step="0.001" min="0" max="1000"')}
    ${button('nightTest',tr('Ночной тест','Night test')+' · '+hm(rules.nightStart)+' · +0.25 '+unit(),'moon','btn')}
    ${r.extra?button('clearLoad',tr('Убрать нагрузку','Clear test load'),'reset','btn'):''}
    <small>${tr('Нагрузка суммируется с приборами комнаты до сброса.','Test load is added to room devices until cleared.')}</small>`
}
export function maintenanceDialog(s,op,id){
  const t=s.frame.tickets.find(row=>row.id===Number(id))
  const isTask=op==='work'||op==='resolve'
  const title={rules:tr('Пороги и правила','Thresholds'),sensors:tr('Датчики','Test sensors')+' · '+esc(s.room),
    work:tr('В работу','Assign')+' #'+id,resolve:tr('Закрыть заявку','Resolve')+' #'+id}[op]
  const content=isTask?`<p><strong>${esc(t.room)} · ${alertTitle(t)}</strong></p><p>${proof(t)}</p>
    ${field('technician',tr('Техник или служба','Technician or team'),t.technician,'maxlength="64" autofocus')}
    <label>${tr('Комментарий','Note')}<input name="note" value="${esc(t.note)}" maxlength="300"></label>
    <small>${tr('Назначение сохраняется в локальном журнале.','The assignment is saved in this local inbox.')}</small>`
    :op==='rules'?rulesContent(s.plan.rules):testContent(s)
  return `<form id="editForm" data-op="${op}" data-id="${id||''}" data-revision="${s.plan.revision}" data-version="${t?.version||0}">
    <div class="dialogTitle"><h2 id="dialogTitle">${title}${op==='rules'||op==='sensors'?help(op):''}</h2>${iconButton('close',tr('Закрыть','Close'),'close')}</div>
    <div class="fields">${content}</div>
    <div id="formError" role="alert" hidden></div>
    <div class="dialogActions">${button('close',tr('Отмена','Cancel'))}
      <button type="submit" class="primary">${op==='sensors'?tr('Добавить нагрузку','Apply load'):tr('Сохранить','Save')}</button>
    </div>
  </form>`
}
export function ruleItem(form) {
  return Object.fromEntries([...new FormData(form)].map(([key,value])=>
    [key,['nightStart','nightEnd'].includes(key)?minute(value):Number(value)]))
}

export function notifyIssue(ticket,count=1) {
  const name='#'+ticket.id+' · '+ticket.room+' · '+alertTitle(ticket)
  const box=document.getElementById('ticketAlert')
  if(box){
    box.textContent=name+(count>1?'  +'+(count-1):'')+' →'
    box.hidden=false
    clearTimeout(notifyIssue.timer)
    notifyIssue.timer=setTimeout(()=>{box.hidden=true},6500)
  }
  if(window.Notification?.permission==='granted'&&localStorage.getItem('sunshift.alerts')==='on'){
    try {
      const notice=new Notification('Sunshift · Maintenance',{body:name, tag:'sunshift-'+ticket.id,icon:'/mark.svg'})
      notice.onclick=()=>{window.focus();location.hash='maintenance';notice.close()}
    }catch{}
  }
}
