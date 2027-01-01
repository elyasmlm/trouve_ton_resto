import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import { AuthContext } from '../src/auth/AuthContext.js'
import Avatar from '../src/components/Avatar.jsx'
import ConfirmSheet from '../src/components/ConfirmSheet.jsx'
import Kept from '../src/components/Kept.jsx'
import LongText from '../src/components/LongText.jsx'
import { Thumb } from '../src/components/RestoRow.jsx'
import { ListsContext } from '../src/lists/ListsContext.js'
import { ask } from '../src/utils/ask.js'
import { initialOf } from '../src/utils/members.js'
import { number } from '../src/utils/resto.js'

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
})
afterEach(cleanup)

it('ask() attend la réponse ; fermer la fenêtre veut dire non', async () => {
  render(<ConfirmSheet />)
  const question = async (click) => {
    let answer
    await act(async () => void ask('Supprimer ton avis ?', { action: 'Supprimer', text: 'Pour de bon.', danger: true }).then((a) => { answer = a }))
    expect(screen.getByText('Pour de bon.')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: click }))
    await waitFor(() => expect(screen.queryByText('Supprimer ton avis ?')).toBeNull())
    return answer
  }
  expect([await question('Supprimer'), await question('Annuler'), await question('Fermer')]).toEqual([true, false, false])
  await act(async () => void ask('Annuler cette sortie ?', { action: 'Annuler la sortie' }))
  expect(screen.getByRole('button', { name: 'Retour' })).toBeTruthy() // pas deux boutons « Annuler »
})

it('écrit les pseudos et les nombres correctement', () => {
  expect(['zoé', '🦊 Fox', '👩🏽‍💻 Priya', 'Đặng', '王秀英', ''].map(initialOf)).toEqual(['Z', '🦊', '👩🏽‍💻', 'Đ', '王', '?'])
  expect(number(11737).replace(/\s/g, ' ')).toBe('11 737')
})

it('replie un texte long, jamais un court', async () => {
  const { rerender } = render(<LongText>{'Très bon. '.repeat(60)}</LongText>)
  await userEvent.click(screen.getByText('Lire la suite'))
  expect(document.querySelector('.is-folded')).toBeNull()
  expect(screen.getByText('Réduire')).toBeTruthy()
  rerender(<LongText key="2">Très bon.</LongText>)
  expect(screen.queryByRole('button')).toBeNull()
})

it('remplace une photo disparue par le dessin ou l’initiale', () => {
  const { container } = render(<><Thumb src="/parti.jpg" kind="pizza" /><Avatar member={{ username: 'léa', profile: { style: { avatar: { url: '/parti.jpg' } } } }} /></>)
  container.querySelectorAll('img').forEach((i) => fireEvent.error(i))
  expect(container.querySelector('img')).toBeNull()
  expect(container.querySelector('.thumb svg')).toBeTruthy()
  expect(container.querySelector('.ava').textContent).toBe('L')
})

it('montre une très longue liste par paquets', async () => {
  const restos = Array.from({ length: 70 }, (_, i) => ({ _id: `r${i}`, name: `Resto ${i}`, location: { city: 'Lyon' } }))
  vi.spyOn(api, 'get').mockResolvedValue({ data: { restos } })
  const lists = [{ _id: 'w', type: 'wishlist', name: 'Wishlist', count: 70, restos: restos.map((r) => r._id) }]
  render(<MemoryRouter><AuthContext.Provider value={{ user: {} }}><ListsContext.Provider value={{ lists, status: 'ok' }}><Kept /></ListsContext.Provider></AuthContext.Provider></MemoryRouter>)
  await screen.findByText('Resto 0')
  expect(document.querySelectorAll('.grid li')).toHaveLength(30)
  await userEvent.click(screen.getByText('Voir plus (40)'))
  expect(document.querySelectorAll('.grid li')).toHaveLength(60)
})
