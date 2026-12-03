<script setup lang="ts">
import { computed } from 'vue'
import { useChartScroll } from '@/composables/useChartScroll'

// Grafico SVG semplice (linea o area) come nel design: viewBox fisso,
// preserveAspectRatio none, stroke non scalato. Un nuovo campione fa
// scorrere la linea a sinistra (useChartScroll) invece di farla scattare.
export interface TrendSeries {
  id: string
  values: number[]
  color: string
  area?: boolean
  dashed?: boolean
  fillOpacity?: number
  fill?: string
}

const props = withDefaults(defineProps<{
  series: TrendSeries[]
  max: number
  height: number
  points?: number
  width?: number
  label?: string
  grid?: number
}>(), { width: 600, grid: 0 })

const pointCount = (values: number[]) => props.points ?? values.length
const step = () => {
  const n = pointCount(props.series[0]?.values ?? [])
  return n > 1 ? props.width / (n - 1) : 0
}

const { style: scrollStyle, leads } = useChartScroll(
  () => props.series.map((s) => s.values),
  () => pointCount(props.series[0]?.values ?? []),
  step,
)

// `lead`: valore appena uscito a sinistra, disegnato a x = -step mentre
// la linea scorre (fuori dal riquadro alla fine dello scorrimento).
function path(values: number[], area: boolean, lead: number | null): string {
  const n = pointCount(values)
  if (values.length === 0 || n < 2) return ''
  const offset = Math.max(0, n - values.length)
  const max = props.max > 0 ? props.max : 1
  const all = lead === null ? values : [lead, ...values]
  const first = lead === null ? offset : offset - 1
  const line = all
    .map((v, i) => {
      const x = ((first + i) * props.width) / (n - 1)
      const y = props.height - (Math.min(Math.max(v, 0), max) / max) * props.height
      return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')
  if (!area) return line
  const startX = ((first * props.width) / (n - 1)).toFixed(1)
  const endX = (((first + all.length - 1) * props.width) / (n - 1)).toFixed(1)
  return `${line} L${endX} ${props.height} L${startX} ${props.height} Z`
}

const paths = computed(() => props.series.map((s, i) => {
  const lead = leads.value[i] ?? null
  return {
    ...s,
    linePath: path(s.values, false, lead),
    areaPath: s.area ? path(s.values, true, lead) : '',
  }
}))

const gridStyle = computed(() => props.grid > 0
  ? {
      backgroundImage: 'linear-gradient(rgb(255 255 255 / 0.05) 1px, transparent 1px)',
      backgroundSize: `100% ${props.height / props.grid}px`,
    }
  : undefined)
</script>

<template lang="pug">
div(:style="gridStyle")
  svg(
    width="100%"
    :height="height"
    :viewBox="`0 0 ${width} ${height}`"
    preserveAspectRatio="none"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : 'true'"
    class="block overflow-hidden"
  )
    g(:style="scrollStyle")
      template(v-for="s in paths" :key="s.id")
        path(
          v-if="s.area && s.areaPath"
          :d="s.areaPath"
          :fill="s.fill ?? s.color"
          :fill-opacity="s.fillOpacity ?? 0.25"
        )
        path(
          :d="s.linePath"
          fill="none"
          :stroke="s.color"
          stroke-width="2"
          :stroke-dasharray="s.dashed ? '5 4' : undefined"
          vector-effect="non-scaling-stroke"
        )
</template>
