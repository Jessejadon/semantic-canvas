<script setup lang="ts">
import type { Route, WikidataStrategy } from '#shared/types/route'

const props = defineProps<{ route: Route }>()

const STRATEGY_LABEL: Record<WikidataStrategy, string> = {
  makerBridge: 'via een werk van een maker',
  makerMeetInMiddle: 'via werken van beide makers',
  hubBridge: 'via een werk met gedeelde kenmerken',
}

const usedFallback = computed(() =>
  props.route.stats.endpoints.some(e => !e.includes('wikidata.org') && !e.includes('stad.gent')))
</script>

<template>
  <FoldSection
    class="route"
    title="Route als tekst"
    icon="lucide:list"
  >
    <template #summary>
      <span class="stats">
        {{ props.route.hops }} stappen · {{ props.route.stats.queries }} SPARQL-queries ·
        {{ (props.route.stats.durationMs / 1000).toFixed(1) }} s
        <template v-if="props.route.stats.strategy">
          · {{ STRATEGY_LABEL[props.route.stats.strategy] }}
        </template>
      </span>
      <AppPill
        v-if="usedFallback"
        tone="warn"
      >
        QLever-fallback gebruikt
      </AppPill>
    </template>

    <ol>
      <template
        v-for="(node, i) in props.route.nodes"
        :key="node.id + i"
      >
        <li
          class="node"
          :class="[node.kind, node.source]"
        >
          <span class="kind">{{ KIND_LABEL[node.kind] }}</span>
          <a
            :href="node.page ?? node.id"
            :title="node.id"
            target="_blank"
            rel="noopener"
          >{{ node.label }}</a>
          <span class="source">{{ SOURCE_LABEL[node.source] }}</span>
        </li>
        <li
          v-if="props.route.steps[i]"
          class="step"
        >
          <Icon
            name="lucide:arrow-down"
            :style="{ color: HOP_COLOR[props.route.steps[i]!.hop] }"
          />
          <span class="visually-hidden">verbonden via</span>
          {{ HOP_LABEL[props.route.steps[i]!.hop] }}
          <span
            v-if="props.route.steps[i]!.weight !== undefined"
            class="weight"
            :title="sharedByLabel(props.route.steps[i]!.hubWorks)"
          >gewicht {{ props.route.steps[i]!.weight!.toFixed(2) }}</span>
          <code>{{ props.route.steps[i]!.property }}</code>
        </li>
      </template>
    </ol>
  </FoldSection>
</template>

<style scoped>
.stats { color: var(--muted); font-size: 0.875rem; }
ol { margin: 0; padding: 0; list-style: none; }
.node {
  display: grid;
  grid-template-columns: 5rem 1fr auto;
  align-items: baseline;
  gap: 0.75rem;
  padding: 0.55rem 0.75rem;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--surface);
}
.node.work { border-color: var(--accent); }
.node.wikidata { border-style: dashed; }
.kind { color: var(--muted); font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.04em; }
.node a { color: inherit; font-weight: 600; text-decoration-color: var(--line); overflow-wrap: anywhere; }
.source { color: var(--muted); font-size: 0.8rem; }
.step { display: flex; align-items: center; gap: 0.3rem; padding: 0.3rem 0 0.3rem 1.5rem; color: var(--muted); font-size: 0.85rem; }
.weight { font-variant-numeric: tabular-nums; }
.step code { margin-left: 0.5rem; font-size: 0.75rem; overflow-wrap: anywhere; }
</style>
