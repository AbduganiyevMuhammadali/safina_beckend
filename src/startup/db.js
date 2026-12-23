const db = require('../db/db-sequelize');
// let migration = require('./migration');

module.exports = async function(){
    await db.authenticate();
    console.log('Baza bilan aloqa ulandi');

    const migrations = [
        ['purchase_item',    'sold_qty',          'DECIMAL(15,3) NOT NULL DEFAULT 0'],
        ['sale_item',        'cost_price',         'DECIMAL(15,2) NOT NULL DEFAULT 0'],
        ['product_register', 'purchase_item_id',   'INT NULL DEFAULT NULL'],
        ['purchase',         'supplier_id',        'INT NULL DEFAULT NULL'],
        ['purchase',         'paid_sum',           'DECIMAL(18,2) NOT NULL DEFAULT 0'],
        // Yorliqlar chop etilganmi — tezkor kiritish tarixida ko'rsatiladi,
        // shunda qaysi hujjatga yorliq bosilgani esdan chiqmaydi
        ['purchase',         'labels_printed_at',  'DATETIME NULL DEFAULT NULL'],
        ['purchase',         'labels_printed_by',  'INT NULL DEFAULT NULL'],
        // USD / exchange_rate columns
        ['sale',             'exchange_rate',      'DECIMAL(12,2) NOT NULL DEFAULT 0'],
        ['sale',             'total_usd',          'DECIMAL(15,4) NOT NULL DEFAULT 0'],
        ['sale',             'discount_usd',       'DECIMAL(15,4) NOT NULL DEFAULT 0'],
        ['sale',             'paid_usd',           'DECIMAL(15,4) NOT NULL DEFAULT 0'],
        ['sale',             'debt_usd',           'DECIMAL(15,4) NOT NULL DEFAULT 0'],
        ['sale_item',        'price_usd',          'DECIMAL(15,4) NOT NULL DEFAULT 0'],
        ['sale_item',        'total_usd',          'DECIMAL(15,4) NOT NULL DEFAULT 0'],
        ['kassa_register',   'exchange_rate',      'DECIMAL(12,2) NOT NULL DEFAULT 0'],
        ['kassa_register',   'total_usd',          'DECIMAL(15,4) NOT NULL DEFAULT 0'],
        ['cash_transaction', 'exchange_rate',      'DECIMAL(12,2) NOT NULL DEFAULT 0'],
        ['cash_transaction', 'amount_usd',         'DECIMAL(15,4) NOT NULL DEFAULT 0'],
        // Qarz muddati — har sotuvga alohida. Mijozda bir necha qarz
        // bo'lsa, har birining o'z to'lash sanasi bo'ladi.
        ['sale',             'due_date',           'DATE NULL DEFAULT NULL'],
        // Mijoz CRM maydonlari
        ['client',           'status',             "VARCHAR(20) NOT NULL DEFAULT 'faol'"],
        ['client',           'tags',               'TEXT DEFAULT NULL'],
        // Bot: kunlik xabar soati (har chat o'zi tanlaydi)
        ['bot_link',         'daily_hour',         'INT NOT NULL DEFAULT 21'],
        ['bot_link',         'chat_username',      'VARCHAR(100) DEFAULT NULL'],
        ['bot_link',         'created_by_name',    'VARCHAR(100) DEFAULT NULL'],
        // Qisman qaytarish: shu satrdan qancha qaytarilgani
        ['sale_item',        'returned_qty',       'DECIMAL(15,3) NOT NULL DEFAULT 0'],
        // Sotuvdan jami qaytarilgan summa (chegirma hisobga olingan)
        ['sale',             'returned_sum',       'DECIMAL(18,2) NOT NULL DEFAULT 0'],
        // Qarzga yozilgan to'lovlar (qolgan qarz = debt_sum − debt_paid)
        ['sale',             'debt_paid',          'DECIMAL(18,2) NOT NULL DEFAULT 0'],
        // Nasiya (muddatli to'lov)
        ['sale',             'installment_months', 'INT NULL DEFAULT NULL'],
        ['sale',             'installment_percent','DECIMAL(7,3) NULL DEFAULT NULL'],
        ['sale',             'installment_markup', 'DECIMAL(18,2) NOT NULL DEFAULT 0'],
        ['sale',             'installment_base',   'DECIMAL(18,2) NOT NULL DEFAULT 0'],
        // Nasiya shartnomasi raqami — chek raqamidan alohida ketma-ketlik
        ['sale',             'nasiya_no',          'INT NULL DEFAULT NULL'],
        // Mijozga qo'lda kiritilgan qarz (sotuv emas) — sale.model'ga qarang
        ['sale',             'qolda_qarz',         'TINYINT(1) NOT NULL DEFAULT 0'],
        ['sale_item',        'base_price',         'DECIMAL(15,2) NULL DEFAULT NULL'],
        // Mijoz pasporti va JSHSHIR — nasiya shartnomasi va kredit tarixi
        ['client',           'passport',           'VARCHAR(20) NULL DEFAULT NULL'],
        ['client',           'pinfl',              'VARCHAR(14) NULL DEFAULT NULL'],
        // Dollardagi tovar: kelish narxi ($). Sotuv narxi $ — retail_price_usd
        ['product',          'cost_price_usd',     'DECIMAL(15,4) NOT NULL DEFAULT 0'],
        // Nasiya narx kartochkasi qachon chop etilgan va qaysi narx bilan.
        // `imzo` — kartadagi oylik to'lovlar izi: narx yoki nasiya foizi
        // o'zgarsa mos kelmay qoladi va tovar "chop etilmagan"ga qaytadi
        ['product',          'nasiya_chop_at',     'DATETIME NULL DEFAULT NULL'],
        ['product',          'nasiya_chop_narx',   'DECIMAL(15,2) NULL DEFAULT NULL'],
        ['product',          'nasiya_chop_imzo',   'VARCHAR(40) NULL DEFAULT NULL'],
        // Yetkazuvchi: hisob valyutasi va dollardagi balans
        ['supplier',         'currency',           "VARCHAR(10) NOT NULL DEFAULT 'UZS'"],
        ['supplier',         'balance_usd',        'DECIMAL(18,4) NOT NULL DEFAULT 0'],
    ];

    // Yetkazuvchi bilan qo'lda kiritiladigan qarz va kassadan tashqari to'lov
    await db.query(`
      CREATE TABLE IF NOT EXISTS \`supplier_entry\` (
        \`id\`            INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`supplier_id\`   INT NOT NULL,
        \`date\`          DATETIME NOT NULL,
        \`type\`          ENUM('qarz','tolov') NOT NULL,
        \`amount\`        DECIMAL(18,2) NOT NULL DEFAULT 0,
        \`amount_usd\`    DECIMAL(15,4) NOT NULL DEFAULT 0,
        \`exchange_rate\` DECIMAL(12,2) NOT NULL DEFAULT 0,
        \`comment\`       TEXT NULL,
        \`created_by\`    INT NULL,
        \`created_at\`    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\`    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_se_supplier\` (\`supplier_id\`, \`date\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Nasiya grafigi — har oy uchun bitta satr
    await db.query(`
      CREATE TABLE IF NOT EXISTS \`sale_installment\` (
        \`id\`         INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`sale_id\`    INT NOT NULL,
        \`client_id\`  INT DEFAULT NULL,
        \`no\`         INT NOT NULL,
        \`due_date\`   DATE NOT NULL,
        \`amount\`     DECIMAL(18,2) NOT NULL DEFAULT 0,
        \`paid\`       DECIMAL(18,2) NOT NULL DEFAULT 0,
        \`paid_at\`    DATETIME DEFAULT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_inst_sale\` (\`sale_id\`, \`no\`),
        INDEX \`idx_inst_client_due\` (\`client_id\`, \`due_date\`),
        INDEX \`idx_inst_due\` (\`due_date\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Qarz to'lovining qaysi sotuvga yozilgani (shartnoma to'lovlari tarixi)
    await db.query(`
      CREATE TABLE IF NOT EXISTS \`sale_payment\` (
        \`id\`                  INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`sale_id\`             INT NOT NULL,
        \`client_id\`           INT DEFAULT NULL,
        \`cash_transaction_id\` INT DEFAULT NULL,
        \`date\`                DATETIME DEFAULT NULL,
        \`amount\`              DECIMAL(18,2) NOT NULL DEFAULT 0,
        \`payment_type\`        VARCHAR(20) DEFAULT NULL,
        \`cashier_name\`        VARCHAR(100) DEFAULT NULL,
        \`created_at\`          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\`          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_sp_sale\` (\`sale_id\`),
        INDEX \`idx_sp_client\` (\`client_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // supplier jadvalini yaratish (mavjud bo'lmasa)
    await db.query(`
      CREATE TABLE IF NOT EXISTS \`supplier\` (
        \`id\`         INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`code\`       VARCHAR(30)  DEFAULT NULL,
        \`name\`       VARCHAR(200) NOT NULL,
        \`phone\`      VARCHAR(30)  DEFAULT NULL,
        \`address\`    TEXT         DEFAULT NULL,
        \`balance\`    DECIMAL(18,2) NOT NULL DEFAULT 0,
        \`comment\`    TEXT         DEFAULT NULL,
        \`active\`     TINYINT(1)   NOT NULL DEFAULT 1,
        \`created_at\` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    // Inventarizatsiya jadvallari
    await db.query(`
      CREATE TABLE IF NOT EXISTS \`inventory\` (
        \`id\`             INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`doc_number\`     INT NOT NULL,
        \`date\`           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`warehouse\`      VARCHAR(100) DEFAULT 'Asosiy ombor',
        \`comment\`        TEXT DEFAULT NULL,
        \`status\`         ENUM('draft','finished','cancelled') NOT NULL DEFAULT 'draft',
        \`total_expected\` DECIMAL(15,3) NOT NULL DEFAULT 0,
        \`total_counted\`  DECIMAL(15,3) NOT NULL DEFAULT 0,
        \`total_diff_sum\` DECIMAL(18,2) NOT NULL DEFAULT 0,
        \`created_by\`     INT DEFAULT NULL,
        \`finished_at\`    DATETIME DEFAULT NULL,
        \`created_at\`     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\`     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS \`inventory_item\` (
        \`id\`           INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`inventory_id\` INT NOT NULL,
        \`product_id\`   INT DEFAULT NULL,
        \`product_name\` VARCHAR(200) NOT NULL,
        \`barcode\`      VARCHAR(100) DEFAULT NULL,
        \`expected_qty\` DECIMAL(15,3) NOT NULL DEFAULT 0,
        \`counted_qty\`  DECIMAL(15,3) NOT NULL DEFAULT 0,
        \`cost_price\`   DECIMAL(15,2) NOT NULL DEFAULT 0,
        \`is_extra\`     TINYINT(1) NOT NULL DEFAULT 0,
        \`scanned_at\`   DATETIME DEFAULT NULL,
        \`created_at\`   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\`   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_inv\` (\`inventory_id\`),
        INDEX \`idx_inv_barcode\` (\`inventory_id\`, \`barcode\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    for (const [table, col, def] of migrations) {
        try {
            await db.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` ${def}`);
            console.log(`${table}.${col} qoshildi`);
        } catch { /* already exists */ }
    }

    // Eski nasiya to'lovlari kassada "nasiya" turi bilan belgilansin
    // (ilgari hammasi oddiy "qarz to'lovi" bo'lib yozilardi). Takror
    // ishga tushsa hech narsa o'zgarmaydi.
    try {
        const [r] = await db.query(`
          UPDATE cash_transaction ct SET ct.reference_type = 'nasiya'
          WHERE ct.type = 'debt_payment' AND (ct.reference_type IS NULL OR ct.reference_type = 'sale')
            AND EXISTS (SELECT 1 FROM sale_payment sp JOIN sale s ON s.id = sp.sale_id
                        WHERE sp.cash_transaction_id = ct.id AND s.installment_months > 0)`);
        if (r?.affectedRows) console.log(`kassa: ${r.affectedRows} ta to'lov "nasiya" deb belgilandi`);
    } catch (e) { console.log('kassa nasiya belgisi:', e.message); }

    // Indekslar — mahsulot ko'payganda sotuv sahifasi sekinlashmasligi uchun.
    // `product.name` bo'yicha indekssiz har so'rovda butun jadval saralanardi
    // (Table scan + Sort). Mavjud bo'lsa xato beradi, uni e'tiborsiz qoldiramiz.
    const indexes = [
        ['product',          'idx_product_name',      '(`name`)'],
        ['product',          'idx_product_active',    '(`active`)'],
        // Mahsulotlar sahifasi doim `name` bo'yicha saralaydi va ko'pincha
        // kategoriya bo'yicha filtrlaydi. Birgalikda indeks bo'lmasa MySQL
        // filtrlangan satrlarni alohida saralashga majbur (filesort).
        ['product',          'idx_product_cat_name',  '(`category`, `name`)'],
        ['product',          'idx_product_active_name','(`active`, `is_folder`, `name`)'],
        // Kod/brend bo'yicha prefiks qidiruv uchun
        ['product',          'idx_product_code',      '(`code`)'],
        ['product',          'idx_product_brand',     '(`brand`)'],
        // Kam qolgan tovar sanog'i (sidebar badge) har sahifada chaqiriladi
        ['product',          'idx_product_lowstock',  '(`active`, `is_folder`, `min_qty`)'],
        ['purchase_item',    'idx_pi_prod_sold',      '(`product_id`, `sold_qty`)'],
        // FIFO: ochiq partiyani eng eskisidan qidirish
        ['purchase_item',    'idx_pi_prod_stock',     '(`product_id`, `stock_qty`, `id`)'],
        ['product_register', 'idx_pr_sale',           '(`sale_id`)'],
        // Qarzdorlar ro'yxati: muddati kelganlarni tez topish uchun
        ['sale',             'idx_sale_due',          '(`due_date`, `debt_sum`)'],
        ['sale',             'idx_sale_client_debt',  '(`client_id`, `debt_sum`)'],
        ['sale',             'idx_sale_date',         '(`date`)'],
        ['sale_item',        'idx_si_sale',           '(`sale_id`)'],
        ['kassa_register',   'idx_kr_date',           '(`date`)'],
        ['product_register', 'idx_pr_date',           '(`date`)'],
        ['product_register', 'idx_pr_pitem',          '(`purchase_item_id`)'],
        ['cash_transaction', 'idx_ct_date',           '(`date`)'],
        // Nasiya shartnomalari ro'yxati
        ['sale',             'idx_sale_installment',  '(`installment_months`, `status`)'],
    ];
    for (const [table, name, cols] of indexes) {
        try {
            await db.query(`ALTER TABLE \`${table}\` ADD INDEX \`${name}\` ${cols}`);
            console.log(`${table}.${name} indeksi qoshildi`);
        } catch { /* already exists */ }
    }

    // Shartnoma raqami takrorlanmasin (NULL — nasiyasiz sotuvlar — cheklanmaydi)
    try {
        await db.query('ALTER TABLE `sale` ADD UNIQUE INDEX `uq_sale_nasiya_no` (`nasiya_no`)');
        console.log('sale.uq_sale_nasiya_no indeksi qoshildi');
    } catch { /* already exists */ }

    // Bitta pasport / JSHSHIR faqat bitta mijozda bo'lishi mumkin — aks
    // holda kredit tarixi ikki kishi orasida bo'linib, noto'g'ri chiqadi.
    // NULL lar cheklanmaydi (pasporti kiritilmagan mijozlar ko'p bo'ladi).
    for (const [name, col] of [['uq_client_passport', 'passport'], ['uq_client_pinfl', 'pinfl']]) {
        try {
            await db.query(`ALTER TABLE \`client\` ADD UNIQUE INDEX \`${name}\` (\`${col}\`)`);
            console.log(`client.${name} indeksi qoshildi`);
        } catch { /* already exists */ }
    }

    // Telegram bot bilan bog'lanish. Har do'kon o'z serverida, bot esa
    // bitta va umumiy — bog'lanish shu jadval orqali saqlanadi.
    await db.query(`
      CREATE TABLE IF NOT EXISTS \`bot_link\` (
        \`id\`              INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`chat_id\`         VARCHAR(40)  DEFAULT NULL,
        \`chat_name\`       VARCHAR(200) DEFAULT NULL,
        \`pair_code\`       VARCHAR(10)  DEFAULT NULL,
        \`code_expires_at\` DATETIME     DEFAULT NULL,
        \`token\`           VARCHAR(120) DEFAULT NULL,
        \`active\`          TINYINT(1)   NOT NULL DEFAULT 1,
        \`daily\`           TINYINT(1)   NOT NULL DEFAULT 1,
        \`last_seen\`       DATETIME     DEFAULT NULL,
        \`created_by\`      INT          DEFAULT NULL,
        \`created_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_bot_token\` (\`token\`),
        INDEX \`idx_bot_chat\`  (\`chat_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Mijoz bilan muloqot tarixi (CRM eslatmalari).
    // Har bir qo'ng'iroq/uchrashuv/va'da shu yerga yoziladi — qarz
    // undirishda kim nima degani esdan chiqmasin.
    await db.query(`
      CREATE TABLE IF NOT EXISTS \`client_note\` (
        \`id\`         INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`client_id\`  INT NOT NULL,
        \`text\`       TEXT NOT NULL,
        \`kind\`       VARCHAR(20) NOT NULL DEFAULT 'izoh',
        \`remind_at\`  DATE DEFAULT NULL,
        \`done\`       TINYINT(1) NOT NULL DEFAULT 0,
        \`user_id\`    INT DEFAULT NULL,
        \`user_name\`  VARCHAR(100) DEFAULT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_note_client\` (\`client_id\`, \`created_at\`),
        INDEX \`idx_note_remind\` (\`remind_at\`, \`done\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Qoldiq "surat"lari (snapshot) — ommaviy o'zgarishdan oldin qoldiqlar
    // shu jadvalga nusxalanadi va kerak bo'lsa bir buyruq bilan qaytariladi
    try {
        await require('../utils/stockGuard.utils').ensureTable();
    } catch (e) {
        console.log('stock_snapshot jadvali yaratilmadi:', e.message);
    }

    // Bir martalik tuzatishlar. Bajarilgani `app_setting` da belgilanadi —
    // aks holda har server ishga tushganda takrorlanib, foydalanuvchi qo'lda
    // o'zgartirgan holatni bekor qilib yuborardi.
    // Nasiya shartnomalari ilgari chek raqami bilan yurardi. Endi o'z
    // raqami bor: amaldagi (bekor qilinmagan) shartnomalar sanasi bo'yicha
    // 1, 2, 3… bo'lib raqamlanadi. Kassadagi oldindan to'lov yozuvlari ham
    // yangi raqamga o'tadi.
    await runOnce(db, 'nasiya_no_v1', async () => {
        const [[{ m }]] = await db.query('SELECT COALESCE(MAX(`nasiya_no`), 0) m FROM `sale`');
        const [rows] = await db.query(`
          SELECT id FROM \`sale\`
           WHERE installment_months > 0 AND status <> 'cancelled' AND nasiya_no IS NULL
           ORDER BY \`date\`, id`);
        let n = Number(m) || 0;
        for (const r of rows) {
            n++;
            await db.query('UPDATE `sale` SET `nasiya_no` = ? WHERE id = ?', { replacements: [n, r.id] });
            await db.query(`
              UPDATE cash_transaction SET description = ?
               WHERE reference_type = 'sale_prepay' AND reference_id = ?`,
              { replacements: [`Nasiya shartnoma №${n} — oldindan to'lov`, r.id] });
        }
        console.log(`nasiya_no: ${rows.length} ta shartnoma raqamlandi`);
    });

    await runOnce(db, 'backfill_labels_printed_v1', async () => {
        // Bu funksiya qo'shilgunga qadar yaratilgan tezkor kiritish
        // hujjatlariga yorliq allaqachon chop etilgan deb hisoblaymiz —
        // amalda ular bosilib, tovarga yopishtirilgan.
        const [res] = await db.query(`
          UPDATE \`purchase\`
             SET \`labels_printed_at\` = \`date\`,
                 \`labels_printed_by\` = \`created_by\`
           WHERE \`comment\` LIKE '%qoldiq%'
             AND \`labels_printed_at\` IS NULL
        `);
        console.log(`labels_printed belgilandi: ${res?.affectedRows ?? 0} ta hujjat`);
    });
}

// Bir martalik vazifani bajaradi va bajarilganini yozib qo'yadi
async function runOnce(db, key, fn) {
    try {
        await db.query(`
          CREATE TABLE IF NOT EXISTS \`app_setting\` (
            \`id\`         INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            \`key\`        VARCHAR(100) NOT NULL UNIQUE,
            \`value\`      TEXT DEFAULT NULL,
            \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        `);

        const [rows] = await db.query(
          'SELECT `value` FROM `app_setting` WHERE `key` = ? LIMIT 1', { replacements: [key] }
        );
        if (rows.length) return;          // allaqachon bajarilgan

        await fn();

        await db.query(
          'INSERT INTO `app_setting` (`key`, `value`) VALUES (?, ?)',
          { replacements: [key, new Date().toISOString()] }
        );
    } catch (e) {
        // Bir martalik tuzatish yiqilsa ham server ishga tushaversin
        console.log(`runOnce(${key}) xatolik:`, e.message);
    }
    // .catch(err => { Global exception hadler borligi uchun
    //     console.error('Baza bilan aloqa uzildi xatolik ->:', err);
    // });
}