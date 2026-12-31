import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import SuggestionQueue from '../src/components/SuggestionQueue.jsx'

afterEach(cleanup)
const item = {
  _id: 's1', diet: true, note: 'Vu sur place', user: { username: 'lea' },
  resto: { _id: 'r1', name: 'Chez Sam', location: { city: 'Paris' }, halal_certificate: true, vegan: false },
  changes: { halal_certificate: { from: true, to: false }, cuisines: { from: [], to: ['c1'] } },
}

it('montre avant et après, et n’accepte que ce qui est coché', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { items: [item], total: 1, cuisines: { c1: 'Burger' } } })
  const post = vi.spyOn(api, 'post').mockResolvedValue({})
  render(<MemoryRouter><SuggestionQueue all empty={<p>vide</p>} /></MemoryRouter>)
  await screen.findByText('Burger')
  expect(screen.getByText(/ne sera plus affichée/)).toBeTruthy()
  await userEvent.click(screen.getByLabelText('Halal'))
  expect(screen.queryByText(/ne sera plus affichée/)).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Accepter la sélection (1)' }))
  expect(post).toHaveBeenCalledWith('/suggestions/s1/accept', { fields: ['cuisines'] })
  await screen.findByText('vide')
})
