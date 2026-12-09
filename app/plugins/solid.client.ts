// Not awaited: the page renders while the session is checked.
export default defineNuxtPlugin(() => {
  void useSolid().restore()
})
