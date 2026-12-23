const http = require('http');
const fs = require('fs');
const mysql = require('mysql2/promise');

const konfig = { host: 'localhost', port: 3306, user: 'root', password: 'root' };
let baza;

// всё, что должно быть в базе, создаём при старте
async function avtomat() {
  const temp = await mysql.createConnection(konfig);
  await temp.query('CREATE DATABASE IF NOT EXISTS dota CHARACTER SET utf8mb4');
  await temp.end();
  baza = mysql.createPool({ host: konfig.host, port: konfig.port, user: konfig.user, password: konfig.password, database: 'dota' });

  const tablitsy = [
    `CREATE TABLE IF NOT EXISTS predmety (
      id INTEGER NOT NULL PRIMARY KEY,
      imya VARCHAR(100) NOT NULL,
      kategoriya VARCHAR(50) NOT NULL,
      cena INTEGER NOT NULL,
      kartinka VARCHAR(255) NOT NULL,
      opisanie TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS polzovateli (
      email VARCHAR(100) NOT NULL PRIMARY KEY,
      imya VARCHAR(100) NOT NULL,
      parol VARCHAR(100) NOT NULL,
      rol VARCHAR(20) NOT NULL,
      balance INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS izbrannoe (
      email VARCHAR(100) NOT NULL,
      id INTEGER NOT NULL,
      PRIMARY KEY (email, id)
    )`,
    `CREATE TABLE IF NOT EXISTS korzina (
      email VARCHAR(100) NOT NULL,
      id INTEGER NOT NULL,
      kolichestvo INTEGER NOT NULL,
      PRIMARY KEY (email, id)
    )`,
    `CREATE TABLE IF NOT EXISTS zayavki (
      id BIGINT NOT NULL PRIMARY KEY,
      tip VARCHAR(20) NOT NULL,
      email VARCHAR(100) NOT NULL,
      total INTEGER NOT NULL,
      items TEXT,
      status VARCHAR(20) NOT NULL
    )`
  ];
  for (const odna of tablitsy) await baza.query(odna);

  const [skolko] = await baza.query('SELECT COUNT(*) AS c FROM polzovateli');
  if (skolko[0].c == 0) {
    await baza.query(
      'INSERT INTO polzovateli (email, imya, parol, rol, balance) VALUES' +
      " ('admin@dota.ru', 'Админ', 'admin123', 'admin', 5000)," +
      " ('player@dota.ru', 'Игрок', 'player123', 'user', 2500)"
    );
  }

  await sagruzitPredmety();
  http.createServer(priem).listen(3000, function () {
    console.log('Сайт живёт на http://localhost:3000');
  });
}

// категорию предметов в апи переводим на русский
const perevod = {
  'consumable': 'Расходники',
  'consumable;laning': 'Расходники',
  'component': 'Компоненты',
  'common': 'Обычные',
  'rare': 'Редкие',
  'epic': 'Эпические',
  'artifact': 'Артефакты',
  'secret_shop': 'Тайный магазин'
};

async function sagruzitPredmety() {
  try {
    const dannye = await (await fetch('https://api.opendota.com/api/constants/items')).json();
    for (const klyuch in dannye) {
      const p = dannye[klyuch];
      const kategoriya = perevod[p.qual];
      const cena = Number(p.cost || 0);
      if (klyuch.startsWith('recipe_') || !p.dname || !kategoriya || !cena) continue;
      let opisanie = p.notes || p.lore || '';
      if (typeof opisanie !== 'string') opisanie = '';
      await baza.query('INSERT IGNORE INTO predmety SET ?', {
        id: p.id,
        imya: p.dname,
        kategoriya: kategoriya,
        cena: cena,
        kartinka: 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/items/' + klyuch + '_lg.png',
        opisanie: opisanie.replace(/\s+/g, ' ').trim()
      });
    }
  } catch (oshibka) {
    console.log('Не смог загрузить предметы из доты, попробует при заходе на сайт.');
  }
}

// чтобы можно было await ждать тело POST запроса
function prochitati(req) {
  return new Promise(function (gotovo) {
    let telo = '';
    req.on('data', function (kusok) { telo += kusok; });
    req.on('end', function () {
      try { gotovo(JSON.parse(telo || '{}')); } catch (e) { gotovo({}); }
    });
  });
}

async function otvet(res, kod, dannye) {
  res.writeHead(kod, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(dannye || {}));
}

// полная инфа о пользователе плюс его избранное
async function poln(chel) {
  const [iz] = await baza.query('SELECT id FROM izbrannoe WHERE email = ?', [chel.email]);
  return {
    email: chel.email,
    imya: chel.imya,
    rol: chel.rol,
    balance: chel.balance,
    favorites: iz.map(function (c) { return c.id; })
  };
}

async function admLi(email) {
  const [r] = await baza.query('SELECT rol FROM polzovateli WHERE email = ?', [email || '']);
  return r.length > 0 && r[0].rol === 'admin';
}

async function priem(req, res) {
  const url = new URL(req.url, 'http://x');
  const put = url.pathname;

  try {
    // статика: три файла сайта
    const st = { '/': 'index.html', '/index.html': 'index.html', '/style.css': 'style.css', '/script.js': 'script.js' };
    const tipy = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
    if (st[put]) {
      const imi = st[put];
      res.writeHead(200, { 'content-type': tipy[imi.slice(imi.lastIndexOf('.'))] });
      res.end(fs.readFileSync(imi));
      return;
    }

    if (put.indexOf('/api/') !== 0) return otvet(res, 404, { oshibka: 'Не знаю такой адрес.' });

    const po = req.method === 'POST' ? await prochitati(req) : {};
    const kap = url.searchParams;

    if (put === '/api/predmety' && req.method === 'GET') {
      let [spisok] = await baza.query('SELECT * FROM predmety ORDER BY cena');
      if (!spisok.length) { await sagruzitPredmety(); [spisok] = await baza.query('SELECT * FROM predmety ORDER BY cena'); }
      return otvet(res, 200, { predmety: spisok });
    }

    if (put === '/api/polzovatel' && req.method === 'GET') {
      const [nashli] = await baza.query('SELECT * FROM polzovateli WHERE email = ?', [kap.get('email')]);
      return otvet(res, 200, { polzovatel: nashli.length ? await poln(nashli[0]) : null });
    }

    if (put === '/api/vojti' && req.method === 'POST') {
      const [nashli] = await baza.query('SELECT * FROM polzovateli WHERE email = ? AND parol = ?', [String(po.email || '').toLowerCase(), po.parol]);
      if (!nashli.length) return otvet(res, 200, { oshibka: 'Неправильная почта или пароль.' });
      return otvet(res, 200, { polzovatel: await poln(nashli[0]) });
    }

    if (put === '/api/registr' && req.method === 'POST') {
      const email = String(po.email || '').toLowerCase();
      const [est] = await baza.query('SELECT email FROM polzovateli WHERE email = ?', [email]);
      if (est.length) return otvet(res, 200, { oshibka: 'Такая почта уже занята.' });
      await baza.query('INSERT INTO polzovateli SET ?', {
        email: email, imya: po.imya, parol: po.parol, rol: 'user', balance: 0
      });
      const [nashli] = await baza.query('SELECT * FROM polzovateli WHERE email = ?', [email]);
      return otvet(res, 200, { polzovatel: await poln(nashli[0]) });
    }

    if (put === '/api/izbrannoe' && req.method === 'POST') {
      const [est] = await baza.query('SELECT * FROM izbrannoe WHERE email = ? AND id = ?', [po.email, po.id]);
      if (est.length) await baza.query('DELETE FROM izbrannoe WHERE email = ? AND id = ?', [po.email, po.id]);
      else await baza.query('INSERT INTO izbrannoe SET ?', { email: po.email, id: po.id });
      const [chel] = await baza.query('SELECT * FROM polzovateli WHERE email = ?', [po.email]);
      return otvet(res, 200, { favorites: await poln(chel[0]).then(function (p) { return p.favorites; }) });
    }

    if (put === '/api/korzina' && req.method === 'GET') {
      const [spisok] = await baza.query(
        'SELECT k.id, k.kolichestvo, p.imya, p.cena FROM korzina k JOIN predmety p ON p.id = k.id' +
        ' WHERE k.email = ? ORDER BY cena', [kap.get('email')]);
      return otvet(res, 200, { spisok: spisok });
    }

    if (put === '/api/korzina' && req.method === 'POST') {
      const [est] = await baza.query('SELECT kolichestvo FROM korzina WHERE email = ? AND id = ?', [po.email, po.id]);
      const novoe = (est.length ? est[0].kolichestvo : 0) + Number(po.chislo);
      if (novoe <= 0) await baza.query('DELETE FROM korzina WHERE email = ? AND id = ?', [po.email, po.id]);
      else await baza.query('INSERT INTO korzina SET ? ON DUPLICATE KEY UPDATE kolichestvo = ?', [
        { email: po.email, id: po.id, kolichestvo: novoe }, novoe
      ]);
      return otvet(res, 200, { ok: 1 });
    }

    if (put === '/api/zakaz' && req.method === 'POST') {
      const [shmotki] = await baza.query(
        'SELECT k.id, k.kolichestvo, p.cena FROM korzina k JOIN predmety p ON p.id = k.id WHERE k.email = ?',
        [po.email]);
      if (!shmotki.length) return otvet(res, 200, { oshibka: 'Корзина пустая.' });
      let vsego = 0, spisok = {};
      shmotki.forEach(function (t) {
        vsego += t.cena * t.kolichestvo;
        spisok[t.id] = t.kolichestvo;
      });
      await baza.query('INSERT INTO zayavki SET ?', {
        id: Date.now(), tip: 'zakaz', email: po.email,
        total: vsego, items: JSON.stringify(spisok), status: 'pending'
      });
      await baza.query('DELETE FROM korzina WHERE email = ?', [po.email]);
      return otvet(res, 200, { ok: 1 });
    }

    if (put === '/api/zayavka' && req.method === 'POST') {
      await baza.query('INSERT INTO zayavki SET ?', {
        id: Date.now(), tip: 'popolnenie', email: po.email, total: po.total, items: null, status: 'pending'
      });
      return otvet(res, 200, { ok: 1 });
    }

    if (put === '/api/zayavki' && req.method === 'GET') {
      if (kap.get('admin')) {
        if (!(await admLi(kap.get('admin')))) return otvet(res, 200, { oshibka: 'Сюда может смотреть только админ.' });
        const [vse] = await baza.query(
          'SELECT z.*, (SELECT imya FROM polzovateli WHERE email = z.email) AS imya FROM zayavki z ORDER BY id');
        vse.forEach(function (z) { try { z.items = z.items ? JSON.parse(z.items) : null; } catch (e) { z.items = null; } });
        return otvet(res, 200, { spisok: vse, admin: 1 });
      }
      const [moi] = await baza.query(
        'SELECT z.*, (SELECT imya FROM polzovateli WHERE email = z.email) AS imya FROM zayavki z WHERE email = ? ORDER BY id',
        [kap.get('email')]);
      moi.forEach(function (z) { try { z.items = z.items ? JSON.parse(z.items) : null; } catch (e) { z.items = null; } });
      return otvet(res, 200, { spisok: moi });
    }

    if (put === '/api/odobrit' && req.method === 'POST') {
      if (!(await admLi(po.email))) return otvet(res, 200, { oshibka: 'Отклонять и одобрять может только админ.' });
      const [z] = await baza.query('SELECT * FROM zayavki WHERE id = ?', [po.id]);
      if (!z.length || z[0].status !== 'pending') return otvet(res, 200, { oshibka: 'Заявку уже обработали.' });
      const [chel] = await baza.query('SELECT * FROM polzovateli WHERE email = ?', [z[0].email]);
      let balans = chel[0].balance;
      if (z[0].tip === 'zakaz') {
        if (balans < z[0].total) return otvet(res, 200, { oshibka: 'У него не хватает золота на балансе.' });
        balans -= z[0].total;
      } else balans += z[0].total;
      await baza.query('UPDATE polzovateli SET balance = ? WHERE email = ?', [balans, z[0].email]);
      await baza.query("UPDATE zayavki SET status = 'approved' WHERE id = ?", [po.id]);
      return otvet(res, 200, { ok: 1 });
    }

    if (put === '/api/otklonit' && req.method === 'POST') {
      if (!(await admLi(po.email))) return otvet(res, 200, { oshibka: 'Отклонять и одобрять может только админ.' });
      await baza.query("UPDATE zayavki SET status = 'rejected' WHERE id = ?", [po.id]);
      return otvet(res, 200, { ok: 1 });
    }

    return otvet(res, 200, { oshibka: 'Не знаю такой запрос.' });
  } catch (oshibka) {
    console.log(oshibka);
    return otvet(res, 500, { oshibka: 'Сервер споткнулся, смотри консоль.' });
  }
}

avtrom();
function avtrom() {
  avtomat().catch(function (oshibka) {
    console.log('Не смог подключиться к базе. Мускул запущен? Сервис MySQL80.');
    console.log(oshibka.message);
    console.log('Попробую ещё раз через 5 секунд.');
    setTimeout(avtrom, 5000);
  });
}
