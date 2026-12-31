import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import { AuthContext } from '../src/auth/AuthContext.js'
import FollowResto from '../src/components/FollowResto.jsx'
import PostsTab from '../src/components/PostsTab.jsx'
import QuestionsTab from '../src/components/QuestionsTab.jsx'
import { postDay } from '../src/utils/posts.js'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})
const resto = { _id: 'r', name: 'Chez Sam', halal_certificate: true, has_owner: true, community: { followers: 2 } }
const wrap = (ui, user = { _id: 'u', username: 'lea' }) => render(<MemoryRouter><AuthContext.Provider value={{ user }}>{ui}</AuthContext.Provider></MemoryRouter>)

it('suivre ne donne pas de notifications : elles se demandent à part', async () => {
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: { community: { following: true, notify: false } } })
  const onChange = vi.fn()
  const { rerender } = wrap(<FollowResto restoId="r" community={{ following: false, notify: false }} onChange={onChange} />)
  expect(screen.queryByRole('button', { name: /prévenir/i })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Suivre' }))
  expect(put).toHaveBeenCalledWith('/restos/r/follow')
  expect(onChange).toHaveBeenCalledWith({ following: true, notify: false })
  rerender(<MemoryRouter><AuthContext.Provider value={{ user: { _id: 'u' } }}><FollowResto restoId="r" community={{ following: true, notify: false }} onChange={onChange} /></AuthContext.Provider></MemoryRouter>)
  await userEvent.click(screen.getByRole('button', { name: 'Me prévenir' }))
  expect(put).toHaveBeenLastCalledWith('/restos/r/follow', { notify: true })
})

it('laisse publier le restaurateur seulement, et demande la date d’un événement', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { items: [], pages: 1, reach: 3 } })
  const { unmount } = wrap(<PostsTab resto={resto} isOwner={false} onChange={vi.fn()} />)
  await waitFor(() => expect(get).toHaveBeenCalled())
  expect(screen.queryByRole('button', { name: 'Publier' })).toBeNull()
  unmount()

  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { post: { _id: 'p', type: 'event', text: 'Concert', day: '2099-01-02', likes: 0, resto, created_at: new Date().toISOString(), can_edit: true } } })
  wrap(<PostsTab resto={resto} isOwner onChange={vi.fn()} />)
  expect(await screen.findByText(/3 abonnés seront prévenus/)).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Événement' }))
  expect(screen.getByLabelText('Date').required).toBe(true)
  await userEvent.type(screen.getByLabelText('Date'), '2099-01-02')
  await userEvent.type(screen.getByLabelText('Ton message'), 'Concert')
  await userEvent.click(screen.getByRole('button', { name: 'Publier' }))
  expect(Object.fromEntries(post.mock.calls[0][1])).toEqual({ type: 'event', text: 'Concert', day: '2099-01-02' })
  expect(await screen.findByRole('button', { name: 'Modifier' })).toBeTruthy()
})

it('distingue la réponse du restaurant, et protège la question d’un membre', async () => {
  const question = { _id: 'q', text: 'Ouvert le lundi ?', by_resto: false, mine: false, user: { username: 'tom', badges: [] }, created_at: new Date().toISOString(), answers: [{ _id: 'a', official: true, text: 'Oui, midi et soir', mine: true, user: null, date: new Date().toISOString() }] }
  vi.spyOn(api, 'get').mockResolvedValue({ data: { items: [question], pages: 1 } })
  wrap(<QuestionsTab resto={resto} isOwner onChange={vi.fn()} />)
  expect(await screen.findByText('Réponse du restaurant')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Modifier ma réponse' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Supprimer la question' })).toBeNull()
  expect(screen.getByLabelText('Ta réponse')).toBeTruthy() // le restaurateur ajoute toujours question et réponse ensemble
})

it('dit jusqu’à quand, ou que c’est terminé', () => {
  expect(postDay({ type: 'offer', day: '2027-01-05' })).toBe('Jusqu’au mar. 5 janvier 2027')
  expect(postDay({ type: 'event', day: '2027-01-05' })).toBe('Le mar. 5 janvier 2027')
  expect(postDay({ type: 'event', day: '2020-01-05', over: true })).toBe('Terminé')
  expect(postDay({ type: 'news' })).toBe('')
})
