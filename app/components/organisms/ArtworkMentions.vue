<script setup lang="ts">
import type { Mention, SentMention } from '#shared/types/webmention'

const props = defineProps<{
  mentions: Mention[]
  sent: SentMention[]
}>()

const endpoint = `${useRuntimeConfig().public.siteUrl.replace(/\/$/, '')}/webmention`
const failed = computed(() => props.sent.filter(item => item.status === 'failed' || item.status === 'no-endpoint'))

function refusal(item: SentMention): string {
  if (item.status === 'no-endpoint') return `${item.target} heeft geen Webmention-endpoint.`
  const status = item.httpStatus ? ` (HTTP ${item.httpStatus})` : ''
  return `De Webmention naar ${item.target} werd niet aanvaard${status}${item.error ? `: ${item.error}` : '.'}`
}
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
      Nog nergens genoemd. Link naar deze pagina en stuur een Webmention naar <code>{{ endpoint }}</code>.
    </HintText>

    <!-- The receiver checks this link before it accepts the Webmention sent on save. -->
    <p
      v-if="props.sent.length"
      class="sent"
    >
      Ook gedeeld op
      <span
        v-for="(item, i) in props.sent"
        :key="item.target"
      >{{ i ? ', ' : '' }}<a :href="item.target">{{ item.target }}</a></span>
    </p>
    <p
      v-for="item in failed"
      :key="`failed-${item.target}`"
      class="sent-failed"
    >
      {{ refusal(item) }}
    </p>
  </section>
</template>

<style scoped>
h2 { margin: 0 0 0.5rem; font-size: 1rem; }
.mentions { font-size: 0.875rem; }
ul { margin: 0; padding-left: 1.1rem; }
code { overflow-wrap: anywhere; }
.sent { margin: 0.75rem 0 0; color: var(--muted); }
.sent a { color: inherit; overflow-wrap: anywhere; }
.sent-failed { margin: 0.25rem 0 0; color: var(--muted); font-size: 0.8rem; overflow-wrap: anywhere; }
</style>
