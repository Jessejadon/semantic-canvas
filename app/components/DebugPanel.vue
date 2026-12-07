<script setup lang="ts">
// Goal 4 (Linked Data & SPARQL): one click shows the raw JSON-LD dataset behind the canvas.
const props = defineProps<{ data: unknown }>()
const open = ref(false)
const text = computed(() => JSON.stringify(props.data, null, 2))
const copied = ref(false)

async function copy() {
  await navigator.clipboard.writeText(text.value)
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}
</script>

<template>
  <section class="debug">
    <button
      type="button"
      :aria-expanded="open"
      @click="open = !open"
    >
      {{ open ? 'Verberg' : 'Toon' }} JSON-LD
    </button>
    <div
      v-if="open"
      class="panel"
    >
      <button
        type="button"
        class="copy"
        @click="copy"
      >
        {{ copied ? 'Gekopieerd' : 'Kopieer' }}
      </button>
      <pre><code>{{ text }}</code></pre>
    </div>
  </section>
</template>

<style scoped>
.debug > button {
  padding: 0.45rem 0.9rem;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--surface);
  color: var(--fg);
}
.panel { position: relative; margin-top: 0.5rem; }
pre {
  margin: 0;
  max-height: 28rem;
  overflow: auto;
  padding: 1rem;
  border-radius: 6px;
  border: 1px solid var(--line);
  background: #0b0c0c;
  color: var(--fg);
  font-size: 0.8rem;
  line-height: 1.45;
}
.copy {
  position: absolute;
  top: 0.5rem;
  right: 0.5rem;
  padding: 0.25rem 0.6rem;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--surface-raised);
  color: var(--fg);
  font-size: 0.8rem;
}
</style>
