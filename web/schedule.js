import {tr,esc,icon,hm,minute,loc,unit,prepAt,num,days,dayOptions,dayName,options,button,iconButton} from './ui.js'
import {help} from './help.js'

const roomOptions = (s,id,all=false) => options([
  ...(all?[['',tr('Все аудитории','All rooms')]]:[]),
  ...s.plan.rooms.map(r=>[r.id,r.id])
],id)

function rowActions(kind,id) {
  const attrs=`data-id="${esc(id)}"`
  return `<div class="rowActions">${iconButton('edit'+kind,tr('Изменить','Edit'),'edit',attrs)}
    ${iconButton('delete'+kind,tr('Удалить','Delete'),'trash',attrs)}</div>`
}

function roomTable(s) {
  return `<div class="records roomRecords">
    <div class="line columns"><span>${tr('Аудитория','Room')}</span><span>${tr('Расположение','Location')}</span>
      <span>${tr('Кондиционер','AC')}</span><span>${tr('Свет','Light')}</span><span>${tr('Пар в неделю','Weekly classes')}</span><span></span></div>
    ${s.plan.rooms.map(r=>`<div class="line">
      ${button('locate',esc(r.id),'map','link',`data-id="${esc(r.id)}"`)}
      <span>${esc(loc(r))}</span>
      <span>${icon('fan')}${num(r.acKw,2)} ${unit()}</span>
      <span>${icon('light')}${num(r.lightKw,2)} ${unit()}</span>
      <span>${icon('calendar')}${s.plan.lessons.filter(l=>l.room===r.id).length}</span>
      ${rowActions('Room',r.id)}
    </div>`).join('')}
  </div>`
}

function lessonTable(s) {
  const items=s.plan.lessons.filter(l=>l.day===s.day && (!s.filter || s.filter===l.room))
  return `<div class="filters">
    <div class="days">${days.map(d=>button('scheduleDay',dayName(d,true),'','',`title="${dayName(d)}" aria-pressed="${s.day===d}" data-day="${d}"`)).join('')}</div>
    <select id="roomFilter" aria-label="${tr('Аудитория','Room')}">${roomOptions(s,s.filter,true)}</select>
  </div>
  ${!items.length?`<div class="empty">${icon('calendar')}<h2>${tr('На этот день занятий нет','No classes on this day')}</h2>
    ${button('addLesson',tr('Добавить занятие','Add class'),'add','btn')}</div>`:
    `<div class="records lessonRecords">
    <div class="line columns"><span>${tr('Время','Time')}</span><span>${tr('Аудитория','Room')}</span><span>${tr('Занятие','Class')}</span>
      <span>${tr('Подготовка с','Prepare from')}</span><span></span></div>
    ${items.map(l=>`<div class="line">
      <strong>${hm(l.start)}–${hm(l.end)}</strong>
      ${button('locate',esc(l.room),'map','link',`data-id="${esc(l.room)}" data-time="${l.start}"`)}
      <span>${esc(l.title)}</span>
      <span>${icon('fan')}${prepAt(l.start)}</span>
      ${rowActions('Lesson',l.id)}
    </div>`).join('')}</div>`}
  `
}

export function schedulePage(s) {
  const rooms=s.list==='rooms'
  const noRooms=!s.plan.rooms.length
  return `<div class="pageHead"><h1>${tr('Расписание','Timetable')}${help('timetable')}</h1><div class="tools">
    ${button('addRoom',tr('Аудитория','Room'),'add',noRooms||rooms?'primary':'btn')}
    ${noRooms?'':button('addLesson',tr('Занятие','Class'),'add',rooms?'btn':'primary')}
  </div></div>
  <section class="panel schedulePanel">
    <div class="rosterHeader">
      <div class="segment">
        ${button('showLessons',tr('Занятия','Classes'),'calendar','',`aria-pressed="${!rooms}"`)}
        ${button('showRooms',tr('Аудитории','Rooms'),'building','',`aria-pressed="${rooms}"`)}
      </div>
      <div class="backups">${button('backup',tr('Скачать копию','Export backup'),'export','link')}
        ${s.plan.live?'':`<input type="file" id="backupFile" accept=".json,application/json" hidden>${button('restore',tr('Восстановить','Restore'),'import','link')}`}${help('backup')}
      </div>
    </div>
    ${noRooms?`<div class="empty"><h2>${tr('Сначала добавьте аудиторию','Add a room to get started')}</h2></div>`:rooms?roomTable(s):lessonTable(s)}
  </section>
  <p class="footnote">${icon('info')}${tr('Расписание повторяется каждую неделю. Изменения сохраняются на этом компьютере.','The schedule repeats weekly. Changes are saved on this computer.')}</p>`
}

function field(title,name,value,attrs='') {
  return `<label>${title}<input name="${name}" value="${esc(value)}" required ${attrs}></label>`
}

function lessonForm(s, item, room) {
  const start=item?.start??Math.min(1380,Math.ceil((s.time+30)/15)*15)
  return `${field(tr('Название занятия','Class name'),'title',item?.title??'','maxlength="70" autofocus')}
    <div class="two">
      <label>${tr('Аудитория','Room')}<select name="room" required>${roomOptions(s,item?.room||room||s.filter||s.room)}</select></label>
      <label>${tr('День недели','Weekday')}<select name="day">${dayOptions(item?.day??s.day)}</select></label>
      ${field(tr('Начало','Start'),'start',hm(start),'type="time"')}
      ${field(tr('Окончание','End'),'end',hm(item?.end===1440?0:item?.end??start+45),'type="time"')}
    </div>
    <div class="formNote">${icon('fan')}<span id="prepNotice">${tr('Подготовка с ','Preparation starts at ')}${prepAt(start)}</span></div>
    <small>${tr('Время окончания 00:00 означает полночь в конце дня.','An end time of 00:00 means midnight at the end of this day.')}</small>`
}

function roomForm(s, item) {
  const fallback=s.plan.rooms.find(r=>r.id===s.room)
  return `${field(tr('Код аудитории / MQTT','Room ID / MQTT'), 'id', item?.id??'',
    'maxlength="16" pattern="[A-Za-z0-9][A-Za-z0-9_\\-]*" placeholder="B204" autofocus')}
    <small>${tr('Латинские буквы, цифры, дефис или подчёркивание.','Use Latin letters, numbers, hyphens or underscores.')}</small>
    <div class="two">
      ${field(tr('Корпус','Block'),'building',item?.building??fallback?.building??'A','maxlength="24"')}
      ${field(tr('Этаж','Floor'),'floor',item?.floor??fallback?.floor??1,'type="number" min="-9" max="150"')}
      ${field(tr('Кондиционер, кВт','AC, kW'),'acKw',item?.acKw??1.5,'type="number" min="0.01" max="100" step="0.001"')}
      ${field(tr('Свет, кВт','Lighting, kW'),'lightKw',item?.lightKw??0.1,'type="number" min="0" max="20" step="0.001"')}
    </div>
    ${s.plan.live?`<input name="temp" value="${item?.temp??18}" type="hidden">`:field(tr('Начальная температура, °C','Initial temperature, °C'),'temp',item?.temp??18,'type="number" min="5" max="40" step="0.1"')}
    <small>${tr('Мощность указывается по паспорту оборудования.','Use the rated power of each device.')}</small>`
}

export function dialogContent(s, op, id, room) {
  const lesson=op.endsWith('Lesson'), restore=op==='restore'
  const item=lesson?s.plan.lessons.find(l=>l.id===Number(id)):s.plan.rooms.find(r=>r.id===id)
  const remove=op.startsWith('delete')
  const title={
    addRoom: tr('Новая аудитория','New room'), editRoom: tr('Изменить аудиторию','Edit room'),
    addLesson: tr('Новое занятие','New class'), editLesson: tr('Изменить занятие','Edit class'),
    deleteLesson: tr('Удалить занятие?','Delete this class?'), deleteRoom: tr('Удалить аудиторию?','Delete this room?'),
    restore: tr('Восстановить расписание?','Restore schedule?')
  }[op]
  let content
  if(restore){
    content=tr('Из файла будут восстановлены аудитории, занятия и сохранённые правила.','This restores rooms, classes and any saved rules from the backup.')
  }else if (remove) {
    content=lesson?`${esc(item.title)} · ${esc(item.room)} · ${dayName(item.day)} · ${hm(item.start)}–${hm(item.end)}`:
      `${esc(item.id)} · ${esc(loc(item))}`
  }else{
    content=lesson?lessonForm(s,item,room):roomForm(s,item)
  }
  return `<form id="editForm" data-op="${op}" data-id="${esc(id)}" data-revision="${s.plan.revision}">
    <div class="dialogTitle"><h2 id="dialogTitle">${title}</h2>${iconButton('close',tr('Закрыть','Close'),'close')}</div>
    <div class="fields">${content}</div>
    ${s.plan.live?`<p class="warning">${tr('Сохранение изменит команды подключённым устройствам.','Saving affects commands to connected devices.')}</p>`:''}
    <div id="formError" role="alert" hidden></div>
    <div class="dialogActions">${button('close',tr('Отмена','Cancel'))}
      <button type="submit" class="${remove||restore?'danger':'primary'}">${remove?tr('Удалить','Delete'):restore?tr('Восстановить','Restore'):tr('Сохранить','Save')}</button>
    </div>
  </form>`
}

export function formItem(form,backup) {
  const {op,id}=form.dataset
  if(op==='restore') return backup
  const lesson=op.endsWith('Lesson')
  if(op.startsWith('delete')) return {id:lesson?Number(id):id}
  const data=Object.fromEntries(new FormData(form))
  if(lesson) {
    return {...data,id:Number(id),day:Number(data.day),start:minute(data.start),end:minute(data.end)||1440}
  }
  return {...data,id:data.id.trim(),original:id,floor:Number(data.floor),acKw:Number(data.acKw),
    lightKw:Number(data.lightKw),temp:Number(data.temp)}
}
