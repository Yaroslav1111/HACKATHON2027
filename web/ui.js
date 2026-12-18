const requestedLanguage = new URLSearchParams(location.search).get('lang')
export let lang = (requestedLanguage || localStorage.getItem('sunshift.language')) === 'ru' ? 'ru' : 'en'
export const tr = (ru, en) => lang === 'ru' ? ru : en
export function switchLanguage() {
  lang = tr('en', 'ru')
  localStorage.setItem('sunshift.language', lang)
  const url = new URL(location.href)
  url.searchParams.delete('lang')
  history.replaceState(null, '', url)
}
export const $ = id => document.getElementById(id)
export const esc = text => String(text ?? '').replace(/[&<>"']/g,
  ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]))
export const hm = m => [Math.floor(m / 60), m % 60].map(n => String(n).padStart(2,'0')).join(':')
export const minute = str => Number(str.slice(0,2))*60 + Number(str.slice(3,5))
export const num = (n, digits=1) => n == null ? '—' : n.toFixed(digits).replace('.',tr(',', '.'))
export const dayName = (n, short=false) => (short
  ? tr('Пн Вт Ср Чт Пт Сб Вс','Mon Tue Wed Thu Fri Sat Sun')
  : tr('Понедельник Вторник Среда Четверг Пятница Суббота Воскресенье','Monday Tuesday Wednesday Thursday Friday Saturday Sunday')
).split(' ')[n-1]
export const status = mode => ({
  class:tr('Занятие','In class'), prep:tr('Подготовка','Preparing'), idle:tr('Свободно','Free'),
  manual:tr('Вручную','Manual'), offline:tr('Нет связи','Offline')
})[mode]
export const unit = () => tr('кВт','kW')
export const kwh = () => tr('кВт·ч','kWh')
export const onOff = value => value == null ? tr('Нет данных','Unknown') : value ? tr('Вкл','On') : tr('Выкл','Off')
export const loc = room => tr('Корпус ', 'Block ') + room.building + ' · ' + tr('Этаж ', 'Floor ') + room.floor
export const mode = r => !r.online ? 'offline' : r.mode
export const prepAt = start => (start < 30 ? tr('Накануне ', 'Previous day ') : '') + hm((start + 1410) % 1440)
export const pill = name => `<span class="pill ${name}"><i></i>${status(name)}</span>`
export const options = (values, selected) => values.map(([v,label])=>
  `<option value="${esc(v)}" ${v === selected ? 'selected':''}>${esc(label)}</option>`).join('')
export const days = [1,2,3,4,5,6,7]
export const dayOptions = day => options(days.map(d=>[d,dayName(d)]),day)
export const button = (action, label, iconName, style='btn', attrs='') =>
  `<button type="button" class="${style}" data-action="${action}" ${attrs}>${iconName?icon(iconName):''}${label}</button>`
export const iconButton = (action, label, iconName, attrs='') =>
  button(action,'',iconName,'iconBtn',`title="${esc(label)}" aria-label="${esc(label)}" ${attrs}`)

const shapes = {
  drop:'<path d="M12 2C10 6 5 10 5 15a7 7 0 0 0 14 0c0-5-5-9-7-13Z"/><path d="M9 15q0 2 2 3"/>',
  window:'<rect x="4" y="3" width="16" height="17" rx="1"/><path d="M12 3v17M4 11h16M2 21h20"/>',
  openWindow:'<path d="M4 4h16v16H4zM12 4v16M12 4l6-2v20l-6-2M2 21h8M4 12h8"/>',
  wrench:'<path d="M14 6a5.4 5.4 0 0 0-1 5L3 19a1.8 1.8 0 0 0 2.5 2.5l9-9A5.5 5.5 0 0 0 21 6l-4 3-2-2 3-4a5 5 0 0 0-4 3Z"/>',
  moon:'<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z"/>',
  bell:'<path d="M5 9a7 7 0 0 1 14 0c0 6 2 6 2 8H3c0-2 2-2 2-8m4 11q3 4 6 0"/>',
  rules:'<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.3"/><circle cx="15" cy="17" r="2.3"/>',
  snow:'<path d="M12 2v20m-3-18 3 3 3-3m-6 16 3-3 3 3M3 7l18 10M3 17 21 7M7 5v4L3 10m14-5v4l4 1M7 19v-4l-4-1m14 5v-4l4-1"/>',
  heat:'<path d="M5 20c-6-8 6-8 0-16m7 16c-6-8 6-8 0-16m7 16c-6-8 6-8 0-16"/>',
  warning:'<path d="M10.2 4 2 18q-1 2 1.5 2h17q2.5 0 1.5-2L13.8 4q-1.8-3-3.6 0ZM12 9v4m0 3v.1"/>',
  map:'<path d="M3 3h18v18H3zM3 13h5m3 0h10M13 3v6m0 4v3m0 3v2"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M7 14h2m3 0h1m3 0h1M7 17h2m3 0h1"/>',
  chart:'<path d="M3 3v17a1 1 0 0 0 1 1h17M7 16v-4m5 4V6m5 10V9"/>',
  sun:'<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  cloud:'<path d="M6 19a5 5 0 0 1-.5-10 7 7 0 0 1 13.3 2A4 4 0 0 1 18 19z"/>',
  bolt:'<path d="M13.7 2 4 13h7l-.7 9L20 10h-7z"/>',
  grid:'<path d="m7 22 5-20 5 20M5 8h14M3 13h18M8 18h8M6 8v2m12-2v2M4 13v2m16-2v2"/>',
  people:'<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-2c0-5 14-5 14 0v2M16 5a3.5 3.5 0 0 1 0 6m2 4q4 .5 4 4v1"/>',
  building:'<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M8 7h1m6 0h1m-8 4h1m6 0h1M10 21v-5h4v5"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  left:'<path d="m15 6-6 6 6 6"/>',
  right:'<path d="m9 6 6 6-6 6"/>',
  arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  close:'<path d="M6 6l12 12M18 6 6 18"/>',
  edit:'<path d="M15.5 5.5 18 3a2 2 0 0 1 3 3l-2.5 2.5M15.5 5.5 4 17l-1 4 4-1L18.5 8.5z"/>',
  add:'<path d="M12 5v14M5 12h14"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3m-10 0 1 14q0 1 1 1h10q1 0 1-1l1-14M10 10v7m4-7v7"/>',
  temp:'<path d="M9 13V5a3 3 0 0 1 6 0v8a5 5 0 1 1-6 0M12 8v9"/><circle cx="12" cy="17" r="1.5"/>',
  fan:'<circle cx="12" cy="12" r="2.25"/><path d="M10.5 10.2C6 1 18 0 16 5c-.6 1.7-2.3 2.6-2.7 5.1M13.8 10.5C23 6 24 18 19 16c-1.7-.6-2.6-2.3-5.1-2.7M13.5 13.8C18 23 6 24 8 19c.6-1.7 2.3-2.6 2.7-5.1M10.2 13.5C1 18 0 6 5 8c1.7.6 2.6 2.3 5.1 2.7"/>',
  light:'<path d="M8 15c0-2-3-3.5-3-7a7 7 0 1 1 14 0c0 3.5-3 5-3 7zM9 18h6m-5 3h4"/>',
  motion:'<circle cx="13" cy="4" r="1.7"/><path d="m5 13 2-4 5-2 2 5 5 1M12 8l-2 7 5 2v5M9 17l-4 4M18 4q3 2 3 6"/>',
  play:'<path d="M7 4v16l13-8Z" fill="currentColor"/>',
  pause:'<path d="M8 5v14m8-14v14" stroke-width="4"/>',
  reset:'<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.4c-.7.3-1 .8-1 1.5v.6M12 16.8v.2"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.4"/>',
  export:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  import:'<path d="M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5"/>',
  globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  power:'<path d="M12 2v10m-5-7a9 9 0 1 0 10 0"/>',
  signal:'<path d="M2 9q10-9 20 0M5 13q7-7 14 0m-11 4q4-4 8 0m-4 3h.1"/>',
}
export function icon(name) {
  return `<svg class="icon icon-${name}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${shapes[name]}</svg>`
}
