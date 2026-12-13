<template>
  <div>
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </div>
</template>

<style>
:root {
  /* One dark theme: the generative canvas and the works' photos read best on a dark ground. */
  --bg: #111312;
  --surface: #1a1d1c;
  --surface-raised: #232726;
  --fg: #ecebe6;
  --muted: #9b9c95;
  --line: #2f3432;
  --accent: #6fc2a6;
  /* Text on an accent-filled button. */
  --on-accent: #0d1a15;
  --accent-soft: #1c2e28;
  --warn-bg: #2b2410;
  --warn-fg: #f2cf72;
  --warn-line: #6b5520;
  --error-bg: #301917;
  --error-fg: #f4a49a;
  --error-line: #7a3128;
  color-scheme: dark;
}

* { box-sizing: border-box; }

body {
  margin: 0;
  background: var(--bg);
  color: var(--fg);
  font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
}

button { font: inherit; cursor: pointer; }
.stack { display: flex; flex-direction: column; gap: 1.5rem; }
button:disabled { cursor: not-allowed; opacity: 0.55; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

/* Read by screen readers, not shown. */
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
