<script setup lang="ts">
import type { ArtworkShare } from '#shared/types/activitypub'

const props = defineProps<{
  artworkId: string
  initial: ArtworkShare | null
}>()

const { share, sharing, error, shareNow } = useArtworkShare(toRef(props, 'artworkId'), toRef(props, 'initial'))
const bot = `@bot@${new URL(useRuntimeConfig().public.siteUrl).host}`
</script>

<template>
  <div class="fediverse-share">
    <template v-if="share">
      <HintText>
        Gedeeld door {{ bot }}<template v-if="share.target">
          met {{ share.target }}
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
    <template v-else>
      <AppButton
        :icon="sharing ? 'lucide:loader' : 'lucide:share-2'"
        :disabled="sharing"
        @click="shareNow"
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
        {{ bot }} plaatst het kunstwerk met de route als JSON-LD erbij.
      </HintText>
    </template>
  </div>
</template>

<style scoped>
.fediverse-share { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.25rem; }
</style>
