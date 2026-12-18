// First-run tour and the "?" explanations. Both answer two questions for a new viewer:
// what does this part do, and which campus problem does it solve?
import {tr,esc,icon} from './ui.js'

const topics=()=>({
  overview:[tr('Что такое Sunshift','What Sunshift does'),
    tr('Sunshift включает кондиционер и свет в аудиториях по расписанию, движению и погоде и следит, чтобы кондиционер действительно менял температуру. Здесь показана симуляция шести комнат.','Sunshift runs classroom AC and lights from the timetable, motion and the weather, and checks that the AC actually changes the temperature. This screen is a simulation of six rooms.'),
    tr('Пустые аудитории часто стоят освещёнными и с работающим кондиционером, а занятые бывают холодными к началу пары.','Empty rooms are often left lit and air-conditioned, while booked rooms are still cold when class starts.')],
  summary:[tr('Кампус в эту минуту','Campus right now'),
    tr('Солнечная генерация, общая нагрузка, покупка из сети и число идущих занятий. Значения пересчитываются каждую минуту симуляции.','Solar generation, total load, grid import and classes in session. Values update every simulated minute.'),
    tr('Без этих цифр трудно заметить потери: видно, сколько энергии берётся из сети, когда солнца не хватает.','Waste is invisible without numbers. This shows how much power is bought from the grid when solar falls short.')],
  map:[tr('Карта аудиторий','Room map'),
    tr('Цвет показывает режим: занятие, подготовка, свободно или вручную. В карточке — температура, мощность, кондиционер и свет. Нажмите на комнату, чтобы увидеть подробности.','Colour shows the mode: in class, preparing, free or manual. Each card shows temperature, power, AC and lights. Click a room for details.'),
    tr('Видно сразу, где тратится энергия и почему — без обхода корпуса.','You see where energy goes, and why, without walking the building.')],
  windows:[tr('Открытое окно','Open windows'),
    tr(`Датчиков на окнах нет. Если кондиционер работает, а температура за 30 минут почти не меняется, Sunshift останавливает его и пишет причину. Снова включить можно только кнопкой. Окна на карте — сценарий для демонстрации.`,
       `Rooms have no window sensors. If the AC runs but the temperature barely moves for 30 minutes, Sunshift stops it and shows why. Only a button press turns it back on. The windows on the map are a demo scenario.`),
    tr('Кондиционер при открытом окне греет или охлаждает улицу. Так же ловится и слабый, неисправный кондиционер.','AC with an open window heats or cools the outdoors. The same check also catches a weak or failing AC.')],
  room:[tr('Карточка аудитории','Room card'),
    tr('Показания, состояние кондиционера, света и движения, ближайшее занятие и объяснение каждого решения простыми словами.','Readings, AC, lights and motion, the next class, and a plain-language reason for every decision.'),
    tr('Автоматику, которую не понимают, отключают. Здесь всегда видно, почему комната ведёт себя именно так.','People switch off automation they do not understand. Here the reason is always visible.')],
  actions:[tr('Ручное управление','Try it by hand'),
    tr('«Движение» имитирует человека в комнате. «Включить» запускает кондиционер вне расписания с таймером: после 10 минут без движения он выключится.','Motion simulates a person in the room. AC on starts the AC outside the timetable; it stops after 10 minutes without motion.'),
    tr('Студентам нужна комфортная аудитория и вне пар, но комната не должна работать весь вечер пустой.','Students still need a comfortable room outside class, but it should not run empty all evening.')],
  time:[tr('Часы симуляции','Simulation clock'),
    tr('Запуск и пауза, шаги +1, +10 и +30 минут, ввод времени и сброс. Сброс очищает демо-заявки, расписание остаётся.','Play and pause, +1, +10 and +30 minute steps, type a time, or reset. Reset clears demo tickets and keeps the timetable.'),
    tr('Целый учебный день решений можно посмотреть за пару минут, без оборудования.','You can watch a full teaching day of decisions in a few minutes, with no hardware.')],
  weather:[tr('Погода на улице','Outdoor weather'),
    tr('Ниже 20 °C — обогрев, от 28 °C — охлаждение, между ними автозапуск на паузе. Нажмите, чтобы выбрать сценарий. «Солнечно» и «Облачно» меняют выработку с 09:15.','Below 20 °C the AC heats, from 28 °C it cools, and in between automatic AC pauses. Click to pick a scenario. Sunny and Cloudy change solar output from 09:15.'),
    tr('Греть или охлаждать, когда на улице уже комфортно, — прямые потери. При избытке солнца подготовка идёт на один градус сильнее.','Heating or cooling when outside is already comfortable is pure waste. With spare solar, preparation goes one degree further.')],
  timetable:[tr('Расписание','Timetable'),
    tr('Недельное расписание по аудиториям. Добавляйте, переносите и удаляйте занятия и комнаты. Пересекающиеся занятия не сохранятся.','Weekly classes per room. Add, move or delete classes and rooms. Overlapping classes are rejected.'),
    tr('Расписание — главный сигнал: кондиционер стартует за 30 минут до пары и выключается после неё.','The timetable is the main signal: AC starts 30 minutes before class and stops when it ends.')],
  backup:[tr('Резервная копия','Backup'),
    tr('Сохраняет аудитории, занятия и правила в файл JSON и восстанавливает их после проверки.','Saves rooms, classes and rules to a JSON file and restores them after validation.'),
    tr('Расписание можно перенести на другой компьютер без облака и без доступа к базе.','Move a timetable to another computer without a cloud service or database access.')],
  energy:[tr('Энергия','Energy'),
    tr('Сравнение целых суток с Sunshift и без него на одном и том же расписании и погоде. Все значения — оценки простой модели.','Compares a full day with and without Sunshift for the same timetable and weather. All values are estimates from a simple model.'),
    tr('Показывает и выгоду для среды, и выгоду для студентов, а не только «сэкономили киловатты».','Shows the environmental and the student benefit, not just kilowatts saved.')],
  chart:[tr('Мощность за сутки','Daily power'),
    tr('Жёлтая область — солнце. Зелёная линия — нагрузка с Sunshift. Пунктир — тот же день без системы: «забытый кондиционер» или «аккуратный таймер», смотря что выбрано в сравнении.','Yellow area: solar. Green line: load with Sunshift. Dashed line: the same day without Sunshift, either "Forgotten AC" or "Careful timer", whichever is selected below.'),
    tr('Видно, как Sunshift сдвигает подготовку на часы с солнцем и убирает работу пустых комнат.','Shows how Sunshift moves preparation into sunny hours and removes empty-room running.')],
  compare:[tr('Сравнение за сутки','Full-day comparison'),
    tr('Импорт из сети и общий расход — выгода для среды. Минуты занятий в слишком холодных или жарких комнатах — выгода для студентов. «Забытый кондиционер» — как обычно бывает: включили на паре и забыли до вечера, иногда до утра. «Аккуратный таймер» — лучший случай без системы.','Grid import and total electricity are the environmental benefit. Class minutes in rooms that are too cold or too hot are the student benefit. "Forgotten AC" is what usually happens: switched on in class and left until the evening, sometimes overnight. "Careful timer" is the best case without Sunshift.'),
    tr('Подготовка заранее может немного увеличить общий расход, зато студенты не сидят в холоде. Мы показываем этот компромисс открыто.','Preparing early can raise total use slightly, but students stop sitting in the cold. We show that trade-off openly.')],
  maintenance:[tr('Техобслуживание','Maintenance'),
    tr('Заявки создаются сами: если кондиционер остановлен из-за того, что температура не менялась, если мощность выше лимита или если ночью есть потребление.','Tickets open automatically when the AC was stopped because the temperature did not change, when power exceeds the limit, or when anything draws power at night.'),
    tr('Сломанный кондиционер может неделями тратить энергию незаметно. Техник получает точную заявку с данными.','A failing AC can waste energy unnoticed for weeks. The technician gets a precise ticket with evidence.')],
  rules:[tr('Пороги и правила','Thresholds'),
    tr('Пороги обогрева и охлаждения, период и минимальное изменение температуры для остановки, лимит мощности и ночные часы. Сохраняются в базе и в резервной копии.','Heating and cooling thresholds, the period and minimum temperature change before the AC stops, the power limit and night hours. Saved in the database and in backups.'),
    tr('У каждого корпуса свои условия. Правила меняются без правки кода.','Each building differs. Rules change without touching code.')],
  sensors:[tr('Проверка датчиков','Test sensors'),
    tr('Открывает окна, имитирует слабый кондиционер или дополнительную нагрузку в выбранной аудитории.','Opens windows, simulates a weak AC or adds an extra load in the selected room.'),
    tr('Позволяет показать заявки и защиту без настоящей поломки.','Lets you demonstrate tickets and safeguards without a real fault.')],
})

export function help(key){
  const [title]=topics()[key]
  return `<button type="button" class="helpBtn" data-help="${key}" aria-label="${esc(tr('Что это: ','What is this: ')+title)}" aria-haspopup="dialog" aria-expanded="false">?</button>`
}

const pop=document.createElement('div')
pop.id='helpPop'
pop.setAttribute('popover','manual')
pop.setAttribute('role','dialog')
pop.setAttribute('aria-labelledby','helpTitle')
document.body.append(pop)
let anchor=null

function place(box,target){
  const r=target.getBoundingClientRect()
  const w=box.offsetWidth, h=box.offsetHeight
  const left=Math.min(Math.max(8,r.left+r.width/2-w/2),innerWidth-w-8)
  const top=r.bottom+h+12<innerHeight?r.bottom+8:Math.max(8,r.top-h-8)
  box.style.left=left+'px'
  box.style.top=top+'px'
}

function closeHelp(focus=false){
  if(!anchor)return
  pop.hidePopover?.()
  anchor.setAttribute('aria-expanded','false')
  if(focus&&anchor.isConnected)anchor.focus()
  anchor=null
}

function openHelp(button){
  const [title,what,why]=topics()[button.dataset.help]
  pop.innerHTML=`<h3 id="helpTitle">${esc(title)}</h3>
    <p><b>${tr('Что делает','What it does')}</b>${esc(what)}</p>
    <p><b>${tr('Какую проблему решает','Problem it solves')}</b>${esc(why)}</p>
    <button type="button" class="link" data-help-close>${tr('Понятно','Got it')}</button>`
  pop.showPopover?.()
  anchor=button
  button.setAttribute('aria-expanded','true')
  place(pop,button)
  pop.querySelector('[data-help-close]').focus()
}

document.addEventListener('click',e=>{
  const button=e.target.closest('[data-help]')
  if(button){
    e.preventDefault()
    e.stopPropagation()
    const same=anchor===button
    closeHelp()
    if(!same)openHelp(button)
    return
  }
  if(e.target.closest('[data-help-close]'))return closeHelp(true)
  if(anchor&&!pop.contains(e.target))closeHelp()
},true)
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&anchor){e.stopPropagation();e.preventDefault();closeHelp(true)}
},true)
addEventListener('resize',()=>closeHelp())
// Screens redraw while the clock runs. A popover whose button disappeared is closed.
setInterval(()=>{if(anchor&&!anchor.isConnected)closeHelp()},400)

// The tour points at parts of the map page. Missing parts (for example in hardware mode) are skipped.
const steps=()=>[
  [null,tr('Добро пожаловать в Sunshift','Welcome to Sunshift'),
    tr('Sunshift сокращает потери электроэнергии в аудиториях и сохраняет их комфортными для студентов. Это симуляция шести комнат: пятница, 09:15. Тур займёт минуту.','Sunshift cuts electricity waste in classrooms while keeping them comfortable for students. This is a simulation of six rooms on Friday at 09:15. The tour takes about a minute.')],
  ['.summary',...topics().summary.slice(0,2)],
  ['.floor',topics().map[0],tr('Цвет — режим комнаты. Зелёный — занятие, жёлтый — подготовка за 30 минут до пары, серый — свободно, фиолетовый — включено вручную.','Colour is the room mode. Green: in class. Yellow: preparing 30 minutes before class. Grey: free. Purple: switched on by hand.')],
  ['.panePair,.windowBtns',topics().windows[0],tr('Датчиков окон нет. Откройте окно как сценарий: сначала Sunshift напишет «ждём подтверждения», а если за 30 минут работы кондиционера температура почти не изменится — остановит его. Перезапуск — только кнопкой.','There are no window sensors. Open a window as a scenario: Sunshift first shows "waiting for confirmation", and if the temperature barely moves over 30 minutes of AC running, it stops the AC. Only a button press restarts it.')],
  ['.detail',topics().room[0],tr('Здесь объяснено каждое решение: почему работает кондиционер, когда следующее занятие и что будет дальше.','Every decision is explained here: why the AC runs, when the next class starts, and what happens next.')],
  ['.transport',topics().time[0],tr('Запустите время или прыгайте на +10 минут, чтобы увидеть, как меняются режимы. Это симуляция: оборудование не нужно.','Play the clock or jump +10 minutes to watch the modes change. It is a simulation, so no hardware is needed.')],
  ['.weatherTools',topics().weather[0],topics().weather[1]],
  ['nav',tr('Четыре раздела','Four sections'),tr('Карта — что происходит сейчас. Расписание — откуда система знает о парах. Энергия — сравнение с базовым сценарием. Заявки — поломки и перерасход.','Room map: what happens now. Timetable: how Sunshift knows about classes. Energy: comparison with the baseline. Maintenance: faults and overuse.')],
  ['.helpBtn',tr('Значки «?»','The ? buttons'),tr('Рядом с каждым разделом есть «?»: что он делает и какую проблему решает. Тур можно пройти снова кнопкой «Тур» вверху.','Every section has a ? button that explains what it does and which problem it solves. Replay this tour with the Tour button at the top.')],
  [null,tr('Попробуйте сами','Try it yourself'),tr('В A105 окно уже открыто, а в 09:15 кондиционер начинает готовить аудиторию. Нажмите «Пуск»: температура почти не растёт, Sunshift пишет «ждём подтверждения» и в 09:45 останавливает кондиционер. Потом откройте «Энергия», чтобы сравнить сутки с Sunshift и без него.','In A105 a window is already open, and at 09:15 its AC starts preparing the room. Press Play: the temperature barely rises, Sunshift shows "waiting for confirmation" and stops the AC at 09:45. Then open Energy to compare the day with and without Sunshift.')],
]

const tour=document.createElement('div')
tour.id='tour'
tour.hidden=true
tour.innerHTML='<div class="tourSpot"></div><section class="tourCard" role="dialog" aria-labelledby="tourTitle" aria-describedby="tourText"></section>'
document.body.append(tour)
let index=0, ticker

const visible=element=>element&&element.getClientRects().length>0
const target=selector=>selector?Array.from(document.querySelectorAll(selector)).find(visible):null

function frame(){
  const spot=tour.querySelector('.tourSpot'), card=tour.querySelector('.tourCard')
  const element=target(steps()[index][0])
  if(!element){
    spot.hidden=true
    card.classList.add('centered')
    card.style.left=card.style.top=''
    return
  }
  const r=element.getBoundingClientRect()
  spot.hidden=false
  Object.assign(spot.style,{left:r.left-6+'px',top:r.top-6+'px',width:r.width+12+'px',height:r.height+12+'px'})
  card.classList.remove('centered')
  if(innerWidth<600){card.style.left=card.style.top='';card.classList.add('docked');return}
  card.classList.remove('docked')
  const w=card.offsetWidth, h=card.offsetHeight
  const below=r.bottom+h+24<innerHeight, above=r.top-h-24>0
  const top=below?r.bottom+14:above?r.top-h-14:Math.max(12,innerHeight-h-12)
  card.style.left=Math.min(Math.max(12,r.left+r.width/2-w/2),innerWidth-w-12)+'px'
  card.style.top=top+'px'
}

function show(next){
  const list=steps()
  // Skip steps whose element is not on this screen.
  while(next>0&&next<list.length-1&&list[next][0]&&!target(list[next][0]))next+=next>index?1:-1
  index=next
  const [selector,title,text]=list[index]
  const last=index===list.length-1
  tour.querySelector('.tourCard').innerHTML=`<small>${index+1} / ${list.length}</small>
    <h3 id="tourTitle">${esc(title)}</h3><p id="tourText">${esc(text)}</p>
    <div class="tourActions">
      <button type="button" class="link" data-tour="skip">${last?'':tr('Пропустить тур','Skip tour')}</button>
      <span>${index?`<button type="button" class="btn" data-tour="back">${tr('Назад','Back')}</button>`:''}
      <button type="button" class="primary" data-tour="next">${last?tr('Начать','Start exploring'):tr('Далее','Next')}${last?'':icon('arrow')}</button></span>
    </div>`
  target(selector)?.scrollIntoView({block:'center',behavior:'instant'})
  frame()
  tour.querySelector('[data-tour=next]').focus({preventScroll:true})
}

export function startTour(){
  closeHelp()
  if(location.hash&&location.hash!=='#map')location.hash='map'
  tour.hidden=false
  document.body.classList.add('touring')
  clearInterval(ticker)
  ticker=setInterval(frame,250)
  // The map may still be drawing after a page switch.
  setTimeout(()=>show(0),location.hash==='#map'||!location.hash?0:300)
}

function endTour(){
  tour.hidden=true
  document.body.classList.remove('touring')
  clearInterval(ticker)
  localStorage.setItem('sunshift.tour','done')
  document.querySelector('[data-action=tour]')?.focus()
}

let offered=false
export function offerTour(){
  // Once per page view. Automated browsers (QA) start the tour on request only.
  if(offered)return
  offered=true
  if(localStorage.getItem('sunshift.tour')!=='done'&&!navigator.webdriver)startTour()
}

tour.addEventListener('click',e=>{
  const action=e.target.closest('[data-tour]')?.dataset.tour
  if(action==='next')index===steps().length-1?endTour():show(index+1)
  if(action==='back')show(index-1)
  if(action==='skip')endTour()
})
document.addEventListener('keydown',e=>{
  if(tour.hidden)return
  if(e.key==='Escape')endTour()
  if(e.key==='ArrowRight')tour.querySelector('[data-tour=next]').click()
  if(e.key==='ArrowLeft'&&index)show(index-1)
})
addEventListener('resize',()=>{if(!tour.hidden)frame()})
