<template>
  <div>
    <NuxtRouteAnnouncer />
    <NuxtPage />
  </div>
</template>

<style>
:root {
  --bg: #fafaf7;
  --fg: #1d1d1b;
  --muted: #6b6b66;
  --line: #d9d8d2;
  --accent: #2f5d50;
  --accent-soft: #e3ece8;
  --warn-bg: #fff4d6;
  --warn-fg: #7a5200;
  --error-bg: #fde8e6;
  --error-fg: #8a1c12;
  color-scheme: light;
}

* { box-sizing: border-box; }

body {
  margin: 0;
  background: var(--bg);
  color: var(--fg);
  font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
}

button { font: inherit; cursor: pointer; }
button:disabled { cursor: not-allowed; opacity: 0.55; }
</style>
