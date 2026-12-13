<script setup lang="ts">
const props = defineProps<{ data: unknown }>()

const open = ref(false)
const copied = ref(false)
const text = computed(() => JSON.stringify(props.data, null, 2))

async function copy() {
  await navigator.clipboard.writeText(text.value)
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}
</script>

<template>
  <section class="debug">
    <AppButton
      variant="quiet"
      size="sm"
      :aria-expanded="open"
      @click="open = !open"
    >
      {{ open ? 'Verberg' : 'Toon' }} JSON-LD
    </AppButton>
    <div
      v-if="open"
      class="panel"
    >
      <AppButton
        variant="quiet"
        size="sm"
        class="copy"
        @click="copy"
      >
        {{ copied ? 'Gekopieerd' : 'Kopieer' }}
      </AppButton>
      <pre
        tabindex="0"
        aria-label="JSON-LD van de route"
      ><code>{{ text }}</code></pre>
    </div>
  </section>
</template>

<style scoped>
.panel { position: relative; margin-top: 0.5rem; }
.copy { position: absolute; top: 0.5rem; right: 0.5rem; }
pre {
  max-height: 28rem;
  margin: 0;
  padding: 1rem;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #0b0c0c;
  color: var(--fg);
  font-size: 0.8rem;
  line-height: 1.45;
}
</style>
