import type { Ref } from 'vue'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'

/** Lets `target` fill the window: true fullscreen where the browser allows it, a fixed layout otherwise. */
export function useExpandedView(target: Ref<HTMLElement | null>) {
  const expanded = ref(false)

  async function expand() {
    expanded.value = true
    document.documentElement.style.overflow = 'hidden'
    try {
      await target.value?.requestFullscreen?.()
    }
    catch {
      // Refused or unsupported (iPhone Safari): the fixed layout still fills the window.
    }
  }

  function collapse() {
    expanded.value = false
    document.documentElement.style.overflow = ''
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  }

  const toggle = () => (expanded.value ? collapse() : expand())

  // Esc leaves true fullscreen without a keydown event.
  const onFullscreenChange = () => {
    if (!document.fullscreenElement && expanded.value) collapse()
  }
  const onKeydown = (event: KeyboardEvent) => {
    if (!expanded.value) return
    if (event.key === 'Escape') collapse()
    else if (event.key === 'Tab') keepFocusInside(event)
  }

  // The expanded view is a modal dialog: Tab cycles through its own controls only.
  function keepFocusInside(event: KeyboardEvent) {
    const focusable = [...target.value?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []]
      .filter(el => el.offsetParent !== null || el === document.activeElement)
    const first = focusable[0]
    const last = focusable.at(-1)
    if (!first || !last) return
    const inside = target.value?.contains(document.activeElement)
    if (event.shiftKey && (document.activeElement === first || !inside)) {
      event.preventDefault()
      last.focus()
    }
    else if (!event.shiftKey && (document.activeElement === last || !inside)) {
      event.preventDefault()
      first.focus()
    }
  }

  onMounted(() => {
    document.addEventListener('fullscreenchange', onFullscreenChange)
    window.addEventListener('keydown', onKeydown)
  })

  onBeforeUnmount(() => {
    document.removeEventListener('fullscreenchange', onFullscreenChange)
    window.removeEventListener('keydown', onKeydown)
    if (expanded.value) collapse()
  })

  return { expanded, toggle }
}
