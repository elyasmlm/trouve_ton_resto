import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import LogSheet from '../src/components/LogSheet.jsx'
import { ListsContext } from '../src/lists/ListsContext.js'

// jsdom ne connaît pas encore les fenêtres <dialog>
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function open() { this.open = true }
  HTMLDialogElement.prototype.close = function close() { this.open = false }
})
afterEach(cleanup)

it('ajoute un repas au journal, et publie un avis seulement si on le demande', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { visit: { _id: 'v' } } })
  const reload = vi.fn()
  const onSaved = vi.fn()
  render(
    <ListsContext.Provider value={{ reload }}>
      <LogSheet resto={{ _id: 'r', name: 'Chez Sam' }} canReview onClose={vi.fn()} onSaved={onSaved} />
    </ListsContext.Provider>,
  )
  expect(screen.getByLabelText(/Publier aussi/).disabled).toBe(true) // il faut d'abord une note
  await userEvent.click(screen.getByRole('radio', { name: '4,0 sur 5' }))
  await userEvent.click(screen.getByRole('button', { name: 'Oui' }))
  await userEvent.type(screen.getByLabelText('Avec qui ?'), 'Sam, , Inès')
  await userEvent.click(screen.getByLabelText(/Publier aussi/))
  await userEvent.click(screen.getByRole('button', { name: 'Ajouter à mon journal' }))
  expect(post.mock.calls[0]).toEqual(['/journal', expect.objectContaining({ resto: 'r', rating: 4, again: true, with: ['Sam', 'Inès'] })])
  expect(post.mock.calls[1][0]).toBe('/restos/r/reviews')
  expect(reload).toHaveBeenCalled()
  expect(onSaved).toHaveBeenCalledWith({ _id: 'v' }, { reviewed: true })
})


it('ne note pas le repas deux fois quand l’avis n’a pas pu partir', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValueOnce({ data: { visit: { _id: 'v' } } }).mockRejectedValueOnce({ response: { status: 403, data: { error: 'Confirm your mail address first' } } })
  const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: { visit: { _id: 'v' } } })
  render(
    <ListsContext.Provider value={{ reload: vi.fn() }}>
      <LogSheet resto={{ _id: 'r', name: 'Chez Sam' }} canReview onClose={vi.fn()} />
    </ListsContext.Provider>,
  )
  await userEvent.click(screen.getByRole('radio', { name: '4,0 sur 5' }))
  await userEvent.click(screen.getByLabelText(/Publier aussi/))
  await userEvent.click(screen.getByRole('button', { name: 'Ajouter à mon journal' }))
  expect(await screen.findByText(/Confirme d’abord/)).toBeTruthy()
  await userEvent.click(screen.getByLabelText(/Publier aussi/))
  await userEvent.click(screen.getByRole('button', { name: 'Ajouter à mon journal' }))
  expect(post.mock.calls.filter(([url]) => url === '/journal')).toHaveLength(1)
  expect(patch.mock.calls[0][0]).toBe('/journal/v')
})
