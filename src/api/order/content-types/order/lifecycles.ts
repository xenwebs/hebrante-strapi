// src/api/order/content-types/order/lifecycles.ts
//
// После любого создания / изменения / удаления заказа с промокодом пересчитываем
// used_count и is_used у этого промокода, а с бонусом — его balance. Срабатывает и когда вебхук Bold
// ставит orderStatus = "paid", и когда заказ переводят в refunded / cancelled
// руками в админке.
//
// Ошибка пересчёта никогда не должна ломать сохранение заказа (иначе можно
// потерять подтверждение оплаты), поэтому всё в try/catch.

import { syncPromoUsage } from '../../../../utils/promo-usage'
import { syncGiftCardBalance } from '../../../../utils/gift-card-balance'

type OrderEvent = { result?: { promoCode?: string | null; giftCardCode?: string | null } }

async function syncFromEvent(event: OrderEvent): Promise<void> {
  // глобальный strapi есть всегда, но его тип зависит от версии — берём без привязки к типам
  const strapi = (globalThis as any).strapi

  const code = event.result && event.result.promoCode
  if (code) {
    try {
      await syncPromoUsage(strapi, code)
    } catch (error) {
      strapi.log.error(
        `promo-usage: no se pudo actualizar ${code}: ${(error as Error).message}`
      )
    }
  }

  // Остаток бонуса, которым оплатили (часть) заказа
  const giftCode = event.result && event.result.giftCardCode
  if (giftCode) {
    try {
      await syncGiftCardBalance(strapi, giftCode)
    } catch (error) {
      strapi.log.error(
        `gift-card: no se pudo actualizar el saldo de ${giftCode}: ${(error as Error).message}`
      )
    }
  }
}

export default {
  afterCreate: syncFromEvent,
  afterUpdate: syncFromEvent,
  afterDelete: syncFromEvent,
}