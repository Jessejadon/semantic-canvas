import type { Ref } from 'vue'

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
    if (event.key === 'Escape' && expanded.value) collapse()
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
