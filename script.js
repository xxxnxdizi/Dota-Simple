const $ = function (s) { return document.querySelector(s) };

let predmety = [];
let ya = null;
let mail = sessionStorage.getItem('dotaUser') || '';
let timer;

// запрос к серверу
async function zapros(put, telo) {
  const nastroyki = telo
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(telo) }
    : {};
  try { return await (await fetch(put, nastroyki)).json(); }
  catch (e) { return { oshibka: 'Сервер не отвечает, запусти server.js.' }; }
}

function summa(chislo) {
  return Number(chislo).toLocaleString('ru-RU') + ' золота';
}

function bezgatya(text) {
  let box = document.createElement('div');
  box.textContent = text == null ? '' : text;
  return box.innerHTML;
}

function skazat(text) {
  let box = $('#yvedomlenie');
  box.textContent = text;
  box.style.display = 'block';
  clearTimeout(timer);
  timer = setTimeout(function () { box.style.display = 'none'; }, 3000);
}

const risovka = {
  tovary: function () {
    let kategoriya = $('#kategorii').value;
    let poisk = $('#poisk').value.toLowerCase().trim();
    let spisok = predmety.filter(function (p) {
      return (kategoriya === 'все' || p.kategoriya === kategoriya) &&
        (p.imya + ' ' + p.opisanie).toLowerCase().includes(poisk);
    });
    $('#shmotki').innerHTML = spisok.length
      ? spisok.map(kartochka).join('')
      : '<p class="serii">Ничего не нашлось.</p>';
  },
  izbrannoe: async function () {
    let pol = $('#izbrannoe');
    if (!ya || !ya.favorites.length) {
      pol.innerHTML = '<p class="serii">Пока ничего не добавлено в избранное.</p>';
      return;
    }
    pol.innerHTML = predmety
      .filter(function (p) { return ya.favorites.includes(p.id); })
      .map(kartochka).join('');
  },
  korzina: async function () {
    let pol = $('#korzina');
    if (!ya) {
      pol.innerHTML = '<div class="boks serii">Сначала войди в профиль.</div>';
      return;
    }
    let dannye = await zapros('/api/korzina?email=' + encodeURIComponent(mail));
    if (dannye.oshibka) {
      pol.innerHTML = '<div class="boks serii">' + bezgatya(dannye.oshibka) + '</div>';
      return;
    }
    let vsego = 0, stroki = '';
    dannye.spisok.forEach(function (t) {
      let stoit = t.cena * t.kolichestvo;
      vsego += stoit;
      stroki += '<div class="stroka"><b>' + bezgatya(t.imya) + ' × ' + t.kolichestvo + '</b>' +
        '<span><button class="knopka" data-komanda="ubit" data-id="' + t.id + '" data-chislo="-1">−</button>' +
        '<button class="knopka vtoraya" data-komanda="ubit" data-id="' + t.id + '" data-chislo="1">+</button></span>' +
        '<b>' + summa(stoit) + '</b></div>';
    });
    if (!stroki) {
      pol.innerHTML = '<div class="boks serii">Корзина пустая.</div>';
      return;
    }
    pol.innerHTML = stroki +
      '<div class="stroka"><b>Итого: ' + summa(vsego) + '</b>' +
      '<button class="knopka" data-komanda="zakaz">Оформить заказ</button></div>';
  },
  profil: async function () {
    let pol = $('#profil');
    if (!ya) {
      pol.innerHTML = '<h2>Войти или сделать профиль</h2>' +
        '<form class="forma" onsubmit="vojti(event)">' +
        '<label>Почта<input name="email" type="email" required></label>' +
        '<label>Пароль<input name="password" type="password" required></label>' +
        '<button class="knopka">Войти</button></form>' +
        '<p>Нет аккаунта? <button class="ksylka" data-komanda="registr">Зарегаться</button></p>' +
        '<p class="serii">Тест: player@dota.ru / player123<br>Админ: admin@dota.ru / admin123</p>';
      return;
    }
    let moi = await zapros('/api/zayavki?email=' + encodeURIComponent(mail));
    let stroki = (moi.spisok || []).map(function (z) {
      return '<div class="stroka">' + (z.tip === 'zakaz' ? 'Заказ' : 'Пополнение') +
        ' · ' + summa(z.total) + ' — ' + statusZayavki(z.status) + '</div>';
    }).join('') || '<p class="serii">Заявок пока нет.</p>';
    pol.innerHTML = '<h2>' + bezgatya(ya.imya) + '</h2><p>' + mail + '</p>' +
      '<p>Баланс: <b class="cena">' + summa(ya.balance) + '</b></p>' +
      '<button class="knopka" data-komanda="deneg">Попросить пополнение</button>' +
      '<h2>Мои заявки</h2>' + stroki +
      '<button class="ksylka" data-komanda="vylezt">Выйти</button>';
  },
  admin: async function () {
    let pol = $('#admin');
    if (!ya || ya.rol !== 'admin') {
      pol.innerHTML = '<div class="boks">Сюда может смотреть только админ.</div>';
      return;
    }
    let dannye = await zapros('/api/zayavki?admin=' + encodeURIComponent(mail));
    if (dannye.oshibka) {
      pol.innerHTML = '<div class="boks serii">' + bezgatya(dannye.oshibka) + '</div>';
      return;
    }
    if (!dannye.spisok.length) {
      pol.innerHTML = '<div class="boks serii">Пока нет заявок.</div>';
      return;
    }
    pol.innerHTML = dannye.spisok.map(function (z) {
      let nazvanija = '';
      for (let id in z.items || {}) {
        let p = predmety.find(function (x) { return x.id === Number(id); });
        if (p) nazvanija += bezgatya(p.imya) + ' × ' + z.items[id] + ' ';
      }
      let knopki = z.status === 'pending'
        ? '<button class="knopka" data-komanda="odobrit" data-id="' + z.id + '">Одобрить</button>' +
          '<button class="knopka vtoraya" data-komanda="otklonit" data-id="' + z.id + '">Отклонить</button>'
        : '';
      return '<div class="admboks"><h2>' + (z.tip === 'zakaz' ? 'Заказ' : 'Пополнение') +
        ' · ' + summa(z.total) + '</h2>' +
        '<p>' + bezgatya(z.imya) + ' (' + bezgatya(z.email) + ')</p>' +
        '<p>' + nazvanija + '</p>' +
        '<p class="serii">' + statusZayavki(z.status) + '</p>' + knopki + '</div>';
    }).join('');
  }
};

function perehod(imi) {
  document.querySelectorAll('.stranitsa').forEach(function (s) { s.style.display = 'none'; });
  $('#page-' + imi).style.display = 'block';
  document.querySelectorAll('.knopka-menu').forEach(function (k) {
    k.classList.toggle('active', k.dataset.page === imi);
  });
  (risovka[imi] || function () {})();
  window.scrollTo(0, 0);
}

function kartochka(p) {
  let lajknut = ya && ya.favorites.includes(p.id);
  return '<article class="kartochka">' +
    '<div class="foto"><img src="' + bezgatya(p.kartinka) + '" alt="' + bezgatya(p.imya) + '" onerror="this.remove()"></div>' +
    '<h2>' + bezgatya(p.imya) + '</h2>' +
    (p.opisanie ? '<p class="opis">' + bezgatya(p.opisanie) + '</p>' : '') +
    '<p>' +
    '<button class="serdce ' + (lajknut ? 'dobil' : '') + '" data-komanda="lajk" data-id="' + p.id + '">' +
    (lajknut ? '♥' : '♡') + '</button>' +
    ' <b class="cena">' + summa(p.cena) + '</b>' +
    ' <button class="knopka" data-komanda="vkorzinu" data-id="' + p.id + '">В корзину</button>' +
    '</p></article>';
}

async function obnovitShapku() {
  let schet = 0;
  if (ya) {
    let dannye = await zapros('/api/korzina?email=' + encodeURIComponent(mail));
    (dannye.spisok || []).forEach(function (t) { schet += t.kolichestvo; });
  }
  $('#schet-korziny').textContent = schet;
  $('#schet-izbrannogo').textContent = ya ? ya.favorites.length : 0;
  $('.admin-link').style.display = ya && ya.rol === 'admin' ? 'inline-block' : 'none';
}

document.addEventListener('click', function (event) {
  let knopka = event.target.closest('[data-page]');
  if (knopka) return perehod(knopka.dataset.page);

  let el = event.target.closest('[data-komanda]');
  if (!el) return;
  let komanda = el.dataset.komanda;
  let id = Number(el.dataset.id);
  if (komanda === 'vkorzinu') vKorzinu(id);
  if (komanda === 'lajk') vIzbrannoe(id);
  if (komanda === 'ubit') ubavit(id, Number(el.dataset.chislo));
  if (komanda === 'zakaz') zakazat();
  if (komanda === 'registr') formaRegistracii();
  if (komanda === 'deneg') poprositDeneg();
  if (komanda === 'vylezt') vyjti();
  if (komanda === 'odobrit') odobrit(id);
  if (komanda === 'otklonit') otklonit(id);
});

async function vKorzinu(id) {
  if (!ya) return skazat('Сначала войди в профиль.');
  let dannye = await zapros('/api/korzina', { email: mail, id: id, chislo: 1 });
  if (dannye.oshibka) return skazat(dannye.oshibka);
  obnovitShapku();
  skazat('Добавлено в корзину.');
}

async function vIzbrannoe(id) {
  if (!ya) return skazat('Сначала войди в профиль.');
  let dannye = await zapros('/api/izbrannoe', { email: mail, id: id });
  if (dannye.favorites) {
    ya.favorites = dannye.favorites;
    obnovitShapku();
    risovka.tovary();
    risovka.izbrannoe();
  }
}

async function ubavit(id, chislo) {
  let dannye = await zapros('/api/korzina', { email: mail, id: id, chislo: chislo });
  if (dannye.oshibka) return skazat(dannye.oshibka);
  obnovitShapku();
  risovka.korzina();
}

async function zakazat() {
  if (!ya) return skazat('Сначала войди в профиль.');
  let dannye = await zapros('/api/zakaz', { email: mail });
  if (dannye.oshibka) return skazat(dannye.oshibka);
  obnovitShapku();
  risovka.korzina();
  skazat('Заказ отправлен админу.');
}

function formaRegistracii() {
  $('#profil').innerHTML = '<h2>Новый профиль</h2>' +
    '<form class="forma" onsubmit="zaregat(event)">' +
    '<label>Имя<input name="name" required></label>' +
    '<label>Почта<input name="email" type="email" required></label>' +
    '<label>Пароль<input name="password" type="password" minlength="4" required></label>' +
    '<button class="knopka">Сделать</button></form>' +
    '<button class="ksylka" onclick="risovka.profil()">Назад ко входу</button>';
}

async function vojti(event) {
  event.preventDefault();
  let dannye = new FormData(event.target);
  let rezultat = await zapros('/api/vojti', {
    email: dannye.get('email'),
    parol: dannye.get('password')
  });
  if (rezultat.oshibka) return skazat(rezultat.oshibka);
  ya = rezultat.polzovatel;
  mail = ya.email;
  sessionStorage.setItem('dotaUser', mail);
  obnovitShapku();
  risovka.profil();
}

async function zaregat(event) {
  event.preventDefault();
  let dannye = new FormData(event.target);
  let rezultat = await zapros('/api/registr', {
    imya: dannye.get('name'),
    email: dannye.get('email'),
    parol: dannye.get('password')
  });
  if (rezultat.oshibka) return skazat(rezultat.oshibka);
  ya = rezultat.polzovatel;
  mail = ya.email;
  sessionStorage.setItem('dotaUser', mail);
  obnovitShapku();
  risovka.profil();
}

function vyjti() {
  ya = null;
  sessionStorage.removeItem('dotaUser');
  obnovitShapku();
  risovka.profil();
  perehod('tovary');
}

async function poprositDeneg() {
  let chislo = Number(prompt('Сколько золота запросить?'));
  if (!Number.isInteger(chislo) || chislo < 1 || chislo > 100000) {
    return skazat('Напиши число от 1 до 100000.');
  }
  let dannye = await zapros('/api/zayavka', { email: mail, total: chislo });
  if (dannye.oshibka) return skazat(dannye.oshibka);
  risovka.profil();
}

function statusZayavki(z) {
  return z === 'pending' ? 'ждёт подтверждения' : z === 'approved' ? 'одобрено' : 'отклонено';
}

async function odobrit(id) {
  let dannye = await zapros('/api/odobrit', { id: id, email: mail });
  if (dannye.oshibka) return skazat(dannye.oshibka);
  let obnovlenie = await zapros('/api/polzovatel?email=' + encodeURIComponent(mail));
  if (obnovlenie.polzovatel) ya = obnovlenie.polzovatel;
  risovka.admin();
}

async function otklonit(id) {
  let dannye = await zapros('/api/otklonit', { id: id, email: mail });
  if (dannye.oshibka) return skazat(dannye.oshibka);
  risovka.admin();
}

$('#poisk').oninput = risovka.tovary;
$('#kategorii').onchange = risovka.tovary;

async function start() {
  let dannye = await zapros('/api/predmety');
  if (!dannye.oshibka) predmety = dannye.predmety;
  $('#status').textContent = dannye.oshibka
    ? dannye.oshibka
    : 'Загружено предметов: ' + predmety.length;
  risovka.tovary();
  if (mail) {
    let obnovlenie = await zapros('/api/polzovatel?email=' + encodeURIComponent(mail));
    if (obnovlenie.polzovatel) ya = obnovlenie.polzovatel;
    else sessionStorage.removeItem('dotaUser');
  }
  obnovitShapku();
}

start();
