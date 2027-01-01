import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useEffect, useRef, useState } from 'react'
import { createRoutesFromElements, Link, MemoryRouter, Navigate, Route, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Sheet from '../src/components/Sheet.jsx'
import Screen from '../src/screens/Screen.jsx'
import { advance, overlay, parentOf, start, tabOf } from '../src/screens/stack.js'
import { useScreens } from '../src/screens/useScreens.js'

afterEach(cleanup)

const at = (pathname, key, search = '') => ({ pathname, search, key })
const now = (changes = 0, time = 0) => ({ changes, time })
const ids = (s) => s.screens.map((x) => x.id)
const walk = (state, ...steps) => steps.reduce((s, [how, location, when = now()]) => advance(s, location, how, 'u', when), state)

it('garde les pages traversées et retrouve la même au retour', () => {
  const home = at('/', 'a')
  let s = walk(start(home, 'u'), ['PUSH', at('/restos/1', 'b')], ['PUSH', at('/restos/2', 'c')])
  expect([s.id, ids(s)]).toEqual(['c', ['c', 'b', '/']])
  s = walk(s, ['POP', at('/restos/1', 'b')])
  expect([s.id, ids(s), s.screens[0].version]).toEqual(['b', ['b', '/'], 0]) // la page quittée est oubliée, l'autre n'est pas rechargée
  expect(tabOf(s)).toBe('/')
  s = walk(s, ['PUSH', at('/amis', 'd')], ['PUSH', at('/', 'e')])
  expect([s.id, tabOf(s)]).toEqual(['/', '/'])
  expect(s.screens.filter((x) => x.id === '/')).toHaveLength(1) // un onglet n'est ouvert qu'une fois
})

it('les filtres d’une page ne l’ouvrent pas une deuxième fois', () => {
  const s = walk(start(at('/restos/1', 'a'), 'u'), ['REPLACE', at('/restos/1', 'b', '?onglet=avis')], ['PUSH', at('/restos/1', 'c')], ['POP', at('/restos/1', 'b', '?onglet=avis')])
  expect([s.id, ids(s), s.screens[0].location.search]).toEqual(['a', ['a'], '?onglet=avis'])
})

it('recharge au retour ce qui a pu changer, sauf le fil et la carte', () => {
  const open = (path) => walk(start(at(path, 'a'), 'u'), ['PUSH', at('/restos/1', 'b'), now(3)])
  const back = (path, when) => walk(open(path), ['POP', at(path, 'a'), when]).screens.find((x) => x.id !== 'b').version
  expect(back('/listes/1', now(3))).toBe(0)
  expect(back('/listes/1', now(4))).toBe(1)
  expect(back('/recherche', now(4))).toBe(0)
  expect(back('/', now(3, 31 * 60_000))).toBe(1)
})

it('oublie la page remplacée par une redirection, et tout ce qui était à une autre personne', () => {
  let s = walk(start(at('/', 'a'), 'u'), ['PUSH', at('/compte', 'b')], ['REPLACE', at('/connexion', 'c')])
  expect(ids(s)).toEqual(['c', '/'])
  s = advance(s, s.location, 'REPLACE', 'autre', now())
  expect([ids(s), s.index]).toEqual([['c'], 0])
})

it('ne garde pas plus de six pages derrière', () => {
  const steps = Array.from({ length: 12 }, (_, i) => ['PUSH', at(`/restos/${i}`, `k${i}`)])
  const s = walk(start(at('/', 'a'), 'u'), ...steps)
  expect(ids(s)).toEqual(['k11', 'k10', 'k9', 'k8', 'k7', 'k6', 'k5', '/'])
  expect(advance(s, at('/restos/0', 'k0'), 'POP', 'u', now()).id).toBe('k0') // toujours joignable, simplement rechargée
})

it('sait où mène « Retour » sur une page ouverte directement', () => {
  expect(['/restos/1/modifier', '/restos/1', '/listes/1', '/compte/profil', '/groupes/1', '/membres/lea'].map(parentOf)).toEqual(['/restos/1', '/', '/listes', '/reglages', '/groupes', '/amis'])
})

it('la page cachée garde son texte, et une redirection cachée ne se relance pas', () => {
  const opened = vi.fn()
  function Home() {
    const [text, setText] = useState('')
    useEffect(() => void opened(), [])
    return <><input aria-label="note" value={text} onChange={(e) => setText(e.target.value)} /><Link to="/restos/1">voir</Link><Link to="/compte">moi</Link></>
  }
  const Back = () => <button type="button" onClick={useNavigate().bind(null, -1)}>retour</button>
  const routes = createRoutesFromElements(<><Route index element={<Home />} /><Route path="restos/:id" element={<Back />} /><Route path="compte" element={<Navigate to="/connexion" replace state={{}} />} /><Route path="connexion" element={<Back />} /></>)
  function App() {
    const s = useScreens('u')
    return s.screens.map((x) => <Screen key={x.id} id={x.id} routes={routes} location={x.location} state={x.id === s.id ? "front" : "hidden"} back={x.back} onIdle={s.reload} />)
  }
  window.scrollTo = vi.fn()
  render(<MemoryRouter><App /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('note'), { target: { value: 'coucou' } })
  for (const link of ['voir', 'moi']) {
    fireEvent.click(screen.getByText(link))
    expect(screen.getByLabelText('note').closest('.screen').hidden).toBe(true)
    fireEvent.click(screen.getByText('retour'))
    expect(screen.getByLabelText('note').value).toBe('coucou')
    expect(screen.getByLabelText('note').closest('.screen').hidden).toBe(false)
  }
  expect(opened).toHaveBeenCalledTimes(1)
})

const touch = (el, type, y) => fireEvent[type](el, { touches: type === 'touchEnd' ? [] : [{ clientX: 10, clientY: y }] })
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
  window.matchMedia = (q) => ({ matches: q.includes('max-width'), addEventListener() {}, removeEventListener() {} })
})

it('se ferme en la tirant vers le bas, pas pour un petit geste', () => {
  vi.useFakeTimers()
  const onClose = vi.fn()
  function Page() {
    const ref = useRef(null)
    return <Sheet ref={ref} title="Filtres" onClose={onClose}><p>contenu</p></Sheet>
  }
  render(<Page />)
  const panel = screen.getByText('contenu').closest('.sheet__inner')
  Object.defineProperty(panel, 'offsetHeight', { value: 400 })
  const text = screen.getByText('contenu')
  const pull = (to) => {
    touch(text, 'touchStart', 100)
    touch(text, 'touchMove', 110)
    act(() => vi.advanceTimersByTime(200))
    touch(text, 'touchMove', to)
    act(() => vi.advanceTimersByTime(200)) // le doigt s'arrête : seule la distance compte
    touch(text, 'touchEnd')
    act(() => vi.advanceTimersByTime(400))
  }
  pull(150)
  expect(onClose).not.toHaveBeenCalled()
  screen.getByText('contenu').parentElement.scrollTop = 40
  pull(400) // le contenu est défilé : le geste le remonte, il ne ferme pas
  expect(onClose).not.toHaveBeenCalled()
  screen.getByText('contenu').parentElement.scrollTop = 0
  pull(400)
  expect(onClose).toHaveBeenCalledTimes(1)
  vi.useRealTimers()
})

it('pose une fiche sur la page d’où l’on vient, et sait de combien de pas revenir', () => {
  let s = walk(start(at('/', 'a'), 'u'), ['PUSH', at('/restos/1', 'b')])
  expect(overlay(s)).toEqual({ under: '/', steps: 1, inside: 0 })
  s = walk(s, ['PUSH', at('/restos/1', 'c', '?onglet=avis')]) // les avis s'ouvrent dans la fiche
  expect(overlay(s)).toEqual({ under: '/', steps: 2, inside: 1 })
  s = walk(s, ['PUSH', at('/membres/lea', 'd')])
  expect(overlay(s).under).toBeNull()
  expect(overlay(walk(s, ['PUSH', at('/restos/2', 'e')])).under).toBe('d')
  expect(overlay(start(at('/restos/1', 'a'), 'u')).under).toBeNull() // lien reçu : page entière
})
