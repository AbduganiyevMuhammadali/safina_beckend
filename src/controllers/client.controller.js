const { Op } = require('sequelize')
const sequelize            = require('../db/db-sequelize')
const ClientModel          = require('../models/client.model')
const SaleModel            = require('../models/sale.model')
const SaleItemModel        = require('../models/sale_item.model')
const CashTransactionModel = require('../models/cash_transaction.model')
const HttpException        = require('../utils/HttpException.utils')
const { normPasport, normPinfl, pasportTogri, pinflTogri } = require('../utils/pasport.utils')

/**
 * Pasport / JSHSHIR ni tekshiradi: format to'g'rimi va boshqa mijozga
 * yozilmaganmi. `body` dagi qiymatlarni bir xil ko'rinishga keltiradi.
 * Boshqa joylarda (nasiya oynasi) ham ishlatiladi.
 */
async function pasportTekshir(body, exceptId = null) {
  if (body.passport !== undefined) {
    body.passport = normPasport(body.passport)
    if (body.passport && !pasportTogri(body.passport)) {
      throw new HttpException(400, "Pasport noto'g'ri: 2 harf va 7 raqam bo'lishi kerak (masalan AA1234567)")
    }
  }
  if (body.pinfl !== undefined) {
    body.pinfl = normPinfl(body.pinfl)
    if (body.pinfl && !pinflTogri(body.pinfl)) {
      throw new HttpException(400, "JSHSHIR noto'g'ri: 14 ta raqam bo'lishi kerak")
    }
  }
  for (const [maydon, nom] of [['passport', 'pasport'], ['pinfl', 'JSHSHIR']]) {
    if (!body[maydon]) continue
    const bor = await ClientModel.findOne({ where: { [maydon]: body[maydon] } })
    if (bor && bor.id !== exceptId) {
      throw new HttpException(409, `Bu ${nom} boshqa mijozga yozilgan: ${bor.name}`, {
        code: 'PASPORT_BAND', client_id: bor.id,
      })
    }
  }
}

const r2 = v => Math.round((Number(v) || 0) * 100) / 100

// 'YYYY-MM-DD' — haqiqiy sanami (2026-02-31 kabilar o'tmaydi)
function sanaKalitTogri(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

// Ledger: sotuvning nomi (qo'lda kiritilgan qarz, nasiya yoki oddiy sotuv)
function sotuvTavsifi(s) {
  if (s.qolda_qarz) return s.comment ? `Qarz kiritildi — ${s.comment}` : 'Qarz kiritildi'
  if (s.nasiya_no) return `Nasiya shartnoma №${s.nasiya_no}`
  return `#KRM-${String(s.doc_number ?? s.id).padStart(5, '0')} — Sotuv`
}

class ClientController {

  getAll = async (req, res) => {
    const { search, active, page = 1, limit = 100 } = req.query
    const where = {}
    if (active !== undefined && active !== 'all') where.active = active === 'true'
    if (search) {
      const pas = normPasport(search)
      where[Op.or] = [
        { name:  { [Op.like]: `%${search}%` } },
        { phone: { [Op.like]: `%${search}%` } },
        { code:  { [Op.like]: `%${search}%` } },
        // Pasport / JSHSHIR bo'yicha ham topiladi (bo'sh joy, kichik harf farq qilmaydi)
        ...(pas && pas.length >= 4 ? [{ passport: { [Op.like]: `%${pas}%` } }, { pinfl: { [Op.like]: `%${pas}%` } }] : []),
      ]
    }
    const offset = (Number(page) - 1) * Number(limit)
    const { count, rows } = await ClientModel.findAndCountAll({
      where, order: [['name', 'ASC']], limit: Number(limit), offset,
    })
    res.json({ total: count, data: rows })
  }

  getById = async (req, res) => {
    const client = await ClientModel.findByPk(req.params.id)
    if (!client) throw new HttpException(404, 'Topilmadi')
    res.json(client)
  }

  getHistory = async (req, res) => {
    const { page = 1, limit = 30 } = req.query
    const offset = (Number(page) - 1) * Number(limit)
    const { count, rows } = await SaleModel.findAndCountAll({
      where:   { client_id: req.params.id, status: 'completed', qolda_qarz: false },
      order:   [['date', 'DESC']],
      limit:   Number(limit),
      offset,
      include: [{ model: SaleItemModel, as: 'items', attributes: ['id'] }],
    })
    res.json({ total: count, data: rows })
  }

  // Full ledger: all sales + debt payments for a client
  getLedger = async (req, res) => {
    const id = Number(req.params.id)
    const client = await ClientModel.findByPk(id)
    if (!client) throw new HttpException(404, 'Topilmadi')

    // Sales (debit entries)
    const sales = await SaleModel.findAll({
      where:   { client_id: id },
      order:   [['date', 'ASC']],
      include: [{ model: SaleItemModel, as: 'items', attributes: ['id'] }],
    })

    // Debt payment cash transactions (credit entries)
    const payments = await CashTransactionModel.findAll({
      where: { client_id: id, type: 'debt_payment' },
      order: [['date', 'ASC']],
    })

    // Balans hisobiga kiradigan sotuvlar. Bekor qilingan sotuv odatda
    // chiqariladi (unga qilingan to'lovlar mijoz foydasiga qoladi). Lekin
    // QAYTARISH orqali to'liq yopilgan qarzli sotuvda mijoz to'lagan pul
    // naqd qaytarilgan — u sotuv hisobda qolmasa, to'lovlari "ortiqcha"
    // bo'lib ko'rinib, balans noto'g'ri to'g'rilanib qolardi.
    const hisobda = s => s.status !== 'cancelled'
      || (Number(s.returned_sum) > 0
          && Number(s.debt_sum) - Number(s.debt_paid || 0) <= 0.005)

    // Merge and sort by date
    const entries = []
    for (const s of sales) {
      const qoldi = s.status === 'cancelled' ? 0 : r2(Number(s.debt_sum) - Number(s.debt_paid || 0))
      entries.push({
        id:           `sale-${s.id}`,
        // 'qarz' — qo'lda kiritilgan qarz (sotuv emas, tovarsiz)
        type:         s.qolda_qarz ? 'qarz' : 'sale',
        date:         s.date,
        description:  sotuvTavsifi(s),
        payment_type: s.qolda_qarz ? null : s.payment_type,
        debit:        Number(s.total_sum) || 0,
        credit:       Number(s.paid_sum)  || 0,
        debt:         Number(s.debt_sum)  || 0,
        status:       s.status,
        hisobda:      hisobda(s),
        items_count:  s.items?.length ?? 0,
        sale_id:      s.id,
        // Qarzi qolgan bo'lsa — qancha va qachongacha to'lashi kerak
        qoldi:        qoldi > 0.005 ? qoldi : 0,
        due_date:     s.due_date ? String(s.due_date).slice(0, 10) : null,
        nasiya:       Number(s.installment_months) > 0,
        // Qo'lda kiritilgan qarzni o'chirish mumkin — unga hali to'lov yozilmagan bo'lsa
        ochirsa_boladi: !!s.qolda_qarz && s.status !== 'cancelled' && Number(s.debt_paid || 0) <= 0.005,
      })
    }
    for (const p of payments) {
      entries.push({
        id:           `pay-${p.id}`,
        type:         'payment',
        date:         p.date,
        description:  p.description || "Qarz to'lovi",
        payment_type: p.payment_type,
        debit:        0,
        credit:       Number(p.amount) || 0,
        debt:         0,
        status:       'completed',
        items_count:  0,
      })
    }

    entries.sort((a, b) => new Date(a.date) - new Date(b.date))

    // Compute running balance (negative = owes)
    let running = 0
    for (const e of entries) {
      if (e.type !== 'payment' && !e.hisobda) {
        e.running_balance = running
        continue
      }
      if (e.type !== 'payment') {
        running -= e.debt  // on credit portion only
      } else {
        running += e.credit
      }
      e.running_balance = running
    }

    // Recompute balance from DB to be authoritative
    const totalDebt = sales
      .filter(hisobda)
      .reduce((s, x) => s + (Number(x.debt_sum) || 0), 0)
    const totalPaid = payments.reduce((s, x) => s + (Number(x.amount) || 0), 0)
    const computedBalance = totalPaid - totalDebt

    // Sync if diverged
    if (Math.round(computedBalance) !== Math.round(Number(client.balance))) {
      await client.update({ balance: computedBalance })
      client.balance = computedBalance
    }

    res.json({
      client:  client,
      entries: entries.reverse(), // newest first
      // Qo'lda kiritilgan qarz sotuv emas — "Jami sotuv"ga qo'shilmaydi
      totalSales:   sales.filter(s => s.status !== 'cancelled' && !s.qolda_qarz).reduce((s, x) => s + (Number(x.total_sum) || 0), 0),
      totalQarzKiritilgan: sales.filter(s => s.status !== 'cancelled' && s.qolda_qarz).reduce((s, x) => s + (Number(x.debt_sum) || 0), 0),
      totalPaid,
      totalDebt,
      balance: computedBalance,
    })
  }

  create = async (req, res) => {
    const count = await ClientModel.count()
    const code  = `C-${String(count + 1).padStart(4, '0')}`
    const body  = { ...req.body }
    await pasportTekshir(body)
    const client = await ClientModel.create({ ...body, code })
    res.status(201).json(client)
  }

  update = async (req, res) => {
    const client = await ClientModel.findByPk(req.params.id)
    if (!client) throw new HttpException(404, 'Topilmadi')
    const body = { ...req.body }
    await pasportTekshir(body, client.id)
    await client.update(body)
    res.json(client)
  }

  /**
   * POST /api/v1/clients/:id/debt — mijozga qarz qo'shish (qo'lda).
   *
   * Tizimdan tashqaridagi qarz uchun: daftardagi eski qarz, tovar
   * avval qarzga berilgan va h.k. Body: { amount, due_date?, date?, comment? }
   *
   * `sale` jadvaliga `qolda_qarz = 1` bilan yoziladi — Qarzdorlar
   * (muddat bo'yicha), to'lov taqsimoti, bot eslatmalari va hisob varag'i
   * shu jadvaldan ishlaydi. Kassa reyestri va kassa harakati YOZILMAYDI:
   * pul kirmagan, tovar chiqmagan — tushum va foyda hisobotlari o'zgarmaydi.
   */
  qarzQosh = async (req, res) => {
    const client = await ClientModel.findByPk(req.params.id)
    if (!client) throw new HttpException(404, 'Mijoz topilmadi')

    const amount = r2(req.body.amount)
    if (!(amount > 0)) throw new HttpException(400, 'Qarz summasini kiriting')
    if (amount > 100_000_000_000) throw new HttpException(400, 'Summa juda katta')

    const due = req.body.due_date ? String(req.body.due_date).slice(0, 10) : null
    if (due && !sanaKalitTogri(due)) throw new HttpException(400, "To'lash muddati noto'g'ri")

    // Qarz qachon olingan — bugun bo'lsa hozirgi vaqt, o'tgan kun bo'lsa o'sha kun
    // (do'kon vaqti, UTC+5)
    const bugun = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10)
    let date = new Date()
    let sanaKey = bugun
    if (req.body.date) {
      const k = String(req.body.date).slice(0, 10)
      if (!sanaKalitTogri(k)) throw new HttpException(400, "Sana noto'g'ri")
      if (k > bugun) throw new HttpException(400, "Kelajakdagi sana bo'lmaydi")
      if (k < bugun) date = new Date(`${k}T12:00:00+05:00`)
      sanaKey = k
    }
    if (due && due < sanaKey) {
      throw new HttpException(400, "To'lash muddati qarz olingan sanadan oldin bo'lmaydi")
    }

    const comment = String(req.body.comment || '').trim().slice(0, 300) || null

    let sale
    await sequelize.transaction(async (t) => {
      sale = await SaleModel.create({
        doc_number:   null,
        date,
        client_id:    client.id,
        payment_type: 'Qarz',
        total_sum:    amount,
        paid_sum:     0,
        debt_sum:     amount,
        debt_paid:    0,
        due_date:     due,
        cashier_id:   req.currentUser?.id ?? null,
        status:       'completed',
        comment,
        qolda_qarz:   true,
      }, { transaction: t })
      await client.update({ balance: r2(Number(client.balance) - amount) }, { transaction: t })
    })

    res.status(201).json({ client, sale_id: sale.id, message: "Qarz qo'shildi" })
  }

  /**
   * DELETE /api/v1/clients/:id/debt/:saleId — xato kiritilgan qarzni o'chirish.
   * Faqat qo'lda kiritilgan va hali to'lov yozilmagan qarz. Yozuv
   * o'chmaydi — "bekor qilingan" bo'lib hisob varag'ida qoladi.
   */
  qarzOchir = async (req, res) => {
    const client = await ClientModel.findByPk(req.params.id)
    if (!client) throw new HttpException(404, 'Mijoz topilmadi')
    const sale = await SaleModel.findOne({ where: { id: req.params.saleId, client_id: client.id } })
    if (!sale || !sale.qolda_qarz) throw new HttpException(404, "Qo'lda kiritilgan qarz topilmadi")
    if (sale.status === 'cancelled') throw new HttpException(400, "Bu qarz allaqachon o'chirilgan")
    if (Number(sale.debt_paid) > 0.005) {
      throw new HttpException(400, "Bu qarzga to'lov yozilgan — o'chirib bo'lmaydi")
    }

    await sequelize.transaction(async (t) => {
      await sale.update({ status: 'cancelled' }, { transaction: t })
      await client.update({ balance: r2(Number(client.balance) + Number(sale.debt_sum)) }, { transaction: t })
    })
    res.json({ client, message: "Qarz o'chirildi" })
  }

  remove = async (req, res) => {
    const client = await ClientModel.findByPk(req.params.id)
    if (!client) throw new HttpException(404, 'Topilmadi')
    await client.destroy()
    res.json({ message: "O'chirildi" })
  }
}

module.exports = new ClientController()
module.exports.pasportTekshir = pasportTekshir
