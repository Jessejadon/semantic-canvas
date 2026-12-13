<script setup lang="ts">
import type { ArtworkShare } from '#shared/types/activitypub'

const props = defineProps<{
  artworkId: string
  initial: ArtworkShare | null
}>()

const { share, sharing, error, shareNow } = useArtworkShare(toRef(props, 'artworkId'), toRef(props, 'initial'))
const bot = `@bot@${new URL(useRuntimeConfig().public.siteUrl).host}`
const mention = ref('')

// The share button disappears on success: move focus to the result so keyboard and screen reader users aren't lost.
const result = ref<{ $el: HTMLElement } | null>(null)
async function submit() {
  await shareNow(mention.value)
  if (!share.value) return
  await nextTick()
  result.value?.$el.focus()
}
</script>

<template>
  <div class="fediverse-share">
    <template v-if="share">
      <HintText
        ref="result"
        tabindex="-1"
      >
        <Icon name="lucide:check" /> Gedeeld door {{ bot }}
      </HintText>
      <IconLink
        v-if="share.permalink"
        :to="share.permalink"
        icon="lucide:external-link"
        external
      >
        Bekijk de post
      </IconLink>
      <IconLink
        :to="share.noteUrl"
        icon="lucide:braces"
        external
      >
        ActivityPub
      </IconLink>
    </template>
    <form
      v-else
      class="share-form"
      @submit.prevent="submit"
    >
      <AppButton
        type="submit"
        :icon="sharing ? 'lucide:loader' : 'lucide:share-2'"
        :disabled="sharing"
        :title="`${bot} plaatst het kunstwerk publiek, met de route als JSON-LD`"
      >
        {{ sharing ? 'Delen…' : 'Deel op de Fediverse' }}
      </AppButton>
      <input
        v-model="mention"
        aria-label="Tag mij op de Fediverse (optioneel)"
        placeholder="Tag mij: @jij@server"
        autocomplete="off"
        spellcheck="false"
      >
      <HintText
        v-if="error"
        error
      >
        {{ error }}
      </HintText>
    </form>
  </div>
</template>

<style scoped>
.fediverse-share, .share-form { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; }
.share-form { gap: 0.5rem; }
input {
  width: 11rem; padding: 0.4rem 0.6rem; border: 1px solid var(--line); border-radius: 6px;
  background: var(--surface); color: var(--fg); font: inherit; font-size: 0.875rem;
}
</style>
