<script setup lang="ts">
import type { Mention, SentMention } from '#shared/types/webmention'

const props = defineProps<{
  /** The artwork page: the target others link to. */
  target: string
  mentions: Mention[]
  sent: SentMention[]
}>()

const endpoint = `${useRuntimeConfig().public.siteUrl.replace(/\/$/, '')}/webmention`
/** A refused ping isn't a share; its reason stays in the API. */
const shared = computed(() => props.sent.filter(item => item.status === 'sending' || item.status === 'accepted'))
</script>

<template>
  <section class="mentions">
    <h2>Genoemd op</h2>
    <ul v-if="props.mentions.length">
      <MentionItem
        v-for="mention in props.mentions"
        :key="mention.source"
        :mention="mention"
      />
    </ul>
    <HintText v-else>
      Nog nergens genoemd. Link naar deze pagina en stuur een Webmention naar <code>{{ endpoint }}</code>, of gebruik het formulier hieronder.
    </HintText>

    <!-- The receiver checks this link before it accepts the Webmention sent on save. -->
    <p
      v-if="shared.length"
      class="sent"
    >
      <!-- u-category (a tag of that page): on an h-entry, webmention.io (XRay) only counts links in properties it knows; mention-of is not one. -->
      Ook gedeeld op
      <span
        v-for="(item, i) in shared"
        :key="item.target"
      >{{ i ? ', ' : '' }}<a
        class="u-category"
        :href="item.target"
      >{{ item.target }}</a></span>
    </p>

    <!-- Needs JavaScript; without it the endpoint above still works. -->
    <ClientOnly>
      <MentionForm :target="props.target" />
    </ClientOnly>
  </section>
</template>

<style scoped>
h2 { margin: 0 0 0.5rem; font-size: 1rem; }
.mentions { font-size: 0.875rem; }
ul { margin: 0; padding-left: 1.1rem; }
code { overflow-wrap: anywhere; }
.sent { margin: 0.75rem 0 0; color: var(--muted); }
.sent a { color: inherit; overflow-wrap: anywhere; }
</style>
