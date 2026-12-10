/** Предустановленные типы двигателя — можно выбрать из списка или ввести свой. */
export const ENGINE_TYPES = ['БЕНЗИН', 'ДИЗЕЛЬ', 'ГИБРИД'] as const

export type EngineTypePreset = (typeof ENGINE_TYPES)[number]

/** id для HTML datalist (общий на странице). */
export const ENGINE_TYPE_LIST_ID = 'engine-type-presets'
