// src/utils/gift-card-balance.ts
//
// Пересчёт поля balance у бонуса (gift-card). Как и у промокодов, источник
// правды — оплаченные заказы (orderStatus = "paid"), которые использовали этот
// бонус: balance = initial_amount − сумма giftCardAmount этих заказов.
// Пересчёт идемпотентен, а отмена или возврат заказа (статус уходит из "paid")
// сами возвращают деньги на бонус.
//
// Поле balance только показывает состояние в админке. Реальную проверку
// остатка при оплате делают Netlify-функции (lib/gift-card.js), считая заказы
// напрямую, — ручная правка balance в админке денег на бонус не добавит.

const ORDER_UID = 'api::order.order'
const GIFT_UID = 'api::gift-card.gift-card'

export async function syncGiftCardBalance(strapi: any, rawCode: unknown): Promise<void> {
  const code = String(rawCode || '').trim()
  if (!code) return

  const card = await strapi.db.query(GIFT_UID).findOne({
    select: ['id', 'initial_amount'],
    where: { code: { $eqi: code } },
  })
  if (!card) return

  const paidOrders: Array<{ giftCardAmount?: number | null }> = await strapi.db
    .query(ORDER_UID)
    .findMany({
      select: ['giftCardAmount'],
      where: { giftCardCode: { $eqi: code }, orderStatus: 'paid' },
    })

  const spent = paidOrders.reduce((sum, o) => sum + (Number(o.giftCardAmount) || 0), 0)

  await strapi.db.query(GIFT_UID).update({
    where: { id: card.id },
    data: { balance: Math.max(0, Number(card.initial_amount) - spent) },
  })
}
