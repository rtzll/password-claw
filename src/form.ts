// A perfectly ordinary sign-up form, apart from the keyboard. Letters you win land in the password tray.
import type { Actor, Stage } from './show.ts'
import type { Toy } from './sim.ts'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const SYMBOL = /[^A-Z0-9]/

interface Hooks {
  giveBack: (t: Toy) => void
  bow: (cast: Actor[], stage: Stage, end: () => void) => void
  win: (end: () => void) => void
  save: () => void
  focus: () => void
  picture: (t: Toy) => HTMLCanvasElement
  still: boolean
  buzz?: () => void
  signal?: AbortSignal
}
export function createForm({ giveBack, bow, win, save, focus, picture, still, buzz = () => {}, signal }: Hooks) {
  const field = $<HTMLInputElement>('password'),
    email = $<HTMLInputElement>('email'),
    hint = $('hint'),
    show = $('show'),
    back = $<HTMLButtonElement>('back'),
    submit = $<HTMLButtonElement>('submit')
  let won: Toy[] = [],
    first: string | null = null,
    visible = false,
    reveal: ReturnType<typeof setTimeout> | 0 = 0,
    done = false,
    showing = false
  const text = () => won.map((t) => t.ch).join('')
  let help = ''
  const say = (m: string) => (hint.textContent = m || help)
  const tray = $('tray'),
    form = $<HTMLFormElement>('form'),
    pieces = new Map<Toy, HTMLElement>()
  // The tray holds the real letters. Hidden ones are a plain dot, except the newest for a moment.
  function arrange() {
    for (const [t, el] of pieces)
      if (!won.includes(t)) {
        pieces.delete(t)
        if (still) {
          el.remove()
          continue
        }
        el.animate([{}, { transform: 'translateY(-34px)', opacity: 0 }], {
          duration: 150,
          easing: 'cubic-bezier(.23,1,.32,1)',
          fill: 'forwards',
        }).onfinish = () => el.remove()
      }
    tray.style.setProperty('--n', String(Math.max(8, won.length)))
    won.forEach((t, i) => {
      let el = pieces.get(t)
      if (!el) {
        el = document.createElement('span')
        el.append(picture(t), document.createElement('b'))
        el.style.setProperty('--i', String(i))
        // Never set straight: a small lean that belongs to the letter.
        const lean = ((t.ch.charCodeAt(0) * 37 + i * 53) % 7) - 3
        el.style.rotate = lean + 'deg'
        tray.append(el)
        pieces.set(t, el)
        if (!still)
          el.animate(
            [
              { transform: `translateY(-52px) rotate(${lean * 5}deg)`, easing: 'cubic-bezier(.5,0,.9,.6)' },
              { transform: 'none', offset: 0.5, easing: 'ease-out' },
              { transform: `translateY(-5px) rotate(${-lean}deg)`, offset: 0.72, easing: 'ease-in' },
              { transform: 'none' },
            ],
            { duration: 420 },
          )
      }
      el.style.setProperty('--i', String(i))
      el.classList.toggle('covered', !visible && !(i === won.length - 1 && !!reveal))
    })
  }
  // Lift the letters off the page, exactly where they lie, so they can leave it.
  function callUp(): Stage & { letters: Actor[] } {
    const stage = $('stage'),
      zoom = form.getBoundingClientRect().width / form.offsetWidth,
      letters = won.map((toy): Actor => {
        const el = pieces.get(toy)!,
          r = el.getBoundingClientRect(),
          size = el.offsetWidth * zoom,
          face = el.querySelector('canvas')!,
          lean = (parseFloat(el.style.rotate) * Math.PI) / 180
        const c = { toy, el: face, x: r.left + r.width / 2, y: r.top + r.height / 2, size, lean }
        face.style.width = face.style.height = size + 'px'
        face.style.transform = `translate(${c.x - size / 2}px, ${c.y - size / 2}px) rotate(${lean}rad)`
        stage.append(face)
        el.remove()
        pieces.delete(toy)
        return c
      })
    return {
      letters,
      zoom,
      rail: form.getBoundingClientRect().top + 2 * zoom,
      turn: document.documentElement.dataset.board === 'wide',
    }
  }
  // The board hangs on chains, so a refusal sets it swinging.
  let swing: Animation | undefined
  function jolt() {
    if (still) return
    swing?.cancel()
    const hung = document.documentElement.dataset.board === 'wide'
    swing = form.animate(
      hung
        ? [0, 1.5, -1.1, 0.7, -0.4, 0.18, 0].map((d) => ({ rotate: d + 'deg' }))
        : [0, -5, 4, -2, 0].map((d) => ({ translate: d + 'px 0' })),
      { duration: hung ? 1500 : 340, easing: 'ease-in-out' },
    )
  }
  function draw() {
    const v = text()
    field.value = visible ? v : [...v].map((c, i) => (i === v.length - 1 && reveal ? c : '•')).join('')
    const ok = { length: v.length >= 8, number: /\d/.test(v), symbol: SYMBOL.test(v) }
    for (const li of document.querySelectorAll<HTMLElement>('#rules li'))
      li.classList.toggle('ok', ok[li.dataset.rule as keyof typeof ok])
    back.disabled = !won.length || done
    submit.disabled = showing || (first ? !v.length : !Object.values(ok).every(Boolean))
    arrange()
  }
  const names: Record<string, string> = {
    '!': 'an exclamation mark',
    '?': 'a question mark',
    '&': 'an ampersand',
    '@': 'an at sign',
    '#': 'a hash',
    $: 'a dollar sign',
    '*': 'an asterisk',
    '+': 'a plus',
  }
  const called = (c: string) => names[c] || (/[AEFHILMNORSX8]/.test(c) ? 'an ' : 'a ') + c
  // Returns which letter of the password this is, and whether it can still match.
  function add(toy: Toy): [index: number, right: boolean] {
    if (done) return [0, true]
    won.push(toy)
    clearTimeout(reveal)
    reveal = setTimeout(() => {
      reveal = 0
      draw()
    }, 1400)
    const v = text()
    if (first && !first.startsWith(v)) say('You won ' + called(toy.ch) + '. That’s not the next one.')
    else if (first && v === first) say('Passwords match.')
    else say('You won ' + called(toy.ch) + '.')
    draw()
    return [won.length - 1, !first || first.startsWith(v)]
  }
  function lost(took: number, misses: number) {
    if (done) return
    say(
      took
        ? 'It slipped. Try again.'
        : misses > 2
          ? 'Nothing. The grip firms up after each miss.'
          : 'Nothing. Try again.',
    )
  }
  function remove() {
    const t = won.pop()
    if (t) giveBack(t)
    clearTimeout(reveal)
    reveal = 0
    say('')
    draw()
  }
  // What was typed shows for a moment, then falls off the board.
  function shed(ch: string) {
    if (still) return
    const el = document.createElement('i'),
      n = won.length + tray.querySelectorAll('i').length,
      side = n % 2 ? 1 : -1
    el.className = 'typed'
    el.textContent = ch
    el.style.left = 8 + won.length * 37 + (n - won.length) * 15 + 'px'
    form.classList.add('typing')
    tray.append(el)
    el.animate(
      [
        { transform: 'none' },
        { transform: 'none', offset: 0.22, easing: 'cubic-bezier(.3,0,.7,.4)' },
        {
          transform: `translate(${side * 5}px, 9px) rotate(${side * 38}deg)`,
          offset: 0.42,
          easing: 'cubic-bezier(.4,0,1,.7)',
        },
        { transform: `translate(${side * 34}px, 460px) rotate(${side * 290}deg)` },
      ],
      { duration: 1150, fill: 'forwards' },
    ).onfinish = () => {
      el.remove()
      form.classList.toggle('typing', !!tray.querySelector('.typed'))
    }
  }
  function refuse(ch?: string) {
    if (ch && !done && !showing) shed(ch)
    say('For your security, please use the claw.')
    buzz()
    jolt()
  }
  const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void) =>
    el.addEventListener(type, fn, { signal })
  on(field, 'keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'Backspace') {
      e.preventDefault()
      remove()
    } else if (e.key.length === 1 && e.key !== ' ') {
      e.preventDefault()
      refuse(e.key)
    }
  })
  on(field, 'paste', (e) => {
    e.preventDefault()
    refuse()
  })
  // After a mouse click the keyboard goes back to the claw. Someone tabbing keeps their place.
  const hand = (e: MouseEvent) => {
    if (e.detail) focus()
  }
  on(back, 'click', (e) => {
    remove()
    hand(e)
  })
  on(show, 'click', (e) => {
    visible = !visible
    show.textContent = visible ? 'Hide' : 'Show'
    show.setAttribute('aria-pressed', String(visible))
    draw()
    hand(e)
  })
  on(form, 'submit', (e) => {
    e.preventDefault()
    if (submit.disabled) return
    if (done) return save()
    if (!email.value.trim() || !email.checkValidity()) {
      say('Enter a valid email address.')
      email.focus()
      return
    }
    if (!first) {
      first = text()
      showing = true
      $('title').textContent = 'Password accepted'
      say('Excellent choice.')
      field.placeholder = ''
      const cast = callUp()
      won = []
      bow(cast.letters, cast, () => {
        showing = false
        $('title').textContent = 'Confirm your password'
        $('label').textContent = 'Enter it again'
        field.placeholder = 'Same characters, same order'
        submit.lastElementChild!.textContent = 'Create account'
        if (!won.length) say('We’ve put your letters back in the machine.')
        draw()
      })
    } else if (text() !== first) {
      say('Passwords don’t match.')
      jolt()
      return
    } else {
      done = true
      email.readOnly = true
      $('title').textContent = 'Account created'
      say('Your password expires in 30 days.')
      $('label').textContent = 'Password'
      visible = true
      showing = true
      show.textContent = 'Hide'
      show.setAttribute('aria-pressed', 'true')
      win(() => {
        showing = false
        submit.lastElementChild!.textContent = 'Save your ticket'
        draw()
      })
    }
    draw()
    focus()
  })
  draw()
  return {
    add,
    lost,
    refuse,
    say,
    set help(m: string) {
      help = m
      say('')
    },
    get value() {
      return text()
    },
  }
}
