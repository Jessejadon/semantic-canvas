import type { Ref } from 'vue'

export type SendMentionState = 'idle' | 'sending' | 'accepted' | 'error'

/** Sends a Webmention to our own endpoint on behalf of a visitor whose page links to `target`. */
export function useSendMention(target: Ref<string>) {
  const state = ref<SendMentionState>('idle')
  const error = ref('')

  async function send(source: string) {
    if (state.value === 'sending') return
    state.value = 'sending'
    error.value = ''
    try {
      await $fetch('/webmention', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ source: source.trim(), target: target.value }).toString(),
      })
      state.value = 'accepted'
      // Verification runs after the 202; by then the list can show it.
      setTimeout(() => refreshNuxtData(), 4000)
    }
    catch (err) {
      state.value = 'error'
      const status = (err as { statusCode?: number }).statusCode
      error.value = status === 429
        ? 'Te veel Webmentions na elkaar. Probeer het over enkele minuten opnieuw.'
        : 'Geef het volledige adres (https://…) van een pagina die naar dit kunstwerk linkt.'
    }
  }

  return { state, error, send }
}
