// src/utils/gift-card-balance.ts
//
// Остаток бонуса (поле balance у gift-card) — всегда расчётный:
//
//   balance = initial_amount
//           − сумма giftCardAmount оплаченных заказов на сайте (orderStatus = "paid")
//           − used_in_store (сколько потрачено в физическом магазине; вписывают руками)
//
// Пересчёт идемпотентен: отмена или возврат заказа (статус уходит из "paid")
// сами возвращают деньги на бонус. Ручная правка balance в админке не держится —
// при сохранении бонуса он пересчитывается заново (lifecycles.ts бонуса).
// Netlify-функции (lib/gift-card.js) проверяют остаток при оплате по той же формуле.

const ORDER_UID = 'api::order.order'
const GIFT_UID = 'api::gift-card.gift-card'

// Сумма бонуса, потраченная оплаченными заказами на сайте
export async function spentOnline(strapi: any, code: string): Promise<number> {
  const paidOrders: Array<{ giftCardAmount?: number | null }> = await strapi.db
    .query(ORDER_UID)
    .findMany({
      select: ['giftCardAmount'],
      where: { giftCardCode: { $eqi: code }, orderStatus: 'paid' },
    })
  return paidOrders.reduce((sum, o) => sum + (Number(o.giftCardAmount) || 0), 0)
}

export function computeBalance(initialAmount: unknown, online: number, usedInStore: unknown): number {
  return Math.max(0, (Number(initialAmount) || 0) - online - (Number(usedInStore) || 0))
}

// Вызывается из lifecycles заказа: заказ с этим бонусом создан / изменён / удалён
export async function syncGiftCardBalance(strapi: any, rawCode: unknown): Promise<void> {
  const code = String(rawCode || '').trim()
  if (!code) return

  const card = await strapi.db.query(GIFT_UID).findOne({
    select: ['id', 'initial_amount', 'used_in_store'],
    where: { code: { $eqi: code } },
  })
  if (!card) return

  const balance = computeBalance(card.initial_amount, await spentOnline(strapi, code), card.used_in_store)

  // Только balance: lifecycles бонуса видят это и не пересчитывают второй раз
  await strapi.db.query(GIFT_UID).update({
    where: { id: card.id },
    data: { balance },
  })
}
