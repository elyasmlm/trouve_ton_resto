import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import Chat from '../src/components/Chat.jsx'
import Outing from '../src/components/Outing.jsx'

afterEach(cleanup)
const me = { _id: 'u1', username: 'lea' }
const group = { _id: 'g', is_owner: false, members: [{ _id: 'u1', username: 'lea' }, { _id: 'u2', username: 'tom' }] }
const outing = {
  _id: 'o', status: 'open', by: 'u2',
  choices: [{ _id: 'c', by: 'u2', mine: null, votes: { yes: ['u2'], maybe: [], no: [] }, resto: { _id: 'r', name: 'Chez Sam', city: 'Paris', cuisines: ['Burger'], halal_certificate: true, unsure: true, open: false } }],
}

it('vote, et laisse trancher seulement la personne qui a lancé la sortie', async () => {
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: { outing } })
  const onChange = vi.fn()
  const { rerender } = render(<MemoryRouter><Outing group={group} outing={outing} me={me} onChange={onChange} onDeleted={vi.fn()} /></MemoryRouter>)
  expect(screen.getByText('Burger · Halal · à confirmer')).toBeTruthy()
  expect(screen.getByText('Fermé à cette heure-là')).toBeTruthy()
  expect(screen.getByText('Ça me va : tom')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'On tranche' })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Non' }))
  expect(put).toHaveBeenCalledWith('/groups/g/outings/o/choices/c/vote', { vote: 'no' })
  expect(onChange).toHaveBeenCalledWith(outing)
  rerender(<MemoryRouter><Outing group={group} outing={{ ...outing, by: 'u1' }} me={me} onChange={onChange} onDeleted={vi.fn()} /></MemoryRouter>)
  expect(screen.getByRole('button', { name: 'On tranche' })).toBeTruthy()
})

it('envoie un message avec Entrée, et va à la ligne avec Maj + Entrée', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { message: { _id: 'm' } } })
  const onSent = vi.fn()
  render(<MemoryRouter><Chat group={group} me={me} messages={[]} more={false} visible onSent={onSent} onOlder={vi.fn()} /></MemoryRouter>)
  await userEvent.type(screen.getByLabelText('Ton message'), 'Un{Shift>}{Enter}{/Shift}deux{Enter}')
  expect(post).toHaveBeenCalledWith('/groups/g/messages', { text: 'Un\ndeux' })
  expect(onSent).toHaveBeenCalledWith({ _id: 'm' })
})
