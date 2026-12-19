/** Предустановленные типы двигателя — можно выбрать из списка или ввести свой. */
export const ENGINE_TYPES = ['Бензин', 'Дизель', 'Гибрид'] as const

export type EngineTypePreset = (typeof ENGINE_TYPES)[number]

const ENGINE_TYPE_BY_UPPER: Record<string, EngineTypePreset> = {
  БЕНЗИН: 'Бензин',
  ДИЗЕЛЬ: 'Дизель',
  ГИБРИД: 'Гибрид',
}

/** Старые черновики хранили пресеты капсом. В поле показываем обычное написание. */
export function normalizeEngineType(value: string): string {
  const preset = ENGINE_TYPE_BY_UPPER[value.trim().toLocaleUpperCase('ru')]
  return preset ?? value
}

/** id для HTML datalist (общий на странице). */
export const ENGINE_TYPE_LIST_ID = 'engine-type-presets'
