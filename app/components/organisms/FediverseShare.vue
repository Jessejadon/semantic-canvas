<script setup lang="ts">
import type { ArtworkShare } from '#shared/types/activitypub'

const props = defineProps<{
  artworkId: string
  initial: ArtworkShare | null
}>()

const { share, sharing, error, shareNow } = useArtworkShare(toRef(props, 'artworkId'), toRef(props, 'initial'))
const bot = `@bot@${new URL(useRuntimeConfig().public.siteUrl).host}`
const mention = ref('')
</script>

<template>
  <div class="fediverse-share">
    <template v-if="share">
      <HintText>
        Gedeeld door {{ bot }}<template v-if="share.target">
          en bezorgd bij {{ share.target }}
        </template>.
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
        ActivityPub-object
      </IconLink>
    </template>
    <form
      v-else
      class="share-form"
      @submit.prevent="shareNow(mention)"
    >
      <input
        v-model="mention"
        aria-label="Tag mij (optioneel)"
        placeholder="Tag mij: @jij@mastodon.social (optioneel)"
        autocomplete="off"
        spellcheck="false"
      >
      <AppButton
        type="submit"
        :icon="sharing ? 'lucide:loader' : 'lucide:share-2'"
        :disabled="sharing"
      >
        {{ sharing ? 'Delen…' : 'Deel op de Fediverse' }}
      </AppButton>
      <HintText
        v-if="error"
        error
      >
        {{ error }}
      </HintText>
      <HintText v-else>
        {{ bot }} plaatst het kunstwerk publiek, met de route als JSON-LD erbij. Wie {{ bot }} volgt, ziet het in de
        tijdlijn; vul je account in als je getagd wilt worden.
      </HintText>
    </form>
  </div>
</template>

<style scoped>
.fediverse-share, .share-form { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.25rem; }
.share-form { gap: 0.5rem; }
input {
  flex: 0 1 18rem; padding: 0.35rem 0.6rem; border: 1px solid var(--line); border-radius: 6px;
  background: var(--surface); color: var(--fg); font: inherit; font-size: 0.875rem;
}
.share-form :deep(.hint) { flex-basis: 100%; }
</style>
