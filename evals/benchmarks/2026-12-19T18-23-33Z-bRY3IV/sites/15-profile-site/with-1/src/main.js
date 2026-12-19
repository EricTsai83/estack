import { createIcons, ArrowUpRight, ArrowDown, ArrowUp, MapPin, Moon, Sun, LayoutGrid, List } from 'lucide'

createIcons({
  icons: { ArrowUpRight, ArrowDown, ArrowUp, MapPin, Moon, Sun, LayoutGrid, List },
  attrs: { 'aria-hidden': 'true' },
})

const clock = document.querySelector('time')
const taipei = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Taipei',
  timeStyle: 'medium',
})

function updateClock() {
  clock.textContent = taipei.format(new Date())
}

updateClock()
setInterval(updateClock, 1000)

const theme = document.querySelector('.theme')
const toggle = theme.querySelector('button')
function setTheme(dark) {
  document.documentElement.classList.toggle('dark', dark)
  toggle.setAttribute('aria-pressed', String(dark))
}

setTheme(matchMedia('(prefers-color-scheme: dark)').matches)
toggle.addEventListener('click', () => setTheme(!document.documentElement.classList.contains('dark')))
theme.hidden = false

const views = document.querySelector('.view')
const projects = document.querySelector('.projects')
const buttons = views.querySelectorAll('button')
for (const button of buttons) {
  button.addEventListener('click', () => {
    projects.dataset.layout = button.dataset.layout
    for (const option of buttons) {
      option.setAttribute('aria-pressed', String(option === button))
    }
  })
}
views.hidden = false
