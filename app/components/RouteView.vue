<script setup lang="ts">
import type { Route, WikidataStrategy } from '#shared/types/route'

const props = defineProps<{ route: Route }>()

const STRATEGY_LABEL: Record<WikidataStrategy, string> = {
  makerBridge: 'via een werk van een maker',
  makerMeetInMiddle: 'via werken van beide makers',
  hubBridge: 'via een werk met gedeelde kenmerken',
}

const usedFallback = computed(() => props.route.stats.endpoints.some(e => !e.includes('wikidata.org') && !e.includes('stad.gent')))
</script>

<template>
  <!-- The canvas shows the route; this text version stays available, folded away, for reading and accessibility. -->
  <details class="route">
    <summary>
      <span class="heading">
        <Icon
          name="lucide:chevron-right"
          class="chevron"
        />
        <Icon name="lucide:list" />
        Route als tekst
      </span>
      <span class="stats">
        {{ props.route.hops }} stappen · {{ props.route.stats.queries }} SPARQL-queries ·
        {{ (props.route.stats.durationMs / 1000).toFixed(1) }} s
        <template v-if="props.route.stats.strategy">
          · {{ STRATEGY_LABEL[props.route.stats.strategy] }}
        </template>
      </span>
      <span
        v-if="usedFallback"
        class="badge"
      >QLever-fallback gebruikt</span>
    </summary>

    <ol>
      <template
        v-for="(node, i) in props.route.nodes"
        :key="node.id + i"
      >
        <li
          class="node"
          :class="[node.kind, node.source]"
        >
          <span class="kind">{{ node.kind === 'work' ? 'werk' : node.kind === 'agent' ? 'maker' : node.kind === 'place' ? 'plaats' : 'begrip' }}</span>
          <a
            :href="node.page ?? node.id"
            :title="node.id"
            target="_blank"
            rel="noopener"
          >{{ node.label }}</a>
          <span class="source">{{ node.source === 'dmg' ? 'DMG' : 'Wikidata' }}</span>
        </li>
        <li
          v-if="props.route.steps[i]"
          class="step"
          aria-hidden="true"
        >
          <Icon
            name="lucide:arrow-down"
            :style="{ color: HOP_COLOR[props.route.steps[i]!.hop] }"
          />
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
  </details>
</template>

<style scoped>
.route summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.75rem;
  cursor: pointer;
  list-style: none;
}
.route summary::-webkit-details-marker { display: none; }
.heading { display: inline-flex; align-items: center; gap: 0.4rem; font-weight: 700; }
.chevron { transition: transform 0.15s; }
.route[open] .chevron { transform: rotate(90deg); }
.route[open] summary { margin-bottom: 0.75rem; }
.stats { color: var(--muted); font-size: 0.875rem; }
.badge {
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
  background: var(--warn-bg);
  color: var(--warn-fg);
  font-size: 0.8rem;
}
ol { list-style: none; margin: 0; padding: 0; }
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
