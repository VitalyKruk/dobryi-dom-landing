/*
 * Настройки лендинга. Единственный файл, который нужно править при запуске.
 *
 * endpoint — адрес, куда форма отправляет заявку (POST, JSON). Пусто — демо-режим:
 *            заявка сохраняется в localStorage браузера, в консоли пишется её содержимое.
 * phone / email / address — контакты в шапке, футере и в блоке формы.
 * catalogUrl — ссылка «Весь каталог» на основной сайт приюта.
 */
window.LANDING_CONFIG = {
  endpoint: "",
  phone: "+7 (812) 123-45-67",
  email: "hello@dobryi-dom.ru",
  address: "Санкт-Петербург, ул. Солнечная, 12",
  hours: "Ежедневно, 11:00–19:00",
  catalogUrl: "https://dobryi-dom.ru/catalog",
  stats: { adopted: 127, waiting: 27, years: 10, volunteers: 85 },
}
