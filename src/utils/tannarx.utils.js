/**
 * Bir dona tannarxi (so'm) — SQL bo'laklari.
 *
 * Ombor qoldig'i hisoboti va "ustama qo'yish" bir xil tannarxdan
 * foydalanishi shart: hisobotda "Tannarx 1 140 000" ko'rinsa, 20% ustama
 * aynan shundan hisoblanadi.
 *
 * Tartib bo'yicha:
 *   1) ochiq partiyalar (sotilmagan qismi, `unit_qty - sold_qty`) — o'rtacha vaznli;
 *   2) hammasi sotilgan bo'lsa — eng oxirgi kirim narxi;
 *   3) kirimi yo'q dollarli tovar — kelish $ × joriy kurs.
 * Tannarxi 0 partiya (narxi yozilmagan) o'rtachani buzmasin — olinmaydi.
 * `purchase_item.stock_qty` ishlatilmaydi: sotuvda u kamaymaydi.
 *
 * Ishlatish: `FROM product p ${TANNARX_JOIN}` va `${TANNARX} tannarx`,
 * replacements'da `kurs` bo'lishi kerak.
 */
const TANNARX_JOIN = `
      LEFT JOIN (
        SELECT pi.product_id,
          SUM(GREATEST(pi.unit_qty - pi.sold_qty, 0) * pi.cost_price)
            / NULLIF(SUM(GREATEST(pi.unit_qty - pi.sold_qty, 0)), 0) ochiq,
          CAST(SUBSTRING_INDEX(GROUP_CONCAT(pi.cost_price ORDER BY pu.date DESC, pi.id DESC), ',', 1)
            AS DECIMAL(15,2)) oxirgi
        FROM \`purchase_item\` pi
        JOIN \`purchase\` pu ON pu.id = pi.purchase_id AND pu.status = 'confirmed'
        WHERE pi.product_id IS NOT NULL AND pi.cost_price > 0
        GROUP BY pi.product_id
      ) b ON b.product_id = p.id`

const TANNARX = `COALESCE(b.ochiq, b.oxirgi,
      CASE WHEN p.currency = 'USD' AND p.cost_price_usd > 0 THEN p.cost_price_usd * :kurs END, 0)`

// Omborda bor, lekin sotuv narxi tannarxdan baland emas — ustama qo'yilmagan (yoki zarar)
const USTAMASIZ = `(p.qty > 0 AND ${TANNARX} > 0 AND p.retail_price <= ${TANNARX})`

module.exports = { TANNARX_JOIN, TANNARX, USTAMASIZ }
