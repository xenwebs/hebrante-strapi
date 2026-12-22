// src/api/gift-card/content-types/gift-card/lifecycles.ts
//
// Бонус, созданный вручную в админке (например, в подарок):
//  • код можно не вводить — он создастся сам в формате HB-XXXX-XXXX
//    (такой же, как у бонусов, купленных на сайте);
//  • срок действия по умолчанию — через год от сегодняшнего дня (по Боготе);
//  • остаток (balance) при создании = начальная сумма − used_in_store.
// Если код ввели руками, он просто приводится к верхнему регистру без пробелов.
//
// При любом изменении бонуса в админке (например, вписали used_in_store после
// покупки в магазине) balance пересчитывается: initial − заказы на сайте − магазин.
// Поэтому balance руками не редактируют — он всё равно посчитается заново.

import { randomInt } from 'node:crypto'
import { spentOnline, computeBalance } from '../../../../utils/gift-card-balance'

const GIFT_UID = 'api::gift-card.gift-card'
// Без похожих символов (0/O, 1/I/L) — как в Netlify-функции lib/gift-card.js
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

function generateCode(): string {
  const block = () =>
    Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')
  return `HB-${block()}-${block()}`
}

function oneYearFromToday(): string {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
  const [y, m, d] = today.split('-').map(Number)
  return new Date(Date.UTC(y + 1, m - 1, d)).toISOString().slice(0, 10)
}

async function uniqueCode(strapi: any): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode()
    const taken = await strapi.db.query(GIFT_UID).findOne({ where: { code } })
    if (!taken) return code
  }
  throw new Error('No se pudo generar un código único para el bono')
}

export default {
  async beforeCreate(event: { params: { data: Record<string, any> } }) {
    const strapi = (globalThis as any).strapi
    const data = event.params.data

    const typed = String(data.code || '').trim().toUpperCase().replace(/\s+/g, '')
    data.code = typed || (await uniqueCode(strapi))

    if (!data.valid_until) data.valid_until = oneYearFromToday()
    data.used_in_store = toAmount(data.used_in_store)
    data.balance = computeBalance(data.initial_amount, 0, data.used_in_store)
  },

  async beforeUpdate(event: { params: { data: Record<string, any>; where: any } }) {
    const strapi = (globalThis as any).strapi
    const data = event.params.data

    // Пересчёт из lifecycles заказа (меняет только balance) — уже посчитан там
    const keys = Object.keys(data).filter(k => !['updatedAt', 'updatedBy'].includes(k))
    if (keys.length === 1 && keys[0] === 'balance') return

    const current = await strapi.db.query(GIFT_UID).findOne({
      select: ['code', 'initial_amount', 'used_in_store'],
      where: event.params.where,
    })
    if (!current) return

    if ('used_in_store' in data) data.used_in_store = toAmount(data.used_in_store)
    if ('code' in data && data.code) data.code = String(data.code).trim().toUpperCase().replace(/\s+/g, '')

    const code = data.code || current.code
    const initial = 'initial_amount' in data ? data.initial_amount : current.initial_amount
    const usedInStore = 'used_in_store' in data ? data.used_in_store : current.used_in_store
    const online = code ? await spentOnline(strapi, code) : 0

    data.balance = computeBalance(initial, online, usedInStore)
  },
}

// Пустое / отрицательное / нечисловое → 0
function toAmount(value: unknown): number {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n > 0 ? n : 0
}
