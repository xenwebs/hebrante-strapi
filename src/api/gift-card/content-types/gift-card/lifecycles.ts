// src/api/gift-card/content-types/gift-card/lifecycles.ts
//
// Бонус, созданный вручную в админке (например, в подарок):
//  • код можно не вводить — он создастся сам в формате HB-XXXX-XXXX
//    (такой же, как у бонусов, купленных на сайте);
//  • срок действия по умолчанию — через год от сегодняшнего дня (по Боготе);
//  • остаток (balance) при создании = начальная сумма.
// Если код ввели руками, он просто приводится к верхнему регистру без пробелов.

import { randomInt } from 'node:crypto'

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
    if (data.balance === undefined || data.balance === null) data.balance = data.initial_amount
  },
}
