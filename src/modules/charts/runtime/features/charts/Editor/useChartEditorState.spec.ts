import { describe, expect, test, vi } from 'vitest'
import { getDefaultChartData } from '../../../helpers'
import { useChartEditorState } from './useChartEditorState'

// The chart types come from Nuxt's build, and the names don't depend on them.
vi.mock('../../../chart-types', () => ({ getDefaultTypeOptions: () => ({}) }))

const TEXTS: Record<string, string> = {
  chartsCategoryNumber: 'Kategorie @number',
  chartsSeriesNumber: 'Datenreihe @number',
}

const $t = (key: string) => TEXTS[key] ?? key

describe('The names a chart starts with', () => {
  test('are in the language of the editor', () => {
    const data = getDefaultChartData([], $t)
    expect(data.categories).toEqual([
      'Kategorie 1',
      'Kategorie 2',
      'Kategorie 3',
    ])
    expect(data.series.map((v) => v.name)).toEqual(['Datenreihe 1'])
  })

  test('go on in it when a row and a series are added', () => {
    const { data, addRow, addSeries } = useChartEditorState(
      getDefaultChartData([], $t),
      [],
      $t,
    )
    addRow()
    addSeries()
    expect(data.value.categories.at(-1)).toBe('Kategorie 4')
    expect(data.value.series.map((v) => v.name)).toEqual([
      'Datenreihe 1',
      'Datenreihe 2',
    ])
  })
})
