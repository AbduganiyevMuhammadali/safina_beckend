/**
 * Tovar qidiruvi — so'zlarga bo'lib.
 *
 * "samsung", "televizor samsung", "samsung televizor", "sung 32" —
 * hammasi "Televizor Samsung 32" Smart" ni topishi kerak. Shuning uchun
 * so'rov so'zlarga bo'linadi va HAR BIR so'z tovarning nomi, brendi,
 * modeli, kodi va hokazolarning ISTALGAN joyidan qidiriladi (tartib
 * muhim emas). Kirillda yozilgan so'z lotinga o'girilib ham qidiriladi:
 * "самсунг" → "samsung", "телевизор" → "televizor".
 *
 * DIQQAT: frontenddagi `src/utils/qidiruv.js` bilan bir xil ishlashi
 * kerak (brauzerda filtrlanadigan ro'yxatlar uchun).
 */

// O'zbek kirill → lotin (qidiruv uchun yetarli soddalashtirish)
const KIRILL = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh',
  ъ: "'", ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya',
  ў: "o'", қ: 'q', ғ: "g'", ҳ: 'h',
}

function lotinga(s) {
  return String(s).replace(/[Ѐ-ӿ]/g, ch => {
    const t = KIRILL[ch.toLowerCase()]
    return t === undefined ? ch : t
  })
}

// LIKE ichida % va _ maxsus belgi — foydalanuvchi yozgani oddiy harf bo'lsin
function likeEsc(s) {
  return String(s).replace(/[\\%_]/g, '\\$&')
}

const MAX_SOZ = 6

/**
 * So'rov → so'zlar, har biri o'z variantlari bilan:
 *   "Самсунг 32" → [['самсунг', 'samsung'], ['32']]
 */
function qidiruvSozlari(q) {
  const toza = String(q || '')
    .replace(/[ʻʼ’‘`´]/g, "'")      // o' / g' dagi turli apostroflar
    .toLowerCase()
    .trim()
    .slice(0, 100)
  const sozlar = [...new Set(toza.split(/\s+/).filter(Boolean))].slice(0, MAX_SOZ)
  return sozlar.map(s => {
    const l = lotinga(s)
    return l !== s ? [s, l] : [s]
  })
}

/**
 * Xom SQL uchun shart: har so'z (AND) → maydonlardan birida (OR).
 *   maydonlar — masalan ['p.name', 'p.brand']
 * Qaytaradi: { sql, replacements } — so'z bo'lmasa sql = null.
 */
function sqlShart(sozlar, maydonlar, prefix = 'qs') {
  const replacements = {}
  const qismlar = sozlar.map((variantlar, i) => {
    const yoki = []
    variantlar.forEach((v, j) => {
      const k = `${prefix}${i}_${j}`
      replacements[k] = `%${likeEsc(v)}%`
      maydonlar.forEach(m => yoki.push(`${m} LIKE :${k}`))
    })
    return `(${yoki.join(' OR ')})`
  })
  return { sql: qismlar.length ? `(${qismlar.join(' AND ')})` : null, replacements }
}

/**
 * Sequelize `where` uchun shart: { [Op.and]: [ { [Op.or]: [...] }, ... ] }
 */
function sequelizeShart(sozlar, maydonlar, Op) {
  return {
    [Op.and]: sozlar.map(variantlar => ({
      [Op.or]: variantlar.flatMap(v =>
        maydonlar.map(m => ({ [m]: { [Op.like]: `%${likeEsc(v)}%` } }))),
    })),
  }
}

module.exports = { lotinga, likeEsc, qidiruvSozlari, sqlShart, sequelizeShart }
