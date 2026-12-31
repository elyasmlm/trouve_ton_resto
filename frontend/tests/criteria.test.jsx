import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import { AuthContext } from '../src/auth/AuthContext.js'
import ReviewsSection from '../src/components/ReviewsSection.jsx'

afterEach(cleanup)

it('propose la note générale d’après les critères, sans écraser un choix', async () => {
  vi.spyOn(api, 'get').mockImplementation((url) => Promise.resolve({ data: url.endsWith('/mine') ? { review: null } : { items: [], page: 1, pages: 0, total: 0 } }))
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { review: { _id: '1', rating: 2 } } })
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ user: { _id: 'u', role: 'user' } }}>
        <ReviewsSection resto={{ _id: 'r' }} />
      </AuthContext.Provider>
    </MemoryRouter>,
  )
  const star = (group, name) => within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name })
  await screen.findByRole('radiogroup', { name: 'Cuisine' })
  await userEvent.click(star('Cuisine', '5,0 sur 5'))
  await userEvent.click(star('Service', '4,0 sur 5'))
  expect(star('Ta note', '4,5 sur 5').getAttribute('aria-checked')).toBe('true')
  await userEvent.click(star('Ta note', '2,0 sur 5'))
  await userEvent.click(star('Lieu', '5,0 sur 5'))
  await userEvent.click(screen.getByRole('button', { name: 'Publier' }))
  expect(post.mock.calls[0][1]).toMatchObject({ rating: 2, scores: { food: 5, service: 4, place: 5 } })
})
