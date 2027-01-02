/**
 * Enter in a window full of boxes goes to the next one and never saves: pressed after one amount
 * it used to record the whole delivery, or place the whole order. Put it on what holds the boxes:
 * @keydown.enter="toNextBox".
 */
export const toNextBox = (e: KeyboardEvent) => {
  const box = e.target
  if (!(box instanceof HTMLInputElement)) return
  e.preventDefault()
  const all = [...(e.currentTarget as HTMLElement).querySelectorAll('input')]
  const next = all[all.indexOf(box) + 1]
  next?.focus()
  next?.select()
}
