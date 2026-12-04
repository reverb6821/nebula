<script setup lang="ts">
/**
 * Nebula — animated, blurred galaxy backdrop.
 * Place once in AppShell, as the first child of the root (`relative isolate`).
 *
 * mode: 'galaxy' (animated) | 'static' (same image, no motion) | 'plain' (solid)
 * Animations pause automatically when the window is hidden or unfocused,
 * and are disabled when the OS asks for reduced motion.
 * Only opacity/transform are animated (GPU-composited); blur is static.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

// Solo stili via binding (:style = CSSOM) e classi: compatibile con la
// CSP stretta di Tauri (niente attributi style statici nel markup).
const props = withDefaults(defineProps<{
  mode?: 'galaxy' | 'static' | 'plain'
  /** pause when the window loses focus (not only when hidden) */
  pauseOnBlur?: boolean
}>(), { mode: 'galaxy', pauseOnBlur: true })

// deterministic PRNG: the sky is identical on every launch
function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rnd = mulberry32(1337)
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]

const tints = ['#ffffff', '#ffffff', '#ffffff', '#dfe4ff', '#cfd8ff', '#ffe1f7', '#fff1d6']
const stars = Array.from({ length: 80 }, () => {
  const size = 0.8 + rnd() * 1.8
  const c = pick(tints)
  return {
    left: `${(rnd() * 100).toFixed(2)}%`, top: `${(rnd() * 100).toFixed(2)}%`,
    width: `${size.toFixed(1)}px`, height: `${size.toFixed(1)}px`,
    background: c, boxShadow: `0 0 6px ${c}`,
    animationDuration: `${(3 + rnd() * 7).toFixed(1)}s`, animationDelay: `${(-rnd() * 10).toFixed(1)}s`,
  }
})

const flareCols = ['#aab6ff', '#e0a8ff', '#9ecbff', '#ffffff', '#ffc6ef']
const flares = Array.from({ length: 7 }, () => {
  const c = pick(flareCols)
  const dur = 9 + rnd() * 14
  return {
    left: `${(30 + rnd() * 65).toFixed(2)}%`, top: `${(rnd() * 70).toFixed(2)}%`,
    boxShadow: `0 0 10px 3px ${c}, 0 0 34px 12px ${c}55`,
    animationDuration: `${dur.toFixed(1)}s`, animationDelay: `${(-rnd() * dur).toFixed(1)}s`,
  }
})

const patchCols = ['#3d5bd9', '#8e4fd0', '#c061cb', '#62a0ea', '#2b3a8f', '#7b8cff']
const patches = patchCols.map((col) => {
  const w = Math.round(320 + rnd() * 260)
  return {
    wrap: {
      left: `${(5 + rnd() * 80).toFixed(1)}%`, top: `${(-10 + rnd() * 80).toFixed(1)}%`,
      width: `${w}px`, height: `${Math.round(w * 0.7)}px`,
      animationDuration: `${(40 + rnd() * 30).toFixed(0)}s`,
    },
    blob: {
      background: `radial-gradient(closest-side, ${col}, transparent)`,
      animationDuration: `${(10 + rnd() * 14).toFixed(1)}s`, animationDelay: `${(-rnd() * 20).toFixed(1)}s`,
    },
  }
})

// logarithmic spiral arms (viewBox 1000×1000)
function arm(phase: number, turns = 2.6, a = 18, b = 0.2, n = 70) {
  const pts: string[] = []
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * turns * 2 * Math.PI
    const r = a * Math.exp(b * t)
    if (r > 470) break
    pts.push(`${(500 + r * Math.cos(t + phase)).toFixed(0)} ${(500 + r * Math.sin(t + phase)).toFixed(0)}`)
  }
  return 'M' + pts.join(' L')
}
const arms = [arm(0), arm(Math.PI)]

// pause when not visible / not focused
const paused = ref(false)
function update() {
  paused.value = document.hidden || (props.pauseOnBlur && !document.hasFocus())
}
onMounted(() => {
  update()
  document.addEventListener('visibilitychange', update)
  window.addEventListener('blur', update)
  window.addEventListener('focus', update)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', update)
  window.removeEventListener('blur', update)
  window.removeEventListener('focus', update)
})

const classes = computed(() => ({ 'gx-still': props.mode === 'static', 'gx-paused': paused.value }))
</script>

<template lang="pug">
div.gx(aria-hidden="true" :class="classes")
  template(v-if="mode !== 'plain'")
    div.gx-drift.gx-abs(v-for="(p, i) in patches" :key="'p' + i" :style="p.wrap")
      div.gx-glow.gx-blob(:style="p.blob")

    div.gx-galaxy
      svg(width="1150" height="1150" viewBox="0 0 1000 1000" fill="none" stroke-linecap="round")
        defs
          linearGradient#gx-arm(x1="0" y1="0" x2="1" y2="1")
            stop(offset="0" stop-color="#62a0ea")
            stop(offset="0.5" stop-color="#7b8cff")
            stop(offset="1" stop-color="#c061cb")
          radialGradient#gx-core
            stop(offset="0" stop-color="#ffffff")
            stop(offset="0.25" stop-color="#dfe4ff" stop-opacity="0.9")
            stop(offset="1" stop-color="#7b8cff" stop-opacity="0")
        g(v-for="(d, i) in arms" :key="'a' + i")
          path(:d="d" stroke="url(#gx-arm)" stroke-width="120" opacity="0.22")
          path(:d="d" stroke="url(#gx-arm)" stroke-width="46" opacity="0.45")
          path(:d="d" stroke="#e8ecff" stroke-width="9" opacity="0.35")
        circle(cx="500" cy="500" r="190" fill="url(#gx-core)")
    div.gx-core.gx-breathe

    span.gx-star.gx-tw(v-for="(s, i) in stars" :key="'s' + i" :style="s")
    span.gx-flare-dot.gx-flare(v-for="(f, i) in flares" :key="'f' + i" :style="f")

    div.gx-scrim
</template>

<style scoped>
.gx { position: fixed; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; background: #07070a; }
.gx-abs { position: absolute; }
.gx-blob { width: 100%; height: 100%; border-radius: 50%; filter: blur(50px); }
.gx-galaxy {
  position: absolute; left: 34%; top: -22%; width: 1150px; height: 1150px;
  transform: rotate(-24deg) scaleY(0.46); filter: blur(26px); opacity: 0.8;
}
.gx-core {
  position: absolute; left: calc(34% + 415px); top: calc(-22% + 415px); width: 320px; height: 320px;
  border-radius: 50%; background: radial-gradient(circle, #ffffff 0%, #c9d2ff66 30%, transparent 70%); filter: blur(30px);
}
.gx-star { position: absolute; border-radius: 50%; }
.gx-flare-dot { position: absolute; width: 3px; height: 3px; border-radius: 50%; background: #ffffff; }
.gx-scrim {
  position: absolute; inset: 0;
  backdrop-filter: blur(1.2px); -webkit-backdrop-filter: blur(1.2px);
  background: radial-gradient(120% 90% at 60% 20%, transparent 30%, #07070a99 75%), linear-gradient(180deg, #07070a33, #07070acc);
}

.gx span, .gx div { will-change: transform, opacity; }
.gx-tw { animation: gxTw ease-in-out infinite; }
.gx-flare { animation: gxFlare ease-out infinite; }
.gx-glow { animation: gxGlow ease-in-out infinite; }
.gx-drift { animation: gxDrift ease-in-out infinite alternate; }
.gx-breathe { animation: gxBreathe 14s ease-in-out infinite; }

.gx-paused * { animation-play-state: paused !important; }
.gx-still * { animation: none !important; }
@media (prefers-reduced-motion: reduce) { .gx * { animation: none !important; } }

@keyframes gxTw { 0%, 100% { opacity: .12; transform: scale(.55) } 50% { opacity: 1; transform: scale(1) } }
@keyframes gxFlare { 0%, 84%, 100% { opacity: 0; transform: scale(.3) } 90% { opacity: 1; transform: scale(1) } 94% { opacity: .5; transform: scale(.8) } }
@keyframes gxGlow { 0%, 100% { opacity: .18 } 45% { opacity: .18 } 55% { opacity: .7 } 70% { opacity: .35 } }
@keyframes gxDrift { 0% { transform: translate3d(0, 0, 0) } 100% { transform: translate3d(-60px, 30px, 0) } }
@keyframes gxBreathe { 0%, 100% { opacity: .55; transform: scale(1) } 50% { opacity: .85; transform: scale(1.08) } }
</style>
